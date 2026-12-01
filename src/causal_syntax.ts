import { parse_sentence, TOO_DEEP_MESSAGE, unchecked_constraint_parser } from './parser'
import { free_real_variables_in_constraint_or_real_expr, letter_string, MAX_ABS_SOLVER_EXPONENT } from './pr_sat'
import type { PrSat } from './types'

export interface CausalGraph {
  nodes: string[]
  parents: Record<string, string[]>
}

export interface Intervention {
  variable: string
  value: boolean
}

export interface CausalProbability {
  event: PrSat['Sentence']
  given?: PrSat['Sentence']
  intervention: Intervention[]
  source: string
}

export interface CausalDocument {
  graph: CausalGraph
  constraints: PrSat['Constraint'][]
  probabilities: Record<string, CausalProbability>
  source: string[]
}

/** Bounds cover the input as well as the later exponential graph enumeration. */
export const CAUSAL_LIMITS = {
  max_nodes: 8,
  max_constraints: 64,
  max_probabilities: 128,
  max_input_characters: 50_000,
  max_line_characters: 4_096,
  max_parenthesis_depth: 64,
  max_ast_depth: 128,
  max_tokens_per_line: 2_048,
} as const

const QUERY_PREFIX = 'CausalQuery'
const VARIABLE_PATTERN = /^[A-Z](?:[1-9][0-9]*)?$/
const TOO_DEEP_TO_PARSE = 'Causal expression is too deeply nested to parse; simplify it.'

// A line is parsed after its probability queries have been replaced by
// CausalQuery placeholders, so the grammar must read those as identifiers. It
// reads every other word as an identifier too, and any expression as an
// exponent; causal_real_variable_error and exact_integer_exponent then decide
// which of them the causal language admits.
const parse_substituted_constraint = unchecked_constraint_parser(/[A-Za-z]+/)

/**
 * Words Z3 does not accept as the name of a real constant in the solver input
 * (and, or, xor, distinct, as, true, false), with the words this compiler has
 * always refused. Z3 5.4.1 reads every other lower-case word as the user's
 * variable; causal_decision_lifetime.spec.ts checks both halves of this.
 */
export const RESERVED_REAL_VARIABLE_NAMES: readonly string[] = [
  'true', 'false', 'Real', 'Bool', 'Int', 'let', 'forall', 'exists', 'and', 'or', 'xor', 'distinct', 'as',
]

/**
 * A free real variable is a lower-case word. A capital letter outside Pr(...)
 * is almost always a causal variable missing its Pr(...), and used to be read
 * silently as an unconstrained real number. Returns the reason a name is
 * refused, or undefined when it may be used.
 */
export const causal_real_variable_error = (id: string): string | undefined => {
  if (!/^[a-z]+$/.test(id)) {
    return `'${id}' is not a real variable. Real variables are lower-case words, such as x; a causal variable belongs inside Pr(...).`
  }
  if (RESERVED_REAL_VARIABLE_NAMES.includes(id)) {
    return `'${id}' cannot name a real variable because the solver reserves that word; choose another lower-case word.`
  }
  return undefined
}

/** Reserved identifiers must refer to complete entries, never merged names. */
export const validate_causal_query_identifiers = (
  identifiers: Iterable<string>,
  probabilities: Record<string, CausalProbability>,
): void => {
  for (const id of identifiers) {
    if (id.includes(QUERY_PREFIX) && !Object.prototype.hasOwnProperty.call(probabilities, id)) {
      throw new Error(`Invalid constraint: reserved causal query identifier '${id}' does not name a probability query.`)
    }
  }
}

/** Match the existing sentence-letter convention without rounding indices. */
export const normalize_causal_variable = (name: string): string => {
  const trimmed = name.trim()
  if (!VARIABLE_PATTERN.test(trimmed)) {
    throw new Error(`Invalid causal variable "${trimmed}". Use a capital letter with an optional positive integer, such as X or X1.`)
  }
  const index = trimmed.length === 1 ? 0 : Number(trimmed.slice(1))
  if (!Number.isSafeInteger(index)) {
    throw new Error(`The index in causal variable "${trimmed}" is too large.`)
  }
  return `${trimmed[0]}${index === 0 ? '' : index}`
}

/**
 * The integer value of an exponent, read from its exact spelling. The causal
 * language admits only integer literal exponents of bounded magnitude. This
 * is checked when a line is parsed, so a row that cannot be solved is marked
 * as it is typed, and again by the compiler for documents built directly.
 */
export const exact_integer_exponent = (expression: PrSat['RealExpr']): number => {
  const literal = expression.tag === 'literal' ? expression : expression.tag === 'negative' && expression.expr.tag === 'literal' ? expression.expr : undefined
  if (literal === undefined) throw new Error('Exponentiation in solver input requires an integer literal exponent.')
  const sign = expression.tag === 'negative' ? -1 : 1
  let magnitude: number
  if (literal.source !== undefined) {
    // The legacy AST retains exact decimal spelling alongside a JS approximation.
    // A noninteger such as 1.0000000000000001 can round to the integer 1. Validate
    // the spelling before the inherited emitter/evaluator uses the numeric field.
    const match = /^([0-9]+)(?:\.0+)?$/.exec(literal.source)
    if (match === null) throw new Error('Exponentiation in solver input requires an integer literal exponent.')
    const exact = BigInt(match[1])
    if (exact > BigInt(MAX_ABS_SOLVER_EXPONENT)) {
      const abbreviated = literal.source.length > 80 ? `${literal.source.slice(0, 80)}...` : literal.source
      throw new Error(`Exponent magnitude must be at most ${MAX_ABS_SOLVER_EXPONENT}; received ${sign < 0 ? '-' : ''}${abbreviated}.`)
    }
    magnitude = Number(exact)
    if (literal.value !== magnitude) throw new Error('Integer exponent source does not agree with its numeric AST value.')
  } else {
    if (!Number.isSafeInteger(literal.value)) throw new Error('Exponentiation in solver input requires an integer literal exponent.')
    magnitude = literal.value
    if (Math.abs(magnitude) > MAX_ABS_SOLVER_EXPONENT) {
      throw new Error(`Exponent magnitude must be at most ${MAX_ABS_SOLVER_EXPONENT}; received ${sign * magnitude}.`)
    }
  }
  return sign * magnitude
}

/** Apply exact_integer_exponent to every power of one parsed constraint. */
const check_exponents = (constraint: PrSat['Constraint']): void => {
  const stack: (PrSat['Constraint'] | PrSat['RealExpr'])[] = [constraint]
  while (stack.length > 0) {
    const node = stack.pop()!
    switch (node.tag) {
      case 'literal': case 'variable': case 'state_variable_sum': case 'probability': case 'given_probability': break
      case 'negative': stack.push(node.expr); break
      case 'negation': stack.push(node.constraint); break
      case 'power': exact_integer_exponent(node.exponent); stack.push(node.base); break
      case 'divide': stack.push(node.numerator, node.denominator); break
      default: stack.push(node.left, node.right)
    }
  }
}

/**
 * A syntax error located in the line as it was typed. A line is parsed after
 * its probability queries have been replaced by placeholders, and an event is
 * parsed on its own, so the parser's position is mapped back before it is
 * shown. `column` counts from 1.
 */
export class CausalSyntaxError extends Error {
  constructor(readonly what: string, readonly column: number, readonly rest: string, lineNumber?: number) {
    super(`${lineNumber === undefined ? '' : `Constraint line ${lineNumber}: `}${what === '' ? 'Syntax' : `${what}: syntax`} error at column ${column}${rest === '' ? ': the expression is incomplete' : `, before "${rest}"`}.`)
    this.name = 'CausalSyntaxError'
  }
  on_line(lineNumber: number): CausalSyntaxError { return new CausalSyntaxError(this.what, this.column, this.rest, lineNumber) }
}

/** `offset` counts from 0 in `raw`, the line without its comment. */
export const causal_syntax_error = (what: string, raw: string, offset: number): CausalSyntaxError => {
  const at = Math.min(Math.max(0, offset), raw.length)
  const rest = raw.slice(at).trim()
  return new CausalSyntaxError(what, at + 1, rest.length > 16 ? `${rest.slice(0, 16)}…` : rest)
}

/** The 0-based position in a failure reported by the inherited parser. */
const parser_offset = (message: string): number => {
  const match = /^At column (\d+)/.exec(message)
  return match === null ? 0 : Number(match[1]) - 1
}

const strip_comment = (line: string): string => line.split('#', 1)[0].trim()

const check_input_length = (length: number): void => {
  if (length > CAUSAL_LIMITS.max_input_characters) {
    throw new Error(`Causal input is limited to ${CAUSAL_LIMITS.max_input_characters} characters.`)
  }
}

/** Apply lexical, parenthesis and unary-prefix bounds before recursive parsing. */
const check_expression_size = (source: string): void => {
  if (source.length > CAUSAL_LIMITS.max_line_characters) {
    throw new Error(`Each causal constraint or expression is limited to ${CAUSAL_LIMITS.max_line_characters} characters.`)
  }
  const tokens = source.match(/[A-Za-z]+[0-9]*|[0-9]+(?:\.[0-9]+)?|[^\s]/g) ?? []
  if (tokens.length > CAUSAL_LIMITS.max_tokens_per_line) {
    throw new Error(`Each causal constraint or expression is limited to ${CAUSAL_LIMITS.max_tokens_per_line} tokens.`)
  }
  let depth = 0
  for (const character of source) {
    if (character === '(') {
      depth += 1
      if (depth > CAUSAL_LIMITS.max_parenthesis_depth) {
        throw new Error(`Causal expressions are limited to ${CAUSAL_LIMITS.max_parenthesis_depth} nested parentheses.`)
      }
    } else if (character === ')') {
      depth -= 1
      if (depth < 0) throw new Error('Unexpected closing parenthesis.')
    }
  }
  if (depth !== 0) throw new Error('Missing closing parenthesis.')
  // Count a lower bound on AST depth without invoking the recursive grammar.
  // Parenthesized operands retain their surrounding prefixes; a probability's
  // event is a separate AST root in the compiler's input-depth validation.
  const savedPrefixDepth: number[] = []
  let prefixBase = 0, prefixRun = 0
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    const previous = tokens[index - 1] ?? ''
    const next = tokens[index + 1]
    const prefix = token === '~' || token === '¬' ||
      (token === '!' && next !== '=') ||
      (token === '-' && !/[A-Za-z0-9.)]$/.test(previous) && next !== '>')
    if (prefix) {
      prefixRun++
      if (prefixBase + prefixRun > CAUSAL_LIMITS.max_ast_depth) {
        throw new Error(`Causal expressions are too deeply nested (limit ${CAUSAL_LIMITS.max_ast_depth} unary prefix operators per AST root).`)
      }
    } else if (token === '(') {
      savedPrefixDepth.push(prefixBase)
      prefixBase = /^(Pr|P|p)$/.test(previous) ? 0 : prefixBase + prefixRun
      prefixRun = 0
    } else if (token === ')') {
      prefixBase = savedPrefixDepth.pop() ?? 0
      prefixRun = 0
    } else prefixRun = 0
  }
  if (source.includes(QUERY_PREFIX)) {
    throw new Error(`The prefix ${QUERY_PREFIX} is reserved for causal probability queries.`)
  }
}

export const parse_causal_graph = (graphText: string): CausalGraph => {
  check_input_length(graphText.length)
  const nodes: string[] = []
  const parents: Record<string, string[]> = {}
  const add_node = (name: string): string => {
    const node = normalize_causal_variable(name)
    if (!nodes.includes(node)) {
      nodes.push(node)
      parents[node] = []
      if (nodes.length > CAUSAL_LIMITS.max_nodes) {
        throw new Error(`At most ${CAUSAL_LIMITS.max_nodes} causal variables are supported in this version.`)
      }
    }
    return node
  }
  for (const [lineIndex, line] of graphText.split(/\r?\n/).entries()) {
    for (const declaration of strip_comment(line).split(';')) {
      if (!declaration.trim()) continue
      try {
        const edge = declaration.split(/->|→/)
        if (edge.length === 1) {
          add_node(edge[0])
        } else if (edge.length === 2) {
          const parent = add_node(edge[0])
          const child = add_node(edge[1])
          if (parent === child) throw new Error(`Self edge ${parent} -> ${child} is not allowed.`)
          if (!parents[child].includes(parent)) parents[child].push(parent)
        } else {
          throw new Error('Write one edge per declaration, such as X -> Y; Y -> Z.')
        }
      } catch (error) {
        throw new Error(`Graph line ${lineIndex + 1}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
  if (nodes.length === 0) throw new Error('Declare at least one causal variable in the graph.')
  // A DFS along parent links finds cycles, including those in disconnected components.
  const visited = new Set<string>()
  const visiting: string[] = []
  const visit = (node: string): void => {
    const cycleStart = visiting.indexOf(node)
    if (cycleStart !== -1) {
      throw new Error(`The causal graph must be acyclic; found cycle ${[...visiting.slice(cycleStart), node].join(' <- ')}.`)
    }
    if (visited.has(node)) return
    visiting.push(node)
    for (const parent of parents[node]) visit(parent)
    visiting.pop()
    visited.add(node)
  }
  for (const node of nodes) visit(node)
  return { nodes, parents }
}

const validate_sentence_variables = (graph: CausalGraph, sentence: PrSat['Sentence']): void => {
  switch (sentence.tag) {
    case 'value': return
    case 'letter': {
      if (!Number.isSafeInteger(sentence.index)) {
        throw new Error('Sentence-letter indices must be safe integers.')
      }
      const variable = letter_string(sentence)
      if (!graph.nodes.includes(variable)) {
        throw new Error(`Causal variable ${variable} is not declared in the graph.`)
      }
      return
    }
    case 'negation': return validate_sentence_variables(graph, sentence.sentence)
    default:
      validate_sentence_variables(graph, sentence.left)
      validate_sentence_variables(graph, sentence.right)
  }
}

/** `source` begins at position `offset` of `raw`, the line being parsed. */
const parse_causal_sentence = (graph: CausalGraph, source: string, role: string, offset: number, raw: string): PrSat['Sentence'] => {
  const result = parse_sentence(source.trim())
  if (!result[0]) {
    if (result[1] === TOO_DEEP_MESSAGE) throw new Error(TOO_DEEP_TO_PARSE)
    throw causal_syntax_error(`Invalid ${role}`, raw, offset + source.length - source.trimStart().length + parser_offset(result[1]))
  }
  validate_sentence_variables(graph, result[1])
  return result[1]
}

/** Return the closing parenthesis matching source[opening]. */
const matching_parenthesis = (source: string, opening: number): number => {
  let depth = 0
  for (let index = opening; index < source.length; index += 1) {
    if (source[index] === '(') depth += 1
    else if (source[index] === ')') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  throw new Error('Missing closing parenthesis in probability query.')
}

const conditional_separator = (source: string): number | undefined => {
  let depth = 0
  let separator: number | undefined
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '(') depth += 1
    else if (source[index] === ')') depth -= 1
    else if (source[index] === '|' && depth === 0) {
      if (separator !== undefined) throw new Error('A probability query may contain only one conditioning bar |.')
      separator = index
    }
  }
  return separator
}

const parse_interventions = (graph: CausalGraph, source: string): Intervention[] => {
  if (!source.trim()) throw new Error('do(...) requires at least one assignment, such as do(X).')
  const intervention: Intervention[] = []
  for (const assignment of source.split(',')) {
    const explicit = /^\s*([A-Z](?:[1-9][0-9]*)?)\s*=\s*([01])\s*$/.exec(assignment)
    // These are hard Boolean assignments, not interventions on arbitrary
    // propositional formulas. Keep this grammar separate from sentence parsing.
    const literal = /^\s*(~)?\s*([A-Z](?:[1-9][0-9]*)?)\s*$/.exec(assignment)
    if (!explicit && !literal) {
      throw new Error(`Invalid intervention "${assignment.trim()}". do(...) accepts only literal assignments such as X, ~X, X=0 or X=1.`)
    }
    const variable = normalize_causal_variable(explicit ? explicit[1] : literal![2])
    if (!graph.nodes.includes(variable)) throw new Error(`Intervention variable ${variable} is not declared in the graph.`)
    if (intervention.some((entry) => entry.variable === variable)) {
      throw new Error(`Repeated intervention assignment for ${variable}; assign each variable only once.`)
    }
    intervention.push({ variable, value: explicit ? explicit[2] === '1' : literal![1] !== '~' })
  }
  return intervention
}

/** `inner`, the text between the parentheses, begins at position `offset` of `raw`. */
const parse_probability = (graph: CausalGraph, inner: string, source: string, offset: number, raw: string): CausalProbability => {
  const separator = conditional_separator(inner)
  const eventSource = separator === undefined ? inner : inner.slice(0, separator)
  const event = parse_causal_sentence(graph, eventSource, 'probability event', offset, raw)
  if (separator === undefined) return { event, intervention: [], source }
  const afterBar = inner.slice(separator + 1)
  const conditionOffset = offset + separator + 1 + afterBar.length - afterBar.trimStart().length
  const condition = afterBar.trim()
  const doLead = /^do\s*\(/.exec(condition)
  if (!doLead) {
    const given = parse_causal_sentence(graph, condition, 'conditioning event', conditionOffset, raw)
    return { event, given, intervention: [], source }
  }
  const opening = condition.indexOf('(')
  const closing = matching_parenthesis(condition, opening)
  const intervention = parse_interventions(graph, condition.slice(opening + 1, closing))
  const afterDo = condition.slice(closing + 1)
  const tail = afterDo.trim()
  if (!tail) return { event, intervention, source }
  if (!tail.startsWith(',')) {
    throw new Error('Place observational conditioning after the intervention with a comma, such as Pr(Y | do(X), Z).')
  }
  const tailOffset = conditionOffset + closing + 1 + afterDo.length - afterDo.trimStart().length
  const given = parse_causal_sentence(graph, tail.slice(1), 'conditioning event after do(...)', tailOffset + 1, raw)
  return { event, given, intervention, source }
}

const query_name = (index: number): string => {
  let suffix = ''
  let ordinal = index + 1
  while (ordinal > 0) {
    ordinal -= 1
    suffix = String.fromCharCode(65 + ordinal % 26) + suffix
    ordinal = Math.floor(ordinal / 26)
  }
  return `${QUERY_PREFIX}${suffix}`
}

/** Where one probability query sits in the typed text and in the text the parser reads. */
type QuerySpan = { typedStart: number, typedEnd: number, parsedStart: number, parsedEnd: number }

/** The position in the typed text of a position in the text the parser reads. */
const typed_offset = (parsed: number, spans: QuerySpan[]): number => {
  let shift = 0
  for (const span of spans) {
    if (parsed < span.parsedStart) break
    // A failure inside a placeholder is a failure at that probability query.
    if (parsed < span.parsedEnd) return span.typedStart
    shift = span.typedEnd - span.parsedEnd
  }
  return parsed + shift
}

/**
 * Replace probabilities with alphabetic variables accepted by the existing
 * parser. `source` begins at position `offset` of `raw`.
 */
const substitute_probabilities = (
  graph: CausalGraph,
  source: string,
  probabilities: Record<string, CausalProbability>,
  offset: number,
  raw: string,
): { substituted: string, spans: QuerySpan[] } => {
  check_expression_size(source)
  let substituted = ''
  let cursor = 0
  const spans: QuerySpan[] = []
  const probabilityLead = /\b(?:Pr|P|p)\s*\(/g
  let match: RegExpExecArray | null
  while ((match = probabilityLead.exec(source)) !== null) {
    const opening = probabilityLead.lastIndex - 1
    const closing = matching_parenthesis(source, opening)
    const ordinal = Object.keys(probabilities).length
    if (ordinal >= CAUSAL_LIMITS.max_probabilities) {
      throw new Error(`At most ${CAUSAL_LIMITS.max_probabilities} probability queries are supported in one causal document.`)
    }
    const name = query_name(ordinal)
    probabilities[name] = parse_probability(graph, source.slice(opening + 1, closing), source.slice(match.index, closing + 1), offset + opening + 1, raw)
    // Parentheses preserve token boundaries next to identifiers and queries.
    // Bare placeholders could merge into a free real or even another query key.
    substituted += source.slice(cursor, match.index)
    spans.push({ typedStart: match.index, typedEnd: closing + 1, parsedStart: substituted.length, parsedEnd: substituted.length + name.length + 2 })
    substituted += `(${name})`
    cursor = closing + 1
    probabilityLead.lastIndex = cursor
  }
  return { substituted: substituted + source.slice(cursor), spans }
}

export const parse_causal_document = (graphText: string, constraintText: string): CausalDocument => {
  check_input_length(graphText.length + constraintText.length)
  const graph = parse_causal_graph(graphText)
  const constraints: PrSat['Constraint'][] = []
  const probabilities: Record<string, CausalProbability> = {}
  const source: string[] = []
  for (const [lineIndex, line] of constraintText.split(/\r?\n/).entries()) {
    const text = strip_comment(line)
    if (!text) continue
    if (constraints.length >= CAUSAL_LIMITS.max_constraints) {
      throw new Error(`At most ${CAUSAL_LIMITS.max_constraints} causal constraint lines are supported.`)
    }
    const raw = line.split('#', 1)[0]
    const lead = raw.length - raw.trimStart().length
    try {
      const { substituted, spans } = substitute_probabilities(graph, text, probabilities, lead, raw)
      const result = parse_substituted_constraint(substituted)
      if (!result[0]) {
        // The inherited parser reports its own stack overflow as a parse error.
        if (result[1] === TOO_DEEP_MESSAGE) throw new Error(TOO_DEEP_TO_PARSE)
        throw causal_syntax_error('Invalid constraint', raw, lead + typed_offset(parser_offset(result[1]), spans))
      }
      const identifiers = free_real_variables_in_constraint_or_real_expr({ tag: 'constraint', constraint: result[1] }, new Set<string>())
      validate_causal_query_identifiers(identifiers, probabilities)
      for (const id of identifiers) {
        if (Object.prototype.hasOwnProperty.call(probabilities, id)) continue
        const refused = causal_real_variable_error(id)
        if (refused !== undefined) throw new Error(`Invalid constraint: ${refused}`)
      }
      check_exponents(result[1])
      constraints.push(result[1])
      source.push(text)
    } catch (error) {
      if (error instanceof CausalSyntaxError) throw error.on_line(lineIndex + 1)
      const recursionOverflow = error instanceof Error &&
        (error instanceof RangeError || error.name === 'InternalError') && /call stack|too much recursion/i.test(error.message)
      const detail = recursionOverflow ? TOO_DEEP_TO_PARSE
        : error instanceof Error ? error.message : String(error)
      throw new Error(`Constraint line ${lineIndex + 1}: ${detail}`)
    }
  }
  return { graph, constraints, probabilities, source }
}


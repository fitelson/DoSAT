import { CAUSAL_LIMITS, CausalSyntaxError, causal_syntax_error, parse_causal_document, type CausalDocument } from './causal_syntax'
import type { PrSat } from './types'

export type ParsedCausalEvaluation =
  | { kind: 'real', document: CausalDocument, expression: PrSat['RealExpr'] }
  | { kind: 'constraint', document: CausalDocument }

/** The input is not a well-formed constraint, as opposed to one the causal language refuses. */
const not_a_wff = (error: unknown): boolean => error instanceof CausalSyntaxError && error.what === 'Invalid constraint'
const without_line = (error: unknown): Error => new Error((error instanceof Error ? error.message : String(error)).replace(/^Constraint line \d+:\s*/, ''))

/** The existing causal parser remains authoritative for both input kinds. */
export const parse_causal_evaluation = (graph: string, source: string): ParsedCausalEvaluation => {
  if (typeof graph !== 'string' || typeof source !== 'string') throw new Error('The causal graph and evaluation input must be strings.')
  if (graph.length + source.length > CAUSAL_LIMITS.max_input_characters) {
    throw new Error(`Causal input is limited to ${CAUSAL_LIMITS.max_input_characters} characters.`)
  }
  const lines = source.split(/\r?\n/).map(line => line.split('#', 1)[0]).filter(line => line.trim())
  if (lines.length !== 1) throw new Error('Enter exactly one expression or constraint to evaluate.')
  const raw = lines[0]
  const active = raw.trim()
  const lead = raw.length - raw.trimStart().length
  // A position the parser reports in `active`, shifted by `delta`, as a
  // position in the row as it was typed.
  const located = (error: unknown, delta: number): Error => {
    if (!(error instanceof CausalSyntaxError)) return without_line(error)
    const offset = Math.min(Math.max(0, error.column - 1 + delta), active.length)
    return causal_syntax_error(error.what === 'Invalid constraint' ? '' : error.what, raw, lead + offset)
  }
  // The artificial outer equality must not repair malformed user parentheses.
  let depth = 0
  for (const character of active) {
    if (character === '(') depth++
    else if (character === ')' && --depth < 0) throw new Error('Syntax error: not a well-formed expression (unbalanced parentheses).')
  }
  if (depth !== 0) throw new Error('Syntax error: not a well-formed expression (unbalanced parentheses).')
  let refusedConstraint: unknown
  try {
    const document = parse_causal_document(graph, active)
    if (document.constraints.length === 1) return { kind: 'constraint', document }
  } catch (error) {
    // A real expression is parsed through an artificial equality below. Keep
    // the reason when the input was a well-formed constraint that the causal
    // language refuses (a capital-letter name, a reserved word, an exponent).
    if (error instanceof Error && !not_a_wff(error)) refusedConstraint = error
  }
  let document: CausalDocument
  try { document = parse_causal_document(graph, `(${active}) = 0`) }
  catch (error) {
    // Wrapping a constraint in the equality cannot parse; report why the
    // constraint itself was refused, not that derived syntax error.
    if (refusedConstraint !== undefined && not_a_wff(error)) throw located(refusedConstraint, 0)
    // The wrapper put one character in front of the input.
    throw located(error, -1)
  }
  const constraint = document.constraints[0]
  if (document.constraints.length !== 1 || constraint?.tag !== 'equal') throw new Error('Invalid causal evaluation expression.')
  return { kind: 'real', document, expression: constraint.left }
}

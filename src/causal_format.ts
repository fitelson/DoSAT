/**
 * Display of the exact values Z3 returns. A rational keeps every digit. An
 * algebraic number, which Z3 writes as `(root-obj polynomial index)`, is shown
 * as a radical when it is a root of a quadratic and as a numbered root of its
 * polynomial otherwise, each with a decimal approximation. Nothing here goes
 * through floating point.
 */

type Tree = string | Tree[]
/** Integer coefficients, constant term first. */
type Polynomial = bigint[]

const DECIMAL_PLACES = 6
// Display only: beyond these the value keeps Z3's own notation.
const MAX_DISPLAY_DEGREE = 64
const MAX_SQUARE_FACTOR = 100_000n

const abs = (a: bigint): bigint => a < 0n ? -a : a
const gcd = (a: bigint, b: bigint): bigint => { a = abs(a); b = abs(b); while (b !== 0n) [a, b] = [b, a % b]; return a }

const read_tree = (source: string): Tree | undefined => {
  const tokens = source.match(/[()]|[^\s()]+/g) ?? []
  let cursor = 0
  const read = (): Tree | undefined => {
    const token = tokens[cursor++]
    if (token === undefined || token === ')') return undefined
    if (token !== '(') return token
    const list: Tree[] = []
    while (tokens[cursor] !== ')') {
      if (cursor >= tokens.length) return undefined
      const item = read()
      if (item === undefined) return undefined
      list.push(item)
    }
    cursor++
    return list
  }
  const tree = read()
  return cursor === tokens.length ? tree : undefined
}

const trim = (p: Polynomial): Polynomial => { const q = [...p]; while (q.length > 0 && q[q.length - 1] === 0n) q.pop(); return q }
const add = (p: Polynomial, q: Polynomial): Polynomial => trim(Array.from({ length: Math.max(p.length, q.length) }, (_, i) => (p[i] ?? 0n) + (q[i] ?? 0n)))
const scale = (p: Polynomial, k: bigint): Polynomial => trim(p.map(c => c * k))
const multiply = (p: Polynomial, q: Polynomial): Polynomial => {
  if (p.length === 0 || q.length === 0) return []
  const r: bigint[] = Array.from({ length: p.length + q.length - 1 }, () => 0n)
  p.forEach((a, i) => q.forEach((b, j) => { r[i + j] += a * b }))
  return trim(r)
}

/** The polynomial of a root-obj, in its bound variable x. */
const read_polynomial = (tree: Tree): Polynomial | undefined => {
  if (typeof tree === 'string') {
    if (tree === 'x') return [0n, 1n]
    return /^[0-9]+(?:\.0+)?$/.test(tree) ? trim([BigInt(tree.split('.')[0])]) : undefined
  }
  const [operator, ...rest] = tree
  if (typeof operator !== 'string') return undefined
  if (operator === '^' && rest.length === 2 && typeof rest[1] === 'string' && /^[0-9]+$/.test(rest[1])) {
    const base = read_polynomial(rest[0]), exponent = Number(rest[1])
    if (base === undefined || exponent > MAX_DISPLAY_DEGREE) return undefined
    let power: Polynomial = [1n]
    for (let i = 0; i < exponent; i++) power = multiply(power, base)
    return power.length - 1 > MAX_DISPLAY_DEGREE ? undefined : power
  }
  const terms: Polynomial[] = []
  for (const item of rest) {
    const term = read_polynomial(item)
    if (term === undefined) return undefined
    terms.push(term)
  }
  if (operator === '+' && terms.length >= 1) return terms.reduce(add)
  if (operator === '*' && terms.length >= 1) { const product = terms.reduce(multiply); return product.length - 1 > MAX_DISPLAY_DEGREE ? undefined : product }
  if (operator === '-' && terms.length === 1) return scale(terms[0], -1n)
  if (operator === '-' && terms.length === 2) return add(terms[0], scale(terms[1], -1n))
  return undefined
}

/** The sign of p at the rational n/d, with d positive. */
const sign_at = (p: Polynomial, n: bigint, d: bigint): number => {
  let value = 0n, power = 1n
  for (let i = p.length - 1; i >= 0; i--) { value = value * n + p[i] * power; power *= d }
  return value > 0n ? 1 : value < 0n ? -1 : 0
}

/** The remainder of a by b, up to a positive factor. */
const remainder = (a: Polynomial, b: Polynomial): Polynomial => {
  let r = [...a]
  const lead = b[b.length - 1]
  while (r.length >= b.length && r.length > 0) {
    const top = r[r.length - 1], shift = r.length - b.length
    r = trim(r.map((c, i) => c * lead - (i >= shift ? top * b[i - shift] : 0n)))
    // Each step multiplied the remainder by the leading coefficient of b.
    if (lead < 0n) r = scale(r, -1n)
  }
  const content = r.reduce(gcd, 0n)
  return content > 1n ? r.map(c => c / content) : r
}

/** The Sturm chain of a polynomial. */
const sturm_chain = (p: Polynomial): Polynomial[] => {
  const chain = [p, trim(p.slice(1).map((c, i) => c * BigInt(i + 1)))]
  while (chain[chain.length - 1].length > 1) {
    const next = scale(remainder(chain[chain.length - 2], chain[chain.length - 1]), -1n)
    if (next.length === 0) break
    chain.push(next)
  }
  return chain
}

const sign_changes = (chain: Polynomial[], n: bigint, d: bigint): number => {
  let changes = 0, previous = 0
  for (const p of chain) {
    const sign = sign_at(p, n, d)
    if (sign === 0) continue
    if (previous !== 0 && sign !== previous) changes++
    previous = sign
  }
  return changes
}

/** The index-th real root, smallest first, rounded to a number of decimal places. */
const decimal_root = (p: Polynomial, index: number, places: number): string | undefined => {
  const chain = sturm_chain(p)
  const lead = abs(p[p.length - 1])
  // Cauchy's bound: every real root lies strictly inside (-bound, bound).
  const bound = 1n + p.slice(0, -1).reduce((most, c) => { const size = abs(c) / lead + 1n; return size > most ? size : most }, 0n)
  const below = (n: bigint, d: bigint): number => sign_changes(chain, -bound, 1n) - sign_changes(chain, n, d)
  if (index < 1 || index > below(bound, 1n)) return undefined
  // The root lies in (low/d, high/d]. Halve until that interval rounds one way.
  let low = -bound, high = bound, d = 1n
  const unit = 10n ** BigInt(places)
  const rounded = (n: bigint): bigint => { const scaled = 2n * n * unit + d; const q = scaled / (2n * d); return scaled < 0n && scaled % (2n * d) !== 0n ? q - 1n : q }
  for (let step = 0; step < 4096 && rounded(low) !== rounded(high); step++) {
    low *= 2n; high *= 2n; d *= 2n
    const middle = (low + high) / 2n
    if (below(middle, d) >= index) high = middle
    else low = middle
  }
  const value = rounded(high)
  const digits = abs(value).toString().padStart(places + 1, '0')
  return `${value < 0n ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`
}

const polynomial_text = (p: Polynomial): string => {
  let text = ''
  for (let i = p.length - 1; i >= 0; i--) {
    const c = p[i]
    if (c === 0n) continue
    const size = abs(c), power = i === 0 ? '' : i === 1 ? 'x' : `x^${i}`
    const term = `${size === 1n && i > 0 ? '' : size}${power}`
    text += text === '' ? `${c < 0n ? '-' : ''}${term}` : ` ${c < 0n ? '-' : '+'} ${term}`
  }
  return text
}

/** (-b ± s√r) / (2a) in lowest terms, for the index-th root of a quadratic. */
const quadratic_text = (p: Polynomial, index: number): string | undefined => {
  let [c, b, a] = p
  if (a < 0n) { a = -a; b = -b; c = -c }
  let radicand = b * b - 4n * a * c
  if (radicand <= 0n || (index !== 1 && index !== 2)) return undefined
  let outside = 1n
  for (let f = 2n; f <= MAX_SQUARE_FACTOR && f * f <= radicand; f++) {
    while (radicand % (f * f) === 0n) { radicand /= f * f; outside *= f }
  }
  if (radicand === 1n) return undefined
  let rational = -b, denominator = 2n * a
  const common = gcd(gcd(rational, outside), denominator)
  rational /= common; outside /= common; denominator /= common
  const radical = `${outside === 1n ? '' : outside}√${radicand}`
  const minus = index === 1
  const numerator = rational === 0n ? `${minus ? '-' : ''}${radical}` : `${rational} ${minus ? '-' : '+'} ${radical}`
  if (denominator === 1n) return numerator
  return rational === 0n ? `${numerator}/${denominator}` : `(${numerator})/${denominator}`
}

const algebraic_text = (tree: Tree): string | undefined => {
  if (!Array.isArray(tree) || tree.length !== 3 || tree[0] !== 'root-obj' || typeof tree[2] !== 'string' || !/^[1-9][0-9]*$/.test(tree[2])) return undefined
  const polynomial = read_polynomial(tree[1]), index = Number(tree[2])
  if (polynomial === undefined || polynomial.length < 3 || index > polynomial.length - 1) return undefined
  const decimal = decimal_root(polynomial, index, DECIMAL_PLACES)
  if (decimal === undefined) return undefined
  const exact = (polynomial.length === 3 ? quadratic_text(polynomial, index) : undefined) ?? `root ${index} of ${polynomial_text(polynomial)}`
  return `${exact} ≈ ${decimal}`
}

/** Preserve arbitrary-size exact rationals; show algebraic numbers with a decimal approximation. */
export const format_exact_value = (value: string): string => {
  const rational = /^\(\/ ([0-9]+)(?:\.0+)? ([0-9]+)(?:\.0+)?\)$/.exec(value)
  if (rational) return `${rational[1]}/${rational[2]}`
  if (value.startsWith('(root-obj')) {
    const tree = read_tree(value)
    // A value this cannot read keeps Z3's notation, which is still exact.
    return (tree === undefined ? undefined : algebraic_text(tree)) ?? value
  }
  const negative = /^\(- (.*)\)$/.exec(value)
  if (negative) {
    const inner = format_exact_value(negative[1])
    return inner.includes('≈') ? value : `-${inner}`
  }
  return value.replace(/^([0-9]+)\.0+$/, '$1')
}

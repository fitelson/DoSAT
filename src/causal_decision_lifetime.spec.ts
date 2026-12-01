import { beforeAll, describe, expect, test } from 'vitest'
import { compile_decision_problem, type DecisionProblemInput } from './causal_decision'
import { CausalDecisionSolver, type CausalDecisionResult, type DecisionWitness } from './causal_decision_solver'
import { format_exact_value } from './causal_format'
import { CausalModelEvaluator } from './causal_model_evaluator'
import { init_z3 } from './z3_integration'

// These tests run the page's own solve and evaluation path against the real
// Z3 engine: compile_decision_problem, CausalDecisionSolver and
// CausalModelEvaluator, each constructed once, as causal_decision_ui.ts does.

type Z3 = Awaited<ReturnType<typeof init_z3>>
let z3: Z3
beforeAll(async () => { z3 = await init_z3() })

const sat_problem = (premises: string, graph = 'X -> Y'): DecisionProblemInput => ({ graph, premises, regular: false, task: 'satisfiability' })

const witness_of = (result: CausalDecisionResult): DecisionWitness => {
  if (result.status !== 'sat' && result.status !== 'not-entailed') throw new Error(`Expected a model; got ${JSON.stringify(result)}`)
  return result.witness
}

const free_value = (witness: DecisionWitness, variable: string): string => {
  const found = witness.freeParameters.find(parameter => parameter.variable === variable)
  if (!found) throw new Error(`The witness has no value for ${variable}.`)
  return format_exact_value(found.value)
}

describe('Z3 lifetime on the decision page path', () => {
  test('repeated decisions and model evaluations share one Z3 context each and do not exhaust memory', async () => {
    let contexts = 0
    const counting = {
      ...z3,
      Context: new Proxy(z3.Context, {
        construct(target, args: unknown[]) { contexts++; return Reflect.construct(target, args) as object },
      }),
    } as Z3
    const solver = new CausalDecisionSolver(counting)
    const evaluator = new CausalModelEvaluator(counting)
    const satisfiable = compile_decision_problem(sat_problem('Pr(X) = 1/2\nPr(Y | do(X)) = 1/3\nx^2 = 2 & x > 0'))
    const entailed = compile_decision_problem({ graph: 'Z -> Y', premises: 'Pr(Z) > 0', conclusion: 'Pr(Y | do(Z)) = Pr(Y | Z)', regular: false, task: 'entailment' })
    const megabytes = (): number => Number(z3.Z3.get_estimated_alloc_size()) / (1024 * 1024)
    let before = 0
    // A context is never freed. One per decision or per evaluation used to
    // cost about 11 MB each, and Z3's 2 GB heap was gone after about 186.
    for (let i = 0; i < 260; i++) {
      const model = await solver.decide(satisfiable)
      expect(model.status).toBe('sat')
      expect((await solver.decide(entailed)).status).toBe('entailed')
      const captured = evaluator.capture('X -> Y', witness_of(model))
      expect(await evaluator.evaluate(captured, 'Pr(Y | do(X)) + x^2')).toMatchObject({ status: 'value', kind: 'real', value: '(/ 7.0 3.0)' })
      if (i === 0) before = megabytes()
      // Checked on every pass: Z3 can hang, not fail, once its heap is full.
      expect(contexts).toBe(2)
    }
    expect(megabytes() - before).toBeLessThan(64)
  }, 300_000)
})

describe('exact values and unassigned variables on the decision page path', () => {
  test('large rationals and algebraic numbers are reported exactly, never through floating point', async () => {
    const solver = new CausalDecisionSolver(z3)
    const witness = witness_of(await solver.decide(compile_decision_problem(sat_problem(
      'x = 12345678901234567891/100000000000000000000\ny = 9007199254740993\nz^2 = 2 & z > 0\nPr(X) = 1/3000000000000000000000000'))))
    expect(free_value(witness, 'x')).toBe('12345678901234567891/100000000000000000000')
    expect(free_value(witness, 'y')).toBe('9007199254740993')
    expect(witness.freeParameters.find(parameter => parameter.variable === 'z')?.value).toBe('(root-obj (+ (^ x 2) (- 2)) 2)')
    expect(free_value(witness, 'z')).toBe('√2 ≈ 1.414214')
    expect(witness.queries.map(query => query.defined ? format_exact_value(query.value) : 'undefined')).toEqual(['1/3000000000000000000000000'])
  })

  test('a variable Z3 leaves unassigned has a value in the model and can be evaluated', async () => {
    const solver = new CausalDecisionSolver(z3)
    const evaluator = new CausalModelEvaluator(z3)
    const witness = witness_of(await solver.decide(compile_decision_problem(sat_problem('Pr(X) = 1/2\n0*x = 0'))))
    expect(free_value(witness, 'x')).toMatch(/^-?[0-9]+(\/[0-9]+)?$/)
    const captured = evaluator.capture('X -> Y', witness)
    expect(await evaluator.evaluate(captured, 'x')).toMatchObject({ status: 'value', kind: 'real' })
    expect(await evaluator.evaluate(captured, '0*x = 0')).toMatchObject({ status: 'value', kind: 'constraint', value: true })
    // A variable the problem never mentioned is not invented.
    expect(await evaluator.evaluate(captured, 'unmentioned')).toEqual({ status: 'error', message: 'Unassigned free real variable: unmentioned.' })
  })
})

describe('real variable names in solver input', () => {
  // The reduction writes each real variable under its own name. On 2026-12-01
  // every lower-case string in the Z3 5.4.1 binary was tried as a name: Z3
  // refuses exactly these seven and reads every other one as the variable.
  const refused = ['and', 'or', 'xor', 'distinct', 'as', 'true', 'false']

  test.each(refused)('Z3 refuses %s as the name of a real constant, so the compiler never emits it', (name) => {
    const context = new z3.Context('reserved_names')
    const solver = new context.Solver('QF_NRA')
    try {
      expect(() => solver.fromString(`(declare-fun ${name} () Real)\n(assert (> ${name} 0))`)).toThrow()
    } finally { solver.release() }
    expect(() => compile_decision_problem(sat_problem(`Pr(X) = ${name}`))).toThrow(/cannot name a real variable because the solver reserves that word/)
  })

  test('other words that are also names in SMT-LIB or Z3 are read as the user\'s variables', async () => {
    const solver = new CausalDecisionSolver(z3)
    const names = ['pi', 'e', 'euler', 'not', 'ite', 'abs', 'div', 'mod', 'sin', 'sqrt', 'select', 'store', 'if', 'implies', 'iff']
    const premises = names.map((name, index) => `${name} = ${index + 2}/7`).join('\n')
    const witness = witness_of(await solver.decide(compile_decision_problem(sat_problem(premises))))
    expect(names.map(name => free_value(witness, name))).toEqual(names.map((_, index) => (index + 2) % 7 === 0 ? `${(index + 2) / 7}` : `${index + 2}/7`))
  })
})

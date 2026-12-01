import { describe, expect, test } from 'vitest'
import type { DecisionProblemInput } from './causal_decision'
import { validate_decision_fields } from './causal_decision_validation'

const satisfiability = (premises: string, graph = 'X -> Y'): DecisionProblemInput => ({ graph, premises, regular: false, task: 'satisfiability' })
const entailment = (premises: string, conclusion: string, graph = 'X -> Y'): DecisionProblemInput => ({ graph, premises, conclusion, regular: false, task: 'entailment' })

describe('decision field validation', () => {
  test('a syntax error is located in the row as it was typed', () => {
    const errors = (line: string): string | undefined => validate_decision_fields(satisfiability(line)).premiseErrors.get(0)
    expect(errors('Pr(X) = ')).toBe('Invalid constraint: syntax error at column 8: the expression is incomplete.')
    expect(errors('  Pr(Y | X) + Pr(X) = ')).toBe('Invalid constraint: syntax error at column 22: the expression is incomplete.')
    expect(errors('Pr(Y | X) = 1/2 Pr(X) = 1')).toBe('Invalid constraint: syntax error at column 17, before "Pr(X) = 1".')
    expect(errors('Pr(Y | X) + Pr(Y | ~X) + Pr(X) ++ 1 = 2')).toBe('Invalid constraint: syntax error at column 33, before "+ 1 = 2".')
    expect(errors('Pr(X ∧ Y) = 1/2')).toBe('Invalid probability event: syntax error at column 6, before "∧ Y) = 1/2".')
    expect(errors('Pr(X) = 1/2 & Pr(Y | X or Y) = 1')).toBe('Invalid conditioning event: syntax error at column 24, before "or Y) = 1".')
    expect(errors('Pr(Y | do(X),  X && Y) = 1')).toBe('Invalid conditioning event after do(...): syntax error at column 19, before "& Y) = 1".')
    expect(errors('2Pr(X) = 1')).toBe('Invalid constraint: syntax error at column 2, before "Pr(X) = 1".')
  })

  test('a row error belongs to its own row when blank and comment rows precede it', () => {
    const result = validate_decision_fields(satisfiability('# header\n\nPr(X) = 1/2\nPr(Y) = '))
    expect([...result.premiseErrors.keys()]).toEqual([3])
    expect(result.premiseCount).toBe(2)
  })

  test('a whole-problem error names the row the page shows', () => {
    const term = 'Pr(X) + Pr(Y) + Pr(X & Y) = 1/2'
    const many = ['# header', '', ...Array.from({ length: 64 }, () => term)].join('\n')
    // The 129th probability occurrence is in the 43rd constraint, which is row 45.
    expect(validate_decision_fields(satisfiability(many)).problemError).toBe('Constraint 45: At most 128 probability queries are supported in one causal document.')
    expect(validate_decision_fields(entailment(['', ...Array.from({ length: 43 }, () => term)].join('\n'), 'Pr(X) = 1')).problemError)
      .toBe('Premise 44: At most 128 probability queries are supported in one causal document.')
    expect(validate_decision_fields(entailment(Array.from({ length: 42 }, () => term).join('\n'), 'Pr(X) + Pr(Y) + Pr(X) = 1')).problemError)
      .toBe('Conclusion: At most 128 probability queries are supported in one causal document.')
  })

  test('a problem reported as valid is one the compiler accepts', () => {
    const refused = validate_decision_fields(satisfiability('(x^1024)^1024 = 1'))
    expect(refused.valid).toBe(false)
    expect(refused.premiseErrors.size).toBe(0)
    expect(refused.problemError).toMatch(/SMT expression that is too large/)
    expect(validate_decision_fields(satisfiability('x^1024 = 1')).valid).toBe(true)
  })

  test('a long chain of equivalences is accepted', () => {
    const chain = Array.from({ length: 60 }, () => 'Pr(X) = 1/2').join(' <-> ')
    expect(validate_decision_fields(satisfiability(chain))).toMatchObject({ valid: true, premiseCount: 1 })
    expect(validate_decision_fields(entailment('Pr(X) = 1/2', chain)).valid).toBe(true)
  })

  test('the conclusion is checked on its own and located in its own text', () => {
    const result = validate_decision_fields(entailment('Pr(X) = 1/2', 'Pr(Y | do(X)) > '))
    expect(result.conclusionError).toBe('Invalid constraint: syntax error at column 16: the expression is incomplete.')
    expect(result.valid).toBe(false)
  })
})

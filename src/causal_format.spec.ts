import { describe, expect, it } from 'vitest'
import { format_exact_value } from './causal_format'

describe('causal exact value display', () => {
  it('preserves integer and rational numerals beyond JavaScript precision', () => {
    expect(format_exact_value('9007199254740993.0')).toBe('9007199254740993')
    expect(format_exact_value('(/ 9007199254740993.0 18014398509481984.0)')).toBe('9007199254740993/18014398509481984')
    expect(format_exact_value('(- (/ 1.0 3.0))')).toBe('-1/3')
    expect(format_exact_value('(- 5)')).toBe('-5')
    expect(format_exact_value('0.0')).toBe('0')
  })

  it.each([
    ['(root-obj (+ (^ x 2) (- 2)) 2)', '√2 ≈ 1.414214'],
    ['(root-obj (+ (^ x 2) (- 2)) 1)', '-√2 ≈ -1.414214'],
    ['(root-obj (+ (* 2 (^ x 2)) (- 1)) 2)', '√2/2 ≈ 0.707107'],
    ['(root-obj (+ (* 3 (^ x 2)) (- 1)) 2)', '√3/3 ≈ 0.577350'],
    ['(root-obj (+ (^ x 2) (- 12)) 2)', '2√3 ≈ 3.464102'],
    ['(root-obj (+ (^ x 2) x (- 1)) 2)', '(-1 + √5)/2 ≈ 0.618034'],
    ['(root-obj (+ (^ x 2) x (- 1)) 1)', '(-1 - √5)/2 ≈ -1.618034'],
    ['(root-obj (+ (^ x 2) (* (- 2) x) (- 1)) 1)', '1 - √2 ≈ -0.414214'],
    ['(root-obj (+ (* 36 (^ x 2)) (* (- 60) x) 23) 1)', '(5 - √2)/6 ≈ 0.597631'],
    ['(root-obj (+ (* 4 (^ x 2)) (* 4 x) (- 1)) 2)', '(-1 + √2)/2 ≈ 0.207107'],
    // A leading coefficient Z3 writes negative is the same number.
    ['(root-obj (+ (* (- 1) (^ x 2)) 2) 2)', '√2 ≈ 1.414214'],
    ['(root-obj (+ (^ x 2) (- 1000000000000000000002)) 2)', '√1000000000000000000002 ≈ 31622776601.683793'],
  ])('writes the quadratic irrational %s as a radical with a decimal', (value, shown) => {
    expect(format_exact_value(value)).toBe(shown)
  })

  it.each([
    ['(root-obj (+ (* 2 (^ x 5)) (- 1)) 1)', 'root 1 of 2x^5 - 1 ≈ 0.870551'],
    ['(root-obj (+ (^ x 3) (* (- 3) x) 1) 1)', 'root 1 of x^3 - 3x + 1 ≈ -1.879385'],
    ['(root-obj (+ (^ x 3) (* (- 3) x) 1) 2)', 'root 2 of x^3 - 3x + 1 ≈ 0.347296'],
    ['(root-obj (+ (^ x 3) (* (- 3) x) 1) 3)', 'root 3 of x^3 - 3x + 1 ≈ 1.532089'],
    ['(root-obj (+ (^ x 4) (* (- 10) (^ x 2)) 1) 3)', 'root 3 of x^4 - 10x^2 + 1 ≈ 0.317837'],
  ])('names the higher-degree root %s by its polynomial, with a decimal', (value, shown) => {
    expect(format_exact_value(value)).toBe(shown)
  })

  it('rounds the decimal correctly, to the nearest millionth', () => {
    // 1/√2 = 0.70710678..., √3/3 = 0.57735026..., root of 10^12 x^2 = 2 is 1.41421356e-6.
    expect(format_exact_value('(root-obj (+ (* 1000000000000 (^ x 2)) (- 2)) 2)')).toMatch(/≈ 0\.000001$/)
    expect(format_exact_value('(root-obj (+ (* 1000000000000 (^ x 2)) (- 2)) 1)')).toMatch(/≈ -0\.000001$/)
  })

  it.each([
    '(root-obj (+ (^ x 3) (* (- 3) x) 1) 4)',
    '(root-obj (+ (^ x 2) 1) 1)',
    '(root-obj garbage 1)',
    '(root-obj (+ (^ y 2) (- 2)) 2)',
    '(root-obj (+ (^ x 2) (- 2)) 2',
  ])('keeps the notation of a value it cannot read: %s', value => {
    expect(format_exact_value(value)).toBe(value)
  })
})

import { describe, expect, it } from 'vitest'
import { dimensionCommit } from './dimensionField'

describe('dimension fields', () => {
  it('keeps a precise value when the shown text was not edited', () => {
    expect(dimensionCommit('5.00', 5.004)).toBeNull()
    expect(dimensionCommit('90.00', (Math.PI / 2) * (180 / Math.PI))).toBeNull()
    expect(dimensionCommit('-0.00', -0.001, true)).toBeNull()
  })

  it('commits a number the user actually typed', () => {
    expect(dimensionCommit('25', 5)).toBe(25)
    expect(dimensionCommit('5.004', 5)).toBe(5.004)
    expect(dimensionCommit('-2', 0, true)).toBe(-2)
  })

  it('rejects an empty or non-positive dimension', () => {
    expect(dimensionCommit('abc', 10)).toBeNull()
    expect(dimensionCommit('0', 10)).toBeNull()
    expect(dimensionCommit('-1', 10)).toBeNull()
    expect(dimensionCommit('0', 0, true)).toBeNull()
  })
})

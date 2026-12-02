import { describe, expect, it } from 'vitest'
import { bakeScale, expectedVolume, validateSolid } from './solids'

describe('solid parameters', () => {
  it('computes the plate volume from its dimensions', () => {
    expect(expectedVolume({ kind: 'box', x: 120, y: 80, z: 10 })).toBe(96000)
  })

  it('computes cylinder, sphere, and cone volumes', () => {
    expect(expectedVolume({ kind: 'cylinder', diameter: 8, height: 20 })).toBeCloseTo(Math.PI * 16 * 20, 6)
    expect(expectedVolume({ kind: 'sphere', diameter: 20 })).toBeCloseTo((4 / 3) * Math.PI * 1000, 6)
    expect(expectedVolume({ kind: 'cone', diameter: 16, height: 20 })).toBeCloseTo((1 / 3) * Math.PI * 64 * 20, 6)
  })

  it('rejects non-positive dimensions before they reach OpenCascade', () => {
    expect(validateSolid({ kind: 'box', x: 120, y: 0, z: 10 })).toMatch(/greater than 0/)
    expect(validateSolid({ kind: 'cylinder', diameter: Number.NaN, height: 20 })).toMatch(/finite/)
    expect(validateSolid({ kind: 'box', x: 10, y: 10, z: 10 })).toBeNull()
  })

  it('bakes a scale into the solid dimensions', () => {
    expect(bakeScale({ kind: 'box', x: 10, y: 20, z: 30 }, [2, 0.5, 1])).toEqual({
      kind: 'box',
      x: 20,
      y: 10,
      z: 30,
    })
  })
})

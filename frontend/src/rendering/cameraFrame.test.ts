import { describe, expect, it } from 'vitest'
import { orthographicHeight, perspectiveFov } from './cameraFrame'

describe('camera framing', () => {
  it('keeps the same view height when the projection changes', () => {
    const distance = Math.hypot(180, -180, 115)
    const height = orthographicHeight(distance, 35)
    expect(height).toBeGreaterThan(150)
    expect(height).toBeLessThan(200)
    expect(perspectiveFov(distance, height)).toBeCloseTo(35, 5)
  })
})

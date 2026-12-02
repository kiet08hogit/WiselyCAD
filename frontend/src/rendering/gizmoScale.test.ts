import { describe, expect, it } from 'vitest'
import { gizmoScale } from './gizmoScale'

describe('gizmo scale', () => {
  it('reports a scale the solid has not stored yet', () => {
    expect(gizmoScale([2, 1, 1], undefined, false)).toEqual([2, 1, 1])
  })

  it('turns a repeated reading of a stored scale into no change', () => {
    expect(gizmoScale([2, 1, 1], [2, 1, 1], false)).toEqual([1, 1, 1])
  })

  it('reports the change from the scale already stored on the solid', () => {
    expect(gizmoScale([3, 1, 1], [2, 1, 1], false)).toEqual([1.5, 1, 1])
  })

  it('keeps the full scale for a reference mesh', () => {
    expect(gizmoScale([3, 1, 1], [2, 1, 1], true)).toEqual([3, 1, 1])
  })
})

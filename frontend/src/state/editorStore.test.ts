import { beforeEach, describe, expect, it } from 'vitest'
import { plateId, useEditorStore } from './editorStore'

beforeEach(() => {
  useEditorStore.setState(useEditorStore.getInitialState(), true)
})

describe('editorStore', () => {
  it('selects and clears an object', () => {
    useEditorStore.getState().clearSelection()
    expect(useEditorStore.getState().selectedId).toBeNull()
    useEditorStore.getState().select(plateId)
    expect(useEditorStore.getState().selectedId).toBe(plateId)
  })

  it('writes a transform back onto the plate', () => {
    useEditorStore.getState().setTransform(plateId, {
      position: [10, 0, 5],
      rotation: [0, 0, Math.PI / 2],
      scale: [1, 1, 1],
    })
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.position).toEqual([10, 0, 5])
    expect(plate?.rotation[2]).toBeCloseTo(Math.PI / 2)
  })

  it('bakes a scale into the plate thickness and rebuilds', () => {
    useEditorStore.getState().setTransform(plateId, {
      position: [0, 0, 5],
      rotation: [0, 0, 0],
      scale: [1, 1, 2],
    })
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.params).toEqual({ kind: 'box', x: 120, y: 80, z: 20 })
    expect(plate?.scale).toEqual([1, 1, 1])
    expect(plate?.status).toBe('building')
  })

  it('subtracts a cylinder from the plate and restores both on undo', () => {
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    expect(cylinder).toBeTruthy()
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    useEditorStore.getState().select(cylinder?.id ?? '')
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.node.kind).toBe('boolean')
    expect(useEditorStore.getState().objects.some((object) => object.id === cylinder?.id)).toBe(false)
    useEditorStore.getState().undo()
    expect(useEditorStore.getState().objects.some((object) => object.id === cylinder?.id)).toBe(true)
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.params).toEqual({
      kind: 'box',
      x: 120,
      y: 80,
      z: 10,
    })
  })
  it('toggles projection', () => {
    useEditorStore.getState().setProjection('orthographic')
    expect(useEditorStore.getState().projection).toBe('orthographic')
    useEditorStore.getState().setProjection('perspective')
    expect(useEditorStore.getState().projection).toBe('perspective')
  })
})

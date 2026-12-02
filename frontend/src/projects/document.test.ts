import { describe, expect, it } from 'vitest'
import { plateId, setBooleanPreparer, useEditorStore } from '../state/editorStore'
import { captureDocument, parseDocument } from './document'

describe('project document', () => {
  it('round-trips the plate and a boolean tree', async () => {
    useEditorStore.setState(useEditorStore.getInitialState(), true)
    setBooleanPreparer(async () => ({ positions: new Float32Array([0, 0, 0]), indices: new Uint32Array([0, 0, 0]), volume: 1 }))
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    await useEditorStore.getState().select(cylinder?.id ?? '')
    const saved = captureDocument(useEditorStore.getState().objects)
    const parsed = parseDocument(JSON.parse(JSON.stringify(saved)))
    expect(parsed.objects).toHaveLength(1)
    expect(parsed.objects[0]?.node.kind).toBe('boolean')
    useEditorStore.getState().loadScene(parsed.objects)
    expect(useEditorStore.getState().objects[0]?.status).toBe('building')
    expect(useEditorStore.getState().objects[0]?.node.kind).toBe('boolean')
  })

  it('round-trips a project whose solids were all deleted', () => {
    const saved = captureDocument([])
    const parsed = parseDocument(JSON.parse(JSON.stringify(saved)))
    expect(parsed.objects).toEqual([])
    useEditorStore.setState(useEditorStore.getInitialState(), true)
    useEditorStore.getState().loadScene(parsed.objects)
    expect(useEditorStore.getState().objects).toEqual([])
    expect(useEditorStore.getState().selectedId).toBeNull()
    useEditorStore.setState(useEditorStore.getInitialState(), true)
  })

  it('round-trips an imported reference mesh', () => {
    useEditorStore.setState(useEditorStore.getInitialState(), true)
    useEditorStore.getState().importReference('Bracket', new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint32Array([0, 1, 2]))
    const saved = captureDocument(useEditorStore.getState().objects)
    const parsed = parseDocument(JSON.parse(JSON.stringify(saved)))
    const mesh = parsed.objects.find((object) => object.name === 'Bracket')
    expect(mesh?.node).toEqual({ kind: 'reference', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] })
  })

  it('rejects a reference whose index is outside the vertex list', () => {
    const document = {
      version: 1,
      objects: [
        {
          id: 'mesh',
          name: 'Bracket',
          params: { kind: 'reference' },
          node: { kind: 'reference', positions: [0, 0, 0], indices: [0, 1, 2] },
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#888888',
        },
      ],
    }
    expect(() => parseDocument(document)).toThrow('Reference Bracket has no mesh.')
    document.objects[0].node = { kind: 'reference', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 3] }
    expect(() => parseDocument(document)).toThrow('Reference Bracket has a mesh index outside its vertices.')
  })

  it('round-trips an elliptical cylinder scale', () => {
    useEditorStore.setState(useEditorStore.getInitialState(), true)
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().setTransform(cylinder?.id ?? '', {
      position: cylinder?.position ?? [0, 0, 10],
      rotation: [0, 0, 0],
      scale: [2, 1, 1],
    })
    const saved = captureDocument(useEditorStore.getState().objects)
    const parsed = parseDocument(JSON.parse(JSON.stringify(saved)))
    const body = parsed.objects.find((object) => object.params.kind === 'cylinder')
    expect(body?.node).toEqual({
      kind: 'primitive',
      params: { kind: 'cylinder', diameter: 8, height: 20 },
      scale: [2, 1, 1],
    })
  })

  it('rejects a primitive scale that is not three positive numbers', () => {
    const document = {
      version: 1,
      objects: [
        {
          id: 'pin',
          name: 'Pin',
          params: { kind: 'cylinder', diameter: 8, height: 20 },
          node: { kind: 'primitive', params: { kind: 'cylinder', diameter: 8, height: 20 }, scale: [2, 0, 1] },
          position: [0, 0, 10],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#b7c4b1',
        },
      ],
    }
    expect(() => parseDocument(document)).toThrow('Solid Pin has a scale that is not three positive numbers.')
  })

  it('rejects a boolean that is missing an operand', () => {
    useEditorStore.setState(useEditorStore.getInitialState(), true)
    const saved = captureDocument(useEditorStore.getState().objects)
    const broken = JSON.parse(JSON.stringify(saved)) as { objects: Array<{ node: unknown }> }
    broken.objects[0].node = { kind: 'boolean', op: 'subtract' }
    expect(() => parseDocument(broken)).toThrow('Solid Plate is missing a boolean operand.')
  })
})

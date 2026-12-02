import { beforeEach, describe, expect, it } from 'vitest'
import { plateId, setBooleanPreparer, useEditorStore } from './editorStore'

beforeEach(() => {
  useEditorStore.setState(useEditorStore.getInitialState(), true)
  setBooleanPreparer(async () => ({ positions: new Float32Array([0, 0, 0]), indices: new Uint32Array([0, 0, 0]), volume: 1 }))
})

describe('editorStore', () => {
  it('selects and clears an object', () => {
    useEditorStore.getState().clearSelection()
    expect(useEditorStore.getState().selectedId).toBeNull()
    useEditorStore.getState().select(plateId)
    expect(useEditorStore.getState().selectedId).toBe(plateId)
  })

  it('stores a typed rotation and restores it on undo', () => {
    useEditorStore.getState().setTransform(plateId, {
      position: [0, 0, 5],
      rotation: [0, 0, Math.PI / 2],
      scale: [1, 1, 1],
    })
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.rotation[2]).toBeCloseTo(Math.PI / 2)
    useEditorStore.getState().undo()
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.rotation[2]).toBeCloseTo(0)
  })

  it('does not record an undo when the transform is unchanged', () => {
    useEditorStore.getState().setTransform(plateId, {
      position: [0, 0, 5],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    })
    expect(useEditorStore.getState().past).toHaveLength(0)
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

  it('subtracts a cylinder from the plate and restores both on undo', async () => {
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    expect(cylinder).toBeTruthy()
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    await useEditorStore.getState().select(cylinder?.id ?? '')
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
    useEditorStore.getState().redo()
    expect(useEditorStore.getState().objects.some((object) => object.id === cylinder?.id)).toBe(false)
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.node.kind).toBe('boolean')
  })

  it('puts a boolean on its own center so the gizmo sits on the part', async () => {
    const positions = new Float32Array([100, -5, 0, 110, -5, 0, 100, 5, 0, 110, 5, 10])
    setBooleanPreparer(async () => ({ positions, indices: new Uint32Array([0, 1, 2]), volume: 50 }))
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    await useEditorStore.getState().select(cylinder?.id ?? '')
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.position).toEqual([105, 0, 5])
    expect(plate?.node.kind).toBe('boolean')
    if (plate?.node.kind !== 'boolean') return
    expect(plate.node.target.position).toEqual([-105, 0, 0])
    expect(plate.node.tool.position).toEqual([13, 0, 5])
    const xs = [plate.mesh?.positions[0] ?? 0, plate.mesh?.positions[3] ?? 0]
    expect(Math.min(...xs)).toBe(-5)
    expect(Math.max(...xs)).toBe(5)
  })

  it('does not commit a boolean after the tool moves', async () => {
    let finish: (mesh: { positions: Float32Array; indices: Uint32Array; volume: number }) => void = () => undefined
    setBooleanPreparer(() => new Promise((resolve) => { finish = resolve }))
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    const pending = useEditorStore.getState().select(cylinder?.id ?? '')
    useEditorStore.getState().setTransform(cylinder?.id ?? '', {
      position: [4, 0, 10],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    })
    finish({ positions: new Float32Array([0, 0, 0]), indices: new Uint32Array([0, 0, 0]), volume: 1 })
    await pending
    expect(useEditorStore.getState().objects).toHaveLength(2)
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.params).toEqual({ kind: 'box', x: 120, y: 80, z: 10 })
    expect(useEditorStore.getState().booleanBusy).toBe(false)
  })

  it('drops a rejected boolean when the tool moved during the check', async () => {
    let fail: (error: Error) => void = () => undefined
    setBooleanPreparer(() => new Promise((_, reject) => { fail = reject }))
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    const pending = useEditorStore.getState().select(cylinder?.id ?? '')
    useEditorStore.getState().setTransform(cylinder?.id ?? '', {
      position: [4, 0, 10],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    })
    fail(new Error('The tool does not intersect the target.'))
    await pending
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.error).toBeNull()
    expect(plate?.status).not.toBe('error')
    expect(useEditorStore.getState().booleanBusy).toBe(false)
    expect(useEditorStore.getState().objects).toHaveLength(2)
  })

  it('clears a rejected boolean after the solid is moved', async () => {
    const mesh = { positions: new Float32Array([0, 0, 0]), indices: new Uint32Array([0, 0, 0]) }
    useEditorStore.getState().commitMesh(plateId, 1, mesh, 96000)
    setBooleanPreparer(async () => {
      throw new Error('The tool does not intersect the target.')
    })
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    await useEditorStore.getState().select(cylinder?.id ?? '')
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.status).toBe('error')
    useEditorStore.getState().setTransform(plateId, {
      position: [10, 0, 5],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    })
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.error).toBeNull()
    expect(plate?.status).toBe('ready')
    expect(plate?.position).toEqual([10, 0, 5])
  })

  it('keeps a dimension error when the solid is moved', () => {
    const mesh = { positions: new Float32Array([0, 0, 0]), indices: new Uint32Array([0, 0, 0]) }
    useEditorStore.getState().commitMesh(plateId, 1, mesh, 96000)
    useEditorStore.getState().setParams(plateId, { kind: 'box', x: 120, y: 80, z: 0 })
    useEditorStore.getState().setTransform(plateId, {
      position: [10, 0, 5],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    })
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.error).toBe('Dimensions must be greater than 0 mm.')
    expect(plate?.status).toBe('error')
  })

  it('marks a reference boolean on the target and clears it when the target moves', () => {
    const mesh = { positions: new Float32Array([0, 0, 0]), indices: new Uint32Array([0, 0, 0]) }
    useEditorStore.getState().commitMesh(plateId, 1, mesh, 96000)
    useEditorStore.getState().importReference('Corner', new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), new Uint32Array([0, 1, 2]))
    const reference = useEditorStore.getState().objects.find((object) => object.params.kind === 'reference')
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    useEditorStore.getState().select(reference?.id ?? '')
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.error).toBe('A reference mesh cannot be used in a boolean.')
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.status).toBe('error')
    expect(useEditorStore.getState().objects).toHaveLength(2)
    useEditorStore.getState().setTransform(plateId, {
      position: [4, 0, 5],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    })
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.error).toBeNull()
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.status).toBe('ready')
  })

  it('keeps both solids when the boolean is rejected', async () => {
    setBooleanPreparer(async () => {
      throw new Error('The tool does not intersect the target.')
    })
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().select(plateId)
    useEditorStore.getState().armBoolean('subtract')
    await useEditorStore.getState().select(cylinder?.id ?? '')
    expect(useEditorStore.getState().objects).toHaveLength(2)
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.params).toEqual({ kind: 'box', x: 120, y: 80, z: 10 })
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.error).toBe('The tool does not intersect the target.')
    expect(useEditorStore.getState().booleanBusy).toBe(false)
  })
  it('names a new solid with a number that is not already in the tree', () => {
    useEditorStore.getState().addSolid('box')
    useEditorStore.getState().addSolid('box')
    const first = useEditorStore.getState().objects.find((object) => object.name === 'Box 1')
    useEditorStore.getState().remove(first?.id ?? '')
    useEditorStore.getState().addSolid('box')
    const names = useEditorStore.getState().objects.map((object) => object.name)
    expect(names.filter((name) => name === 'Box 2')).toHaveLength(1)
    expect(names).toContain('Box 1')
  })

  it('duplicates a solid and deletes the copy', () => {
    useEditorStore.getState().duplicate(plateId)
    const copy = useEditorStore.getState().objects.find((object) => object.id !== plateId)
    expect(copy?.name).toBe('Plate copy')
    expect(copy?.position[0]).toBe(16)
    expect(copy?.params).toEqual({ kind: 'box', x: 120, y: 80, z: 10 })
    useEditorStore.getState().remove(copy?.id ?? '')
    expect(useEditorStore.getState().objects.map((object) => object.id)).toEqual([plateId])
    useEditorStore.getState().undo()
    expect(useEditorStore.getState().objects).toHaveLength(2)
  })

  it('gives a second copy its own name', () => {
    useEditorStore.getState().duplicate(plateId)
    useEditorStore.getState().duplicate(plateId)
    const names = useEditorStore.getState().objects.map((object) => object.name)
    expect(names).toContain('Plate copy')
    expect(names).toContain('Plate copy 2')
    expect(names.filter((name) => name === 'Plate copy')).toHaveLength(1)
  })

  it('toggles projection', () => {
    useEditorStore.getState().setProjection('orthographic')
    expect(useEditorStore.getState().projection).toBe('orthographic')
    useEditorStore.getState().setProjection('perspective')
    expect(useEditorStore.getState().projection).toBe('perspective')
  })

  it('keeps a non-uniform cylinder scale on the solid', () => {
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    expect(cylinder).toBeTruthy()
    useEditorStore.getState().setTransform(cylinder?.id ?? '', {
      position: cylinder?.position ?? [0, 0, 10],
      rotation: [0, 0, 0],
      scale: [2, 1, 1],
    })
    const scaled = useEditorStore.getState().objects.find((object) => object.id === cylinder?.id)
    expect(scaled?.params).toEqual({ kind: 'cylinder', diameter: 8, height: 20 })
    expect(scaled?.node).toEqual({ kind: 'primitive', params: { kind: 'cylinder', diameter: 8, height: 20 }, scale: [2, 1, 1] })
    expect(scaled?.scale).toEqual([1, 1, 1])
    expect(scaled?.position[2]).toBe(10)
    expect(scaled?.status).toBe('building')
  })

  it('bakes a uniform cylinder scale into the diameter', () => {
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().setTransform(cylinder?.id ?? '', {
      position: cylinder?.position ?? [0, 0, 10],
      rotation: [0, 0, 0],
      scale: [2, 2, 1],
    })
    const scaled = useEditorStore.getState().objects.find((object) => object.id === cylinder?.id)
    expect(scaled?.params).toEqual({ kind: 'cylinder', diameter: 16, height: 20 })
    expect(scaled?.node).toEqual({ kind: 'primitive', params: { kind: 'cylinder', diameter: 16, height: 20 } })
    expect(scaled?.position[2]).toBe(10)
  })

  it('bakes a second scale back into a circle when the axes match', () => {
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    const id = cylinder?.id ?? ''
    const position = cylinder?.position ?? [0, 0, 10]
    useEditorStore.getState().setTransform(id, { position, rotation: [0, 0, 0], scale: [2, 1, 1] })
    useEditorStore.getState().setPrimitiveScale(id, [2, 2, 1])
    const scaled = useEditorStore.getState().objects.find((object) => object.id === id)
    expect(scaled?.params).toEqual({ kind: 'cylinder', diameter: 16, height: 20 })
    expect(scaled?.node).toEqual({ kind: 'primitive', params: { kind: 'cylinder', diameter: 16, height: 20 } })
  })

  it('rejects a zero scale and leaves the solid unchanged', () => {
    useEditorStore.getState().addSolid('cylinder')
    const cylinder = useEditorStore.getState().objects.find((object) => object.params.kind === 'cylinder')
    useEditorStore.getState().setTransform(cylinder?.id ?? '', {
      position: cylinder?.position ?? [0, 0, 10],
      rotation: [0, 0, 0],
      scale: [0, 1, 1],
    })
    const scaled = useEditorStore.getState().objects.find((object) => object.id === cylinder?.id)
    expect(scaled?.error).toBe('Scale must be greater than 0.')
    expect(scaled?.scale).toEqual([1, 1, 1])
    expect(scaled?.params).toEqual({ kind: 'cylinder', diameter: 8, height: 20 })
    expect(scaled?.revision).toBe(cylinder?.revision)
  })

  it('bakes a non-uniform box scale into its dimensions', () => {
    useEditorStore.getState().setTransform(plateId, {
      position: [0, 0, 5],
      rotation: [0, 0, 0],
      scale: [2, 1, 1],
    })
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.params).toEqual({ kind: 'box', x: 240, y: 80, z: 10 })
    expect(plate?.scale).toEqual([1, 1, 1])
    expect(plate?.node).toEqual({ kind: 'primitive', params: { kind: 'box', x: 240, y: 80, z: 10 } })
  })

  it('keeps a lifted solid off the plane when its width changes', () => {
    useEditorStore.getState().setTransform(plateId, { position: [0, 0, 25], rotation: [0, 0, 0], scale: [1, 1, 1] })
    useEditorStore.getState().setParams(plateId, { kind: 'box', x: 100, y: 80, z: 10 })
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.position[2]).toBe(25)
  })

  it('keeps the gap under a lifted solid when its height changes', () => {
    useEditorStore.getState().setTransform(plateId, { position: [0, 0, 25], rotation: [0, 0, 0], scale: [1, 1, 1] })
    useEditorStore.getState().setParams(plateId, { kind: 'box', x: 120, y: 80, z: 20 })
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.position[2]).toBe(30)
  })

  it('keeps a resting plate on the plane when its height changes', () => {
    useEditorStore.getState().setParams(plateId, { kind: 'box', x: 120, y: 80, z: 20 })
    expect(useEditorStore.getState().objects.find((object) => object.id === plateId)?.position[2]).toBe(10)
  })

  it('leaves a rotated solid where it is when its size changes', () => {
    useEditorStore.getState().setTransform(plateId, { position: [0, 0, 25], rotation: [0, 0, Math.PI / 2], scale: [1, 1, 1] })
    useEditorStore.getState().setParams(plateId, { kind: 'box', x: 120, y: 80, z: 20 })
    const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
    expect(plate?.position).toEqual([0, 0, 25])
    expect(plate?.params).toEqual({ kind: 'box', x: 120, y: 80, z: 20 })
  })
})

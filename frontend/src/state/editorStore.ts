import { create } from 'zustand'
import { primitiveNode, type BooleanOp, type PlacedNode, type ShapeNode } from '../geometry/shapeTree'
import { bakeScale, defaultSolid, solidLabel, validateSolid, type SolidKind, type SolidParams } from '../geometry/solids'

export type Vec3 = [number, number, number]
export type Projection = 'perspective' | 'orthographic'
export type GizmoMode = 'translate' | 'rotate' | 'scale'
export type BodyParams = SolidParams | { kind: 'boolean'; op: BooleanOp }

export type MeshBuffers = {
  positions: Float32Array
  indices: Uint32Array
}

export type SceneObject = {
  id: string
  name: string
  params: BodyParams
  node: ShapeNode
  position: Vec3
  rotation: Vec3
  scale: Vec3
  color: string
  volume: number | null
  mesh: MeshBuffers | null
  status: 'building' | 'ready' | 'error'
  error: string | null
  revision: number
}

export const plateId = 'plate'

const colors: Record<SolidKind, string> = {
  box: '#c5ccd6',
  cylinder: '#b7c4b1',
  sphere: '#c4b7a8',
  cone: '#aeb9c9',
}

function restingHeight(params: SolidParams) {
  switch (params.kind) {
    case 'box':
      return params.z / 2
    case 'cylinder':
    case 'cone':
      return params.height / 2
    case 'sphere':
      return params.diameter / 2
  }
}

function createObject(id: string, name: string, params: SolidParams, position: Vec3): SceneObject {
  return {
    id,
    name,
    params,
    node: primitiveNode(params),
    position,
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: colors[params.kind],
    volume: null,
    mesh: null,
    status: 'building',
    error: null,
    revision: 1,
  }
}

const plate = createObject(plateId, 'Plate', { kind: 'box', x: 120, y: 80, z: 10 }, [0, 0, 5])

type Transform = Pick<SceneObject, 'position' | 'rotation' | 'scale'>

type Snapshot = {
  objects: SceneObject[]
  selectedId: string | null
}

type EditorState = {
  objects: SceneObject[]
  selectedId: string | null
  pendingBoolean: BooleanOp | null
  past: Snapshot[]
  future: Snapshot[]
  projection: Projection
  gizmoMode: GizmoMode
  gridVisible: boolean
  gizmoDragging: boolean
  cursor: Vec3 | null
  select: (id: string) => void
  clearSelection: () => void
  setTransform: (id: string, transform: Transform) => void
  setParams: (id: string, params: SolidParams) => void
  commitMesh: (id: string, revision: number, mesh: MeshBuffers, volume: number) => void
  failSolid: (id: string, revision: number, error: string) => void
  addSolid: (kind: SolidKind) => void
  duplicate: (id: string) => void
  remove: (id: string) => void
  armBoolean: (op: BooleanOp) => void
  undo: () => void
  redo: () => void
  setProjection: (projection: Projection) => void
  setGizmoMode: (mode: GizmoMode) => void
  setGridVisible: (visible: boolean) => void
  setGizmoDragging: (dragging: boolean) => void
  setCursor: (cursor: Vec3 | null) => void
}

function capture(state: Pick<EditorState, 'objects' | 'selectedId'>): Snapshot {
  return {
    selectedId: state.selectedId,
    objects: state.objects.map((object) => ({
      ...object,
      mesh: null,
      volume: null,
      status: 'building',
      error: null,
    })),
  }
}

function remember(state: EditorState, next: Partial<EditorState>): Partial<EditorState> {
  return {
    ...next,
    past: [...state.past, capture(state)].slice(-100),
    future: [],
  }
}

function placed(object: SceneObject): PlacedNode {
  return { node: object.node, position: object.position, rotation: object.rotation }
}

export const useEditorStore = create<EditorState>((set, get) => ({
  objects: [plate],
  selectedId: plateId,
  pendingBoolean: null,
  past: [],
  future: [],
  projection: 'perspective',
  gizmoMode: 'translate',
  gridVisible: true,
  gizmoDragging: false,
  cursor: null,
  select: (id) => {
    const state = get()
    if (state.pendingBoolean && state.selectedId && state.selectedId !== id) {
      const op = state.pendingBoolean
      set((current) => applyBoolean(current, current.selectedId as string, id, op))
      return
    }
    set({ selectedId: id, pendingBoolean: null })
  },
  clearSelection: () => set({ selectedId: null, pendingBoolean: null }),
  setTransform: (id, transform) =>
    set((state) =>
      remember(state, {
        objects: state.objects.map((object) => {
          if (object.id !== id) return object
          const next = { ...object, ...transform }
          const scaled = next.scale.some((value) => Math.abs(value - 1) > 1e-6)
          if (!scaled) return next
          if (next.params.kind === 'boolean') {
            return { ...next, scale: [1, 1, 1] as Vec3, status: 'error', error: 'Scale the primitives before a boolean.' }
          }
          const params = bakeScale(next.params, next.scale)
          const invalid = validateSolid(params)
          return {
            ...next,
            params,
            node: primitiveNode(params),
            scale: [1, 1, 1] as Vec3,
            position: [next.position[0], next.position[1], restingHeight(params)],
            status: invalid ? 'error' : 'building',
            error: invalid,
            revision: next.revision + 1,
          }
        }),
      }),
    ),
  setParams: (id, params) =>
    set((state) =>
      remember(state, {
        objects: state.objects.map((object) => {
          if (object.id !== id || object.params.kind === 'boolean') return object
          const invalid = validateSolid(params)
          return {
            ...object,
            params,
            node: primitiveNode(params),
            position: [object.position[0], object.position[1], restingHeight(params)],
            status: invalid ? 'error' : 'building',
            error: invalid,
            revision: object.revision + 1,
          }
        }),
      }),
    ),
  commitMesh: (id, revision, mesh, volume) =>
    set((state) => ({
      objects: state.objects.map((object) =>
        object.id === id && object.revision === revision
          ? { ...object, mesh, volume, status: 'ready', error: null }
          : object,
      ),
    })),
  failSolid: (id, revision, error) =>
    set((state) => ({
      objects: state.objects.map((object) =>
        object.id === id && object.revision === revision ? { ...object, status: 'error', error } : object,
      ),
    })),
  addSolid: (kind) =>
    set((state) => {
      const params = defaultSolid(kind)
      const count = state.objects.filter((object) => object.params.kind === kind).length + 1
      const id = crypto.randomUUID()
      const object = createObject(id, `${solidLabel(kind)} ${count}`, params, [90 + state.objects.length * 28, 0, restingHeight(params)])
      return remember(state, { objects: [...state.objects, object], selectedId: id, pendingBoolean: null })
    }),
  duplicate: (id) =>
    set((state) => {
      const source = state.objects.find((object) => object.id === id)
      if (!source) return state
      const copy = structuredClone(source)
      copy.id = crypto.randomUUID()
      copy.name = `${source.name} copy`
      copy.position = [source.position[0] + 16, source.position[1], source.position[2]]
      copy.mesh = null
      copy.volume = null
      copy.status = 'building'
      copy.error = null
      copy.revision = 1
      return remember(state, { objects: [...state.objects, copy], selectedId: copy.id, pendingBoolean: null })
    }),
  remove: (id) =>
    set((state) =>
      remember(state, {
        objects: state.objects.filter((object) => object.id !== id),
        selectedId: state.selectedId === id ? null : state.selectedId,
        pendingBoolean: null,
      }),
    ),
  armBoolean: (op) => set({ pendingBoolean: op }),
  undo: () =>
    set((state) => {
      const previous = state.past.at(-1)
      if (!previous) return state
      return {
        objects: previous.objects,
        selectedId: previous.selectedId,
        pendingBoolean: null,
        past: state.past.slice(0, -1),
        future: [capture(state), ...state.future],
      }
    }),
  redo: () =>
    set((state) => {
      const next = state.future[0]
      if (!next) return state
      return {
        objects: next.objects,
        selectedId: next.selectedId,
        pendingBoolean: null,
        past: [...state.past, capture(state)],
        future: state.future.slice(1),
      }
    }),
  setProjection: (projection) => set({ projection }),
  setGizmoMode: (gizmoMode) => set({ gizmoMode }),
  setGridVisible: (gridVisible) => set({ gridVisible }),
  setGizmoDragging: (gizmoDragging) => set({ gizmoDragging }),
  setCursor: (cursor) => set({ cursor }),
}))

function applyBoolean(state: EditorState, targetId: string, toolId: string, op: BooleanOp): Partial<EditorState> {
  const target = state.objects.find((object) => object.id === targetId)
  const tool = state.objects.find((object) => object.id === toolId)
  if (!target || !tool) return { pendingBoolean: null }
  const result: SceneObject = {
    ...target,
    params: { kind: 'boolean', op },
    node: { kind: 'boolean', op, target: placed(target), tool: placed(tool) },
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    mesh: null,
    volume: null,
    status: 'building',
    error: null,
    revision: target.revision + 1,
  }
  return remember(state, {
    objects: state.objects.filter((object) => object.id !== toolId).map((object) => (object.id === targetId ? result : object)),
    selectedId: targetId,
    pendingBoolean: null,
  })
}

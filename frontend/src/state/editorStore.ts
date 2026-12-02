import { create } from 'zustand'
import { buildSolid } from '../geometry/session'
import { primitiveNode, type BooleanOp, type PlacedNode, type ShapeNode } from '../geometry/shapeTree'
import { bakeScale, defaultSolid, solidLabel, validateSolid, type SolidKind, type SolidParams } from '../geometry/solids'

export type Vec3 = [number, number, number]
export type Projection = 'perspective' | 'orthographic'
export type GizmoMode = 'translate' | 'rotate' | 'scale'
export type BodyParams = SolidParams | { kind: 'boolean'; op: BooleanOp } | { kind: 'reference' }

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
  meshRevision: number | null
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

function nextSolidName(objects: SceneObject[], kind: SolidKind) {
  const label = solidLabel(kind)
  const used = new Set(
    objects.flatMap((object) => {
      const match = new RegExp(`^${label} (\\d+)$`).exec(object.name)
      return match ? [Number(match[1])] : []
    }),
  )
  let number = 1
  while (used.has(number)) number += 1
  return `${label} ${number}`
}

function nextCopyName(objects: SceneObject[], sourceName: string) {
  const base = `${sourceName} copy`
  const taken = new Set(objects.map((object) => object.name))
  if (!taken.has(base)) return base
  let number = 2
  while (taken.has(`${base} ${number}`)) number += 1
  return `${base} ${number}`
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
    meshRevision: null,
    status: 'building',
    error: null,
    revision: 1,
  }
}

const plate = createObject(plateId, 'Plate', { kind: 'box', x: 120, y: 80, z: 10 }, [0, 0, 5])
let revisionClock = 1

function nextRevision() {
  revisionClock += 1
  return revisionClock
}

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
  booleanBusy: boolean
  cursor: Vec3 | null
  select: (id: string) => Promise<void> | void
  clearSelection: () => void
  setTransform: (id: string, transform: Transform) => void
  setParams: (id: string, params: SolidParams) => void
  setPrimitiveScale: (id: string, scale: Vec3) => void
  commitMesh: (id: string, revision: number, mesh: MeshBuffers, volume: number) => void
  failSolid: (id: string, revision: number, error: string) => void
  addSolid: (kind: SolidKind) => void
  duplicate: (id: string) => void
  remove: (id: string) => void
  armBoolean: (op: BooleanOp) => void
  undo: () => void
  redo: () => void
  importReference: (name: string, positions: Float32Array, indices: Uint32Array) => void
  loadScene: (bodies: Array<Omit<SceneObject, 'mesh' | 'volume' | 'meshRevision' | 'status' | 'error' | 'revision'>>) => void
  setProjection: (projection: Projection) => void
  setGizmoMode: (mode: GizmoMode) => void
  setGridVisible: (visible: boolean) => void
  setGizmoDragging: (dragging: boolean) => void
  setCursor: (cursor: Vec3 | null) => void
}

function capture(state: Pick<EditorState, 'objects' | 'selectedId'>): Snapshot {
  return {
    selectedId: state.selectedId,
    objects: state.objects.map((object) =>
      object.node.kind === 'reference'
        ? { ...object }
        : {
            ...object,
            mesh: null,
            volume: null,
            meshRevision: null,
            status: 'building',
            error: null,
          },
    ),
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

function subVec(left: Vec3, right: Vec3): Vec3 {
  return [left[0] - right[0], left[1] - right[1], left[2] - right[2]]
}

function boundsCenter(positions: ArrayLike<number>): Vec3 {
  if (positions.length < 3) return [0, 0, 0]
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let minZ = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  let maxZ = Number.NEGATIVE_INFINITY
  for (let index = 0; index < positions.length; index += 3) {
    const x = positions[index] ?? 0
    const y = positions[index + 1] ?? 0
    const z = positions[index + 2] ?? 0
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (z < minZ) minZ = z
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
    if (z > maxZ) maxZ = z
  }
  return [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2]
}

function localPositions(positions: Float32Array, center: Vec3) {
  const local = new Float32Array(positions.length)
  for (let index = 0; index < positions.length; index += 3) {
    local[index] = (positions[index] ?? 0) - center[0]
    local[index + 1] = (positions[index + 1] ?? 0) - center[1]
    local[index + 2] = (positions[index + 2] ?? 0) - center[2]
  }
  return local
}

function stamp(object: SceneObject) {
  return { revision: object.revision, position: object.position, rotation: object.rotation }
}

function sameVec(left: Vec3, right: Vec3) {
  return left.every((value, index) => Math.abs(value - right[index]) < 1e-6)
}

function nodeScale(node: ShapeNode): Vec3 {
  return node.kind === 'primitive' && node.scale ? node.scale : [1, 1, 1]
}

function uniformAxes(kind: SolidParams['kind'], scale: Vec3) {
  const [x, y, z] = scale
  if (kind === 'sphere') return Math.abs(x - y) < 1e-6 && Math.abs(y - z) < 1e-6
  if (kind === 'cylinder' || kind === 'cone') return Math.abs(x - y) < 1e-6
  return true
}

function halfExtent(params: SolidParams, scale: Vec3) {
  const z = Math.abs(scale[2])
  if (params.kind === 'sphere') return (Math.abs(params.diameter) * z) / 2
  if (params.kind === 'box') return (Math.abs(params.z) * z) / 2
  return (Math.abs(params.height) * z) / 2
}

function anchoredZ(object: SceneObject, nextParams: SolidParams, nextScale: Vec3) {
  if (object.rotation.some((value) => Math.abs(value) > 1e-6)) return object.position[2]
  const params = object.params
  if (params.kind === 'boolean' || params.kind === 'reference') return object.position[2]
  const bottom = object.position[2] - halfExtent(params, nodeScale(object.node))
  return bottom + halfExtent(nextParams, nextScale)
}

function applyAbsoluteScale(object: SceneObject, scale: Vec3): SceneObject {
  if (scale.some((value) => !(value > 1e-6))) {
    return { ...object, scale: [1, 1, 1], status: 'error', error: 'Scale must be greater than 0.' }
  }
  const params = object.params
  if (params.kind === 'boolean' || params.kind === 'reference') return object
  if (uniformAxes(params.kind, scale)) {
    const baked = bakeScale(params, scale)
    const invalid = validateSolid(baked)
    return {
      ...object,
      params: baked,
      node: primitiveNode(baked),
      scale: [1, 1, 1],
      position: [object.position[0], object.position[1], anchoredZ(object, baked, [1, 1, 1])],
      status: invalid ? 'error' : 'building',
      error: invalid,
      revision: object.revision + 1,
    }
  }
  return {
    ...object,
    node: { kind: 'primitive', params, scale },
    scale: [1, 1, 1],
    position: [object.position[0], object.position[1], anchoredZ(object, params, scale)],
    status: 'building',
    error: null,
    revision: object.revision + 1,
  }
}

function sameStamp(object: SceneObject, marked: ReturnType<typeof stamp>) {
  return (
    object.revision === marked.revision &&
    object.position.every((value, index) => value === marked.position[index]) &&
    object.rotation.every((value, index) => value === marked.rotation[index])
  )
}

let booleanTicket = 0
let prepareBoolean: (node: ShapeNode) => Promise<MeshBuffers & { volume: number }> = buildSolid

function nextBooleanTicket() {
  booleanTicket += 1
  return booleanTicket
}

export function setBooleanPreparer(prepare: typeof prepareBoolean) {
  prepareBoolean = prepare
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
  booleanBusy: false,
  cursor: null,
  select: (id) => {
    const state = get()
    if (state.pendingBoolean && state.selectedId && state.selectedId !== id) {
      if (state.booleanBusy) return
      const op = state.pendingBoolean
      const targetId = state.selectedId
      const target = state.objects.find((object) => object.id === targetId)
      const tool = state.objects.find((object) => object.id === id)
      if (!target || !tool) {
        set({ pendingBoolean: null })
        return
      }
      if (target.node.kind === 'reference' || tool.node.kind === 'reference') {
        set((current) => applyBoolean(current, targetId, id, op))
        return
      }
      const node: ShapeNode = { kind: 'boolean', op, target: placed(target), tool: placed(tool) }
      const targetStamp = stamp(target)
      const toolStamp = stamp(tool)
      const ticket = nextBooleanTicket()
      set({ booleanBusy: true })
      return prepareBoolean(node)
        .then((mesh) => {
          if (ticket !== booleanTicket) return
          set((current) => {
            const liveTarget = current.objects.find((object) => object.id === targetId)
            const liveTool = current.objects.find((object) => object.id === id)
            if (!liveTarget || !liveTool || !sameStamp(liveTarget, targetStamp) || !sameStamp(liveTool, toolStamp)) {
              return { booleanBusy: false, pendingBoolean: null }
            }
            const applied = applyBoolean(current, targetId, id, op)
            if (!applied.objects) return { ...applied, booleanBusy: false }
            const center = boundsCenter(mesh.positions)
            const positions = localPositions(mesh.positions, center)
            return {
              ...applied,
              booleanBusy: false,
              objects: applied.objects.map((object) =>
                object.id === targetId && object.node.kind === 'boolean'
                  ? {
                      ...object,
                      position: center,
                      node: {
                        ...object.node,
                        target: { ...object.node.target, position: subVec(object.node.target.position, center) },
                        tool: { ...object.node.tool, position: subVec(object.node.tool.position, center) },
                      },
                      mesh: { positions, indices: mesh.indices },
                      volume: mesh.volume,
                      meshRevision: object.revision,
                      status: 'ready' as const,
                      error: null,
                    }
                  : object,
              ),
            }
          })
        })
        .catch((error: unknown) => {
          if (ticket !== booleanTicket) return
          const message = error instanceof Error ? error.message : 'OpenCascade could not combine these solids.'
          set((current) => {
            const liveTarget = current.objects.find((object) => object.id === targetId)
            const liveTool = current.objects.find((object) => object.id === id)
            if (!liveTarget || !liveTool || !sameStamp(liveTarget, targetStamp) || !sameStamp(liveTool, toolStamp)) {
              return { booleanBusy: false, pendingBoolean: null }
            }
            return {
              booleanBusy: false,
              pendingBoolean: null,
              objects: current.objects.map((object) => (object.id === targetId ? { ...object, status: 'error', error: message } : object)),
            }
          })
        })
    }
    set({ selectedId: id, pendingBoolean: null })
  },
  clearSelection: () => set({ selectedId: null, pendingBoolean: null }),
  setTransform: (id, transform) =>
    set((state) => {
      const current = state.objects.find((object) => object.id === id)
      if (!current || (sameVec(current.position, transform.position) && sameVec(current.rotation, transform.rotation) && sameVec(current.scale, transform.scale))) {
        return state
      }
      return remember(state, {
        objects: state.objects.map((object) => {
          if (object.id !== id) return object
          const next = { ...object, ...transform }
          const scaled = next.scale.some((value) => Math.abs(value - 1) > 1e-6)
          if (!scaled) {
            if (!builtSolid(next) || !next.error) return next
            return { ...next, status: 'ready', error: null }
          }
          if (next.params.kind === 'boolean') {
            return { ...next, scale: [1, 1, 1] as Vec3, status: 'error', error: 'Scale the primitives before a boolean.' }
          }
          if (next.params.kind === 'reference') return next
          const base = nodeScale(next.node)
          const absolute: Vec3 = [
            base[0] * Math.abs(next.scale[0]),
            base[1] * Math.abs(next.scale[1]),
            base[2] * Math.abs(next.scale[2]),
          ]
          return applyAbsoluteScale(next, absolute)
        }),
      })
    }),
  setParams: (id, params) =>
    set((state) =>
      remember(state, {
        objects: state.objects.map((object) => {
          if (object.id !== id || object.params.kind === 'boolean' || object.params.kind === 'reference') return object
          const invalid = validateSolid(params)
          const scale = object.node.kind === 'primitive' ? object.node.scale : undefined
          return {
            ...object,
            params,
            node: scale ? { kind: 'primitive', params, scale } : primitiveNode(params),
            position: [object.position[0], object.position[1], anchoredZ(object, params, scale ?? [1, 1, 1])],
            status: invalid ? 'error' : 'building',
            error: invalid,
            revision: object.revision + 1,
          }
        }),
      }),
    ),
  setPrimitiveScale: (id, scale) =>
    set((state) => {
      const current = state.objects.find((object) => object.id === id)
      if (!current || current.params.kind === 'boolean' || current.params.kind === 'reference') return state
      if (sameVec(nodeScale(current.node), scale)) return state
      return remember(state, {
        objects: state.objects.map((object) => (object.id === id ? applyAbsoluteScale(object, scale) : object)),
      })
    }),
  commitMesh: (id, revision, mesh, volume) =>
    set((state) => ({
      objects: state.objects.map((object) =>
        object.id === id && object.revision === revision
          ? { ...object, mesh, volume, meshRevision: revision, status: 'ready', error: null }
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
      const id = crypto.randomUUID()
      const object = createObject(id, nextSolidName(state.objects, kind), params, [90 + state.objects.length * 28, 0, restingHeight(params)])
      return remember(state, { objects: [...state.objects, object], selectedId: id, pendingBoolean: null })
    }),
  duplicate: (id) =>
    set((state) => {
      const source = state.objects.find((object) => object.id === id)
      if (!source) return state
      const copy = structuredClone(source)
      copy.id = crypto.randomUUID()
      copy.name = nextCopyName(state.objects, source.name)
      copy.position = [source.position[0] + 16, source.position[1], source.position[2]]
      if (source.node.kind === 'reference') {
        copy.status = 'ready'
      } else {
        copy.mesh = null
        copy.volume = null
        copy.meshRevision = null
        copy.status = 'building'
        copy.error = null
        copy.revision = 1
      }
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
  undo: () => {
    nextBooleanTicket()
    set((state) => {
      const previous = state.past.at(-1)
      if (!previous) return { booleanBusy: false }
      return {
        objects: previous.objects,
        selectedId: previous.selectedId,
        pendingBoolean: null,
        booleanBusy: false,
        past: state.past.slice(0, -1),
        future: [capture(state), ...state.future],
      }
    })
  },
  redo: () => {
    nextBooleanTicket()
    set((state) => {
      const next = state.future[0]
      if (!next) return { booleanBusy: false }
      return {
        objects: next.objects,
        selectedId: next.selectedId,
        pendingBoolean: null,
        booleanBusy: false,
        past: [...state.past, capture(state)],
        future: state.future.slice(1),
      }
    })
  },
  importReference: (name, positions, indices) =>
    set((state) => {
      const id = crypto.randomUUID()
      const object: SceneObject = {
        id,
        name,
        params: { kind: 'reference' },
        node: { kind: 'reference', positions: Array.from(positions), indices: Array.from(indices) },
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#9aa7b8',
        volume: null,
        mesh: { positions, indices },
        meshRevision: 1,
        status: 'ready',
        error: null,
        revision: 1,
      }
      return remember(state, { objects: [...state.objects, object], selectedId: id, pendingBoolean: null })
    }),
  loadScene: (bodies) => {
    nextBooleanTicket()
    set({
      booleanBusy: false,
      objects: bodies.map((body) => {
        const revision = nextRevision()
        return body.node.kind === 'reference'
          ? {
              ...body,
              mesh: {
                positions: Float32Array.from(body.node.positions),
                indices: Uint32Array.from(body.node.indices),
              },
              volume: null,
              meshRevision: revision,
              status: 'ready' as const,
              error: null,
              revision,
            }
          : {
              ...body,
              mesh: null,
              volume: null,
              meshRevision: null,
              status: 'building' as const,
              error: null,
              revision,
            }
      }),
      selectedId: bodies[0]?.id ?? null,
      pendingBoolean: null,
      past: [],
      future: [],
    })
  },
  setProjection: (projection) => set({ projection }),
  setGizmoMode: (gizmoMode) => set({ gizmoMode }),
  setGridVisible: (gridVisible) => set({ gridVisible }),
  setGizmoDragging: (gizmoDragging) => set({ gizmoDragging }),
  setCursor: (cursor) => set({ cursor }),
}))

function builtSolid(object: SceneObject) {
  if (!object.mesh || object.meshRevision !== object.revision) return false
  if (object.params.kind === 'boolean' || object.params.kind === 'reference') return true
  return validateSolid(object.params) === null
}

function applyBoolean(state: EditorState, targetId: string, toolId: string, op: BooleanOp): Partial<EditorState> {
  const target = state.objects.find((object) => object.id === targetId)
  const tool = state.objects.find((object) => object.id === toolId)
  if (!target || !tool) return { pendingBoolean: null }
  if (target.node.kind === 'reference' || tool.node.kind === 'reference') {
    return {
      objects: state.objects.map((object) =>
        object.id === targetId
          ? { ...object, status: 'error', error: 'A reference mesh cannot be used in a boolean.' }
          : object,
      ),
      pendingBoolean: null,
    }
  }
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

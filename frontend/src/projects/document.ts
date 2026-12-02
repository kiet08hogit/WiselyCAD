import type { BooleanOp, PlacedNode, ShapeNode } from '../geometry/shapeTree'
import { validateSolid, type SolidParams } from '../geometry/solids'
import type { BodyParams, SceneObject, Vec3 } from '../state/editorStore'

export const documentVersion = 1

export type PersistedObject = {
  id: string
  name: string
  params: BodyParams
  node: ShapeNode
  position: Vec3
  rotation: Vec3
  scale: Vec3
  color: string
}

export type ProjectDocument = {
  version: typeof documentVersion
  objects: PersistedObject[]
}

export function captureDocument(objects: SceneObject[]): ProjectDocument {
  return {
    version: documentVersion,
    objects: objects.map((object) => ({
      id: object.id,
      name: object.name,
      params: object.params,
      node: object.node,
      position: object.position,
      rotation: object.rotation,
      scale: object.scale,
      color: object.color,
    })),
  }
}

export function parseDocument(raw: unknown): ProjectDocument {
  if (!raw || typeof raw !== 'object') throw new Error('The saved project is not a document.')
  const record = raw as { version?: unknown; objects?: unknown }
  if (record.version !== documentVersion || !Array.isArray(record.objects)) {
    throw new Error('The saved project document is not a WiselyCAD version 1 file.')
  }
  return {
    version: documentVersion,
    objects: record.objects.map(parseObject),
  }
}

function parseObject(raw: unknown): PersistedObject {
  if (!raw || typeof raw !== 'object') throw new Error('A saved solid is missing.')
  const record = raw as Partial<PersistedObject>
  if (typeof record.id !== 'string' || typeof record.name !== 'string' || typeof record.color !== 'string') {
    throw new Error('A saved solid is missing its identity.')
  }
  const node = readNode(record.node, record.name)
  return {
    id: record.id,
    name: record.name,
    params: readParams(record.params, node, record.name),
    node,
    position: vector(record.position),
    rotation: vector(record.rotation),
    scale: vector(record.scale),
    color: record.color,
  }
}

function readNode(value: unknown, name: string): ShapeNode {
  if (!value || typeof value !== 'object') throw new Error(`Solid ${name} has no geometry record.`)
  const kind = (value as { kind?: unknown }).kind
  if (kind === 'primitive') {
    const params = (value as { params?: unknown }).params
    if (!isSolidParams(params)) throw new Error(`Solid ${name} has no dimensions.`)
    const invalid = validateSolid(params)
    if (invalid) throw new Error(`Solid ${name}: ${invalid}`)
    const scale = readScale((value as { scale?: unknown }).scale, name)
    return scale ? { kind: 'primitive', params, scale } : { kind: 'primitive', params }
  }
  if (kind === 'boolean') {
    const op = (value as { op?: unknown }).op
    if (!isBooleanOp(op)) throw new Error(`Solid ${name} has an unknown boolean.`)
    const record = value as { target?: unknown; tool?: unknown }
    return { kind: 'boolean', op, target: readPlaced(record.target, name), tool: readPlaced(record.tool, name) }
  }
  if (kind === 'reference') {
    const record = value as { positions?: unknown; indices?: unknown }
    if (!isNumberList(record.positions) || record.positions.length < 9 || record.positions.length % 3 !== 0) {
      throw new Error(`Reference ${name} has no mesh.`)
    }
    if (!isNumberList(record.indices) || record.indices.length < 3 || record.indices.length % 3 !== 0) {
      throw new Error(`Reference ${name} has no mesh.`)
    }
    const vertices = record.positions.length / 3
    if (record.indices.some((index) => !Number.isInteger(index) || index < 0 || index >= vertices)) {
      throw new Error(`Reference ${name} has a mesh index outside its vertices.`)
    }
    return { kind: 'reference', positions: record.positions, indices: record.indices }
  }
  throw new Error(`Solid ${name} has an unknown geometry record.`)
}

function readPlaced(value: unknown, name: string): PlacedNode {
  if (!value || typeof value !== 'object') throw new Error(`Solid ${name} is missing a boolean operand.`)
  const record = value as { node?: unknown; position?: unknown; rotation?: unknown }
  return { node: readNode(record.node, name), position: vector(record.position), rotation: vector(record.rotation) }
}

function readParams(value: unknown, node: ShapeNode, name: string): BodyParams {
  if (node.kind === 'primitive') {
    if (!sameRecord(value, node.params)) throw new Error(`Solid ${name} has dimensions that do not match its geometry record.`)
    return node.params
  }
  if (node.kind === 'boolean') {
    const params = value as { kind?: unknown; op?: unknown }
    if (params?.kind !== 'boolean' || params.op !== node.op) throw new Error(`Solid ${name} has a boolean that does not match its geometry record.`)
    return { kind: 'boolean', op: node.op }
  }
  if ((value as { kind?: unknown } | null)?.kind !== 'reference') throw new Error(`Reference ${name} has no mesh.`)
  return { kind: 'reference' }
}

function isSolidParams(value: unknown): value is SolidParams {
  if (!value || typeof value !== 'object') return false
  const kind = (value as { kind?: unknown }).kind
  return kind === 'box' || kind === 'cylinder' || kind === 'sphere' || kind === 'cone'
}

function isBooleanOp(value: unknown): value is BooleanOp {
  return value === 'union' || value === 'subtract' || value === 'intersect'
}

function isNumberList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number' && Number.isFinite(item))
}

function sameRecord(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right)
}

function readScale(value: unknown, name: string): Vec3 | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length !== 3 || value.some((item) => typeof item !== 'number' || !Number.isFinite(item) || item <= 0)) {
    throw new Error(`Solid ${name} has a scale that is not three positive numbers.`)
  }
  const scale: Vec3 = [value[0], value[1], value[2]]
  if (scale.every((item) => Math.abs(item - 1) < 1e-9)) return undefined
  return scale
}

function vector(value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || value.some((item) => typeof item !== 'number' || !Number.isFinite(item))) {
    throw new Error('A saved solid has a transform that is not three numbers.')
  }
  return [value[0], value[1], value[2]]
}

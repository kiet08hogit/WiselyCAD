import type { Vec3 } from '../state/editorStore'
import type { SolidParams } from './solids'

export type BooleanOp = 'union' | 'subtract' | 'intersect'

export type ShapeNode =
  | { kind: 'primitive'; params: SolidParams }
  | { kind: 'boolean'; op: BooleanOp; target: PlacedNode; tool: PlacedNode }

export type PlacedNode = {
  node: ShapeNode
  position: Vec3
  rotation: Vec3
}

export function primitiveNode(params: SolidParams): ShapeNode {
  return { kind: 'primitive', params }
}

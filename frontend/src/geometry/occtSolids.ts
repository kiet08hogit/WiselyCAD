import type { OpenCascadeInstance, TopoDS_Shape } from 'libcascade'
import type { BooleanOp, PlacedNode, ShapeNode } from './shapeTree'
import { validateSolid, type SolidParams } from './solids'

export type SolidMesh = {
  positions: Float32Array
  indices: Uint32Array
  volume: number
}

export function buildSolidMesh(oc: OpenCascadeInstance, node: ShapeNode): SolidMesh {
  const shape = evaluateNode(oc, node)
  const volume = measureVolume(oc, shape)
  const { positions, indices } = tessellate(oc, shape)
  return { positions, indices, volume }
}

function evaluateNode(oc: OpenCascadeInstance, node: ShapeNode): TopoDS_Shape {
  if (node.kind === 'primitive') {
    const invalid = validateSolid(node.params)
    if (invalid) throw new Error(invalid)
    return makeShape(oc, node.params)
  }
  const target = evaluatePlaced(oc, node.target)
  const tool = evaluatePlaced(oc, node.tool)
  const targetVolume = measureVolume(oc, target)
  const toolVolume = measureVolume(oc, tool)
  const result = combine(oc, node.op, target, tool)
  const volume = measureVolume(oc, result)
  if (node.op === 'subtract' && volume > targetVolume - 0.05) throw new Error('The tool does not intersect the target.')
  if (node.op === 'intersect' && volume < 0.05) throw new Error('The solids do not intersect.')
  if (node.op === 'union' && volume < Math.max(targetVolume, toolVolume) - 0.05) {
    throw new Error('The union did not combine the solids.')
  }
  return result
}

function evaluatePlaced(oc: OpenCascadeInstance, placed: PlacedNode) {
  return placeShape(oc, evaluateNode(oc, placed.node), placed.position, placed.rotation)
}

function combine(oc: OpenCascadeInstance, op: BooleanOp, target: TopoDS_Shape, tool: TopoDS_Shape) {
  const algorithm =
    op === 'union'
      ? new oc.BRepAlgoAPI_Fuse(target, tool)
      : op === 'subtract'
        ? new oc.BRepAlgoAPI_Cut(target, tool)
        : new oc.BRepAlgoAPI_Common(target, tool)
  algorithm.Build()
  if (!algorithm.IsDone() || algorithm.HasErrors()) throw new Error(`OpenCascade could not ${op} these solids.`)
  const shape = algorithm.Shape()
  if (shape.IsNull()) throw new Error(`OpenCascade could not ${op} these solids.`)
  return shape
}

function placeShape(oc: OpenCascadeInstance, shape: TopoDS_Shape, position: [number, number, number], rotation: [number, number, number]) {
  const idle = position.every((value) => Math.abs(value) < 1e-9) && rotation.every((value) => Math.abs(value) < 1e-9)
  if (idle) return shape
  const quaternion = new oc.gp_Quaternion()
  quaternion.SetEulerAngles(oc.gp_EulerSequence.gp_Intrinsic_XYZ, rotation[0], rotation[1], rotation[2])
  const spin = new oc.gp_Trsf()
  spin.SetRotation(quaternion)
  const placed = new oc.gp_Trsf()
  placed.SetTranslation(new oc.gp_Vec(position[0], position[1], position[2]))
  placed.Multiply(spin)
  return new oc.BRepBuilderAPI_Transform(shape, placed, true).Shape()
}

function makeShape(oc: OpenCascadeInstance, params: SolidParams) {
  switch (params.kind) {
    case 'box':
      return new oc.BRepPrimAPI_MakeBox(
        new oc.gp_Pnt(-params.x / 2, -params.y / 2, -params.z / 2),
        new oc.gp_Pnt(params.x / 2, params.y / 2, params.z / 2),
      ).Shape()
    case 'cylinder':
      return centerOnOrigin(oc, new oc.BRepPrimAPI_MakeCylinder(params.diameter / 2, params.height).Shape(), params.height)
    case 'sphere':
      return new oc.BRepPrimAPI_MakeSphere(params.diameter / 2).Shape()
    case 'cone':
      return centerOnOrigin(oc, new oc.BRepPrimAPI_MakeCone(params.diameter / 2, 0, params.height).Shape(), params.height)
  }
}

function centerOnOrigin(oc: OpenCascadeInstance, shape: TopoDS_Shape, height: number) {
  const trsf = new oc.gp_Trsf()
  trsf.SetTranslation(new oc.gp_Vec(0, 0, -height / 2))
  return new oc.BRepBuilderAPI_Transform(shape, trsf, true).Shape()
}

function measureVolume(oc: OpenCascadeInstance, shape: TopoDS_Shape) {
  const props = new oc.GProp_GProps()
  oc.BRepGProp.VolumeProperties(shape, props, true, false, false)
  return props.Mass()
}

function tessellate(oc: OpenCascadeInstance, shape: TopoDS_Shape) {
  new oc.BRepMesh_IncrementalMesh(shape, 0.2, false, 0.5, false)
  const positions: number[] = []
  const indices: number[] = []
  const explorer = new oc.TopExp_Explorer(shape, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE)

  while (explorer.More()) {
    const face = oc.TopoDS.Face(explorer.Current())
    const location = new oc.TopLoc_Location()
    const triangulation = oc.BRep_Tool.Triangulation(face, location, 0)
    if (triangulation && triangulation.NbNodes() > 0) {
      const offset = positions.length / 3
      const transform = location.IsIdentity() ? null : location.Transformation()
      const reversed = face.Orientation() === oc.TopAbs_Orientation.TopAbs_REVERSED
      for (let index = 1; index <= triangulation.NbNodes(); index += 1) {
        const point = triangulation.Node(index)
        if (transform) point.Transform(transform)
        positions.push(point.X(), point.Y(), point.Z())
      }
      for (let index = 1; index <= triangulation.NbTriangles(); index += 1) {
        const triangle = triangulation.Triangle(index).Get()
        const a = offset + triangle.theN1 - 1
        const b = offset + triangle.theN2 - 1
        const c = offset + triangle.theN3 - 1
        if (reversed) indices.push(a, c, b)
        else indices.push(a, b, c)
      }
    }
    explorer.Next()
  }

  if (indices.length === 0) throw new Error('OpenCascade produced a solid with no triangles.')
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }
}

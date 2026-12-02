import type { OpenCascadeInstance, TopoDS_Shape } from 'libcascade'
import type { Vec3 } from '../state/editorStore'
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

export function exportStep(oc: OpenCascadeInstance, node: ShapeNode, position: Vec3 = [0, 0, 0], rotation: Vec3 = [0, 0, 0]): Uint8Array {
  const shape = placeShape(oc, evaluateNode(oc, node), position, rotation)
  const writer = new oc.STEPControl_Writer()
  const transferred = writer.Transfer(shape, oc.STEPControl_StepModelType.STEPControl_AsIs, true, new oc.Message_ProgressRange())
  if (transferred !== oc.IFSelect_ReturnStatus.IFSelect_RetDone) throw new Error('OpenCascade could not translate this solid to STEP.')
  const path = `minicad-${crypto.randomUUID()}.step`
  const wrote = writer.Write(path)
  if (wrote !== oc.IFSelect_ReturnStatus.IFSelect_RetDone) throw new Error('OpenCascade could not write the STEP file.')
  const bytes = oc.FS.readFile(path) as Uint8Array
  oc.FS.unlink(path)
  return bytes
}

export function exportStl(oc: OpenCascadeInstance, node: ShapeNode, position: Vec3 = [0, 0, 0], rotation: Vec3 = [0, 0, 0]): Uint8Array {
  const shape = placeShape(oc, evaluateNode(oc, node), position, rotation)
  new oc.BRepMesh_IncrementalMesh(shape, 0.2, false, 0.5, false)
  const writer = new oc.StlAPI_Writer()
  const path = `minicad-${crypto.randomUUID()}.stl`
  const wrote = writer.Write(shape, path, new oc.Message_ProgressRange())
  if (!wrote) throw new Error('OpenCascade could not write the STL file.')
  const bytes = oc.FS.readFile(path) as Uint8Array
  oc.FS.unlink(path)
  return bytes
}

function evaluateNode(oc: OpenCascadeInstance, node: ShapeNode): TopoDS_Shape {
  if (node.kind === 'reference') throw new Error('A reference mesh is not a solid.')
  if (node.kind === 'primitive') {
    const invalid = validateSolid(node.params)
    if (invalid) throw new Error(invalid)
    if (node.scale && node.params.kind === 'cylinder') return makeEllipticalCylinder(oc, node.params, node.scale)
    if (node.scale && node.params.kind === 'cone') return makeEllipticalCone(oc, node.params, node.scale)
    if (node.scale && node.params.kind === 'sphere') return makeEllipticalSphere(oc, node.params, node.scale)
    const shape = makeShape(oc, node.params)
    return node.scale ? applyScale(oc, shape, node.scale) : shape
  }
  const target = evaluatePlaced(oc, node.target)
  const tool = evaluatePlaced(oc, node.tool)
  const targetVolume = measureVolume(oc, target)
  const toolVolume = measureVolume(oc, tool)
  const result = combine(oc, node.op, target, tool)
  const volume = measureVolume(oc, result)
  if (node.op === 'subtract' && volume < 0.05) throw new Error('The tool removed the entire solid.')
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

function ellipticalWire(oc: OpenCascadeInstance, rx: number, ry: number, z: number) {
  const xDir = rx >= ry ? new oc.gp_Dir(1, 0, 0) : new oc.gp_Dir(0, 1, 0)
  const axis = new oc.gp_Ax2(new oc.gp_Pnt(0, 0, z), new oc.gp_Dir(0, 0, 1), xDir)
  const edge = new oc.BRepBuilderAPI_MakeEdge(new oc.gp_Elips(axis, Math.max(rx, ry), Math.min(rx, ry)))
  if (!edge.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  const wire = new oc.BRepBuilderAPI_MakeWire(edge.Edge())
  if (!wire.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  return wire.Wire()
}

function makeEllipticalCylinder(oc: OpenCascadeInstance, params: { diameter: number; height: number }, scale: Vec3) {
  const rx = (params.diameter / 2) * scale[0]
  const ry = (params.diameter / 2) * scale[1]
  const height = params.height * scale[2]
  const face = new oc.BRepBuilderAPI_MakeFace(ellipticalWire(oc, rx, ry, -height / 2), true)
  if (!face.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  const prism = new oc.BRepPrimAPI_MakePrism(face.Shape(), new oc.gp_Vec(0, 0, height), false, true).Shape()
  if (prism.IsNull()) throw new Error('OpenCascade could not scale this solid.')
  return prism
}

function makeEllipticalCone(oc: OpenCascadeInstance, params: { diameter: number; height: number }, scale: Vec3) {
  const rx = (params.diameter / 2) * scale[0]
  const ry = (params.diameter / 2) * scale[1]
  const height = params.height * scale[2]
  const loft = new oc.BRepOffsetAPI_ThruSections(true, true)
  loft.AddWire(ellipticalWire(oc, rx, ry, -height / 2))
  loft.AddVertex(new oc.BRepBuilderAPI_MakeVertex(new oc.gp_Pnt(0, 0, height / 2)).Vertex())
  loft.Build()
  if (!loft.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  const shape = loft.Shape()
  if (shape.IsNull()) throw new Error('OpenCascade could not scale this solid.')
  return shape
}

function makeEllipticalSphere(oc: OpenCascadeInstance, params: { diameter: number }, scale: Vec3) {
  const radius = params.diameter / 2
  const radii: Vec3 = [radius * scale[0], radius * scale[1], radius * scale[2]]
  const alike = (left: number, right: number) => Math.abs(left - right) < 1e-6
  const polar = alike(radii[1], radii[2]) ? 0 : alike(radii[0], radii[2]) ? 1 : alike(radii[0], radii[1]) ? 2 : -1
  if (polar < 0) return makeEllipsoid(oc, radius, scale)
  const basis: Vec3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  const axis = polar === 0 ? 0 : polar === 1 ? 1 : 2
  const next = axis === 0 ? 1 : axis === 1 ? 2 : 0
  const polarDir = basis[axis] ?? basis[0]
  const frameX = basis[next] ?? basis[1]
  const polarRadius = radii[axis] ?? radius
  const equatorial = radii[next] ?? radius
  const majorAlongPolar = polarRadius >= equatorial
  const normal = majorAlongPolar ? cross(polarDir, frameX) : cross(frameX, polarDir)
  const majorDir = majorAlongPolar ? polarDir : frameX
  const first = majorAlongPolar ? 0 : -Math.PI / 2
  const arc = new oc.BRepBuilderAPI_MakeEdge(
    new oc.gp_Elips(new oc.gp_Ax2(new oc.gp_Pnt(0, 0, 0), new oc.gp_Dir(...normal), new oc.gp_Dir(...majorDir)), Math.max(polarRadius, equatorial), Math.min(polarRadius, equatorial)),
    first,
    first + Math.PI,
  )
  if (!arc.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  const closing = new oc.BRepBuilderAPI_MakeEdge(
    pole(oc, polarDir, majorAlongPolar ? -polarRadius : polarRadius),
    pole(oc, polarDir, majorAlongPolar ? polarRadius : -polarRadius),
  )
  if (!closing.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  const wire = new oc.BRepBuilderAPI_MakeWire(arc.Edge(), closing.Edge())
  if (!wire.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  const face = new oc.BRepBuilderAPI_MakeFace(wire.Wire(), true)
  if (!face.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  const revol = new oc.BRepPrimAPI_MakeRevol(face.Shape(), new oc.gp_Ax1(new oc.gp_Pnt(0, 0, 0), new oc.gp_Dir(...polarDir)), false)
  if (!revol.IsDone()) throw new Error('OpenCascade could not scale this solid.')
  const shape = revol.Shape()
  if (shape.IsNull()) throw new Error('OpenCascade could not scale this solid.')
  return measureVolume(oc, shape) < 0 ? shape.Oriented(oc.TopAbs_Orientation.TopAbs_REVERSED) : shape
}

function pole(oc: OpenCascadeInstance, direction: Vec3, distance: number) {
  return new oc.gp_Pnt(direction[0] * distance, direction[1] * distance, direction[2] * distance)
}

function makeEllipsoid(oc: OpenCascadeInstance, radius: number, scale: Vec3) {
  const sewing = new oc.BRepBuilderAPI_Sewing(1e-6, true, true, true, false)
  const explorer = new oc.TopExp_Explorer(new oc.BRepPrimAPI_MakeSphere(radius).Shape(), oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE)
  while (explorer.More()) {
    const approx = new oc.GeomConvert_ApproxSurface(
      oc.BRep_Tool.Surface(oc.TopoDS.Face(explorer.Current())),
      1e-5,
      oc.GeomAbs_Shape.GeomAbs_C1,
      oc.GeomAbs_Shape.GeomAbs_C1,
      8,
      8,
      32,
      0,
    )
    if (!approx.IsDone()) return applyScale(oc, new oc.BRepPrimAPI_MakeSphere(radius).Shape(), scale)
    const spline = approx.Surface()
    for (let row = 1; row <= spline.NbUPoles(); row += 1) {
      for (let column = 1; column <= spline.NbVPoles(); column += 1) {
        const pole = spline.Pole(row, column)
        spline.SetPole(row, column, new oc.gp_Pnt(pole.X() * scale[0], pole.Y() * scale[1], pole.Z() * scale[2]))
      }
    }
    const face = new oc.BRepBuilderAPI_MakeFace(spline, 1e-7)
    if (!face.IsDone()) return applyScale(oc, new oc.BRepPrimAPI_MakeSphere(radius).Shape(), scale)
    sewing.Add(face.Shape())
    explorer.Next()
  }
  sewing.Perform()
  const sewn = sewing.SewedShape()
  if (sewn.IsNull()) return applyScale(oc, new oc.BRepPrimAPI_MakeSphere(radius).Shape(), scale)
  const shell = new oc.TopoDS_Shell()
  const builder = new oc.BRep_Builder()
  builder.MakeShell(shell)
  builder.Add(shell, sewn)
  const solid = new oc.TopoDS_Solid()
  builder.MakeSolid(solid)
  builder.Add(solid, shell)
  if (Math.abs(measureVolume(oc, solid)) < 0.05) return applyScale(oc, new oc.BRepPrimAPI_MakeSphere(radius).Shape(), scale)
  return measureVolume(oc, solid) < 0 ? solid.Oriented(oc.TopAbs_Orientation.TopAbs_REVERSED) : solid
}

function cross(left: Vec3, right: Vec3): Vec3 {
  return [left[1] * right[2] - left[2] * right[1], left[2] * right[0] - left[0] * right[2], left[0] * right[1] - left[1] * right[0]]
}

function applyScale(oc: OpenCascadeInstance, shape: TopoDS_Shape, scale: Vec3) {
  if (scale.every((value) => Math.abs(value - 1) < 1e-9)) return shape
  const transform = new oc.gp_GTrsf()
  transform.SetValue(1, 1, scale[0])
  transform.SetValue(2, 2, scale[1])
  transform.SetValue(3, 3, scale[2])
  transform.SetForm()
  const scaled = new oc.BRepBuilderAPI_GTransform(shape, transform, true).Shape()
  if (scaled.IsNull()) throw new Error('OpenCascade could not scale this solid.')
  return scaled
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

import { createInstance } from 'libcascade/single/init'
import { describe, expect, it } from 'vitest'
import { captureDocument, parseDocument } from '../projects/document'
import { plateId, setBooleanPreparer, useEditorStore } from '../state/editorStore'
import { buildSolidMesh, exportStep, exportStl } from './occtSolids'
import type { PlacedNode, ShapeNode } from './shapeTree'
import { expectedVolume, type SolidParams } from './solids'

const cases: SolidParams[] = [
  { kind: 'box', x: 120, y: 80, z: 10 },
  { kind: 'cylinder', diameter: 8, height: 20 },
  { kind: 'sphere', diameter: 20 },
  { kind: 'cone', diameter: 16, height: 20 },
]

describe('OpenCascade solids', () => {
  it(
    'matches analytic volumes and returns a mesh',
    async () => {
      const oc = await createInstance()
      for (const params of cases) {
        const mesh = buildSolidMesh(oc, { kind: 'primitive', params })
        expect(Math.abs(mesh.volume - expectedVolume(params))).toBeLessThan(0.01)
        expect(mesh.positions.length).toBeGreaterThan(0)
        expect(mesh.indices.length).toBeGreaterThan(0)
      }
    },
    120_000,
  )

  it(
    'cuts four mounting holes through the plate',
    async () => {
      const oc = await createInstance()
      const holes: Array<[number, number]> = [
        [-48, -28],
        [48, -28],
        [-48, 28],
        [48, 28],
      ]
      let node: ShapeNode = { kind: 'primitive', params: { kind: 'box', x: 120, y: 80, z: 10 } }
      let placement: [number, number, number] = [0, 0, 5]
      for (const [x, y] of holes) {
        const tool: PlacedNode = {
          node: { kind: 'primitive', params: { kind: 'cylinder', diameter: 8, height: 30 } },
          position: [x, y, 5],
          rotation: [0, 0, 0],
        }
        node = {
          kind: 'boolean',
          op: 'subtract',
          target: { node, position: placement, rotation: [0, 0, 0] },
          tool,
        }
        placement = [0, 0, 0]
      }
      const started = performance.now()
      const mesh = buildSolidMesh(oc, node)
      const geometryMs = performance.now() - started
      console.log(`geometryMs=${geometryMs.toFixed(1)} volumeMm3=${mesh.volume.toFixed(2)}`)
      const holeVolume = Math.PI * 16 * 10
      expect(Math.abs(mesh.volume - (96000 - 4 * holeVolume))).toBeLessThan(1)
      expect(mesh.indices.length).toBeGreaterThan(36)
      const step = new TextDecoder().decode(exportStep(oc, node))
      expect(step).toContain('ISO-10303-21')
      expect(step.length).toBeGreaterThan(500)
    },
    120_000,
  )

  it(
    'unions and intersects boxes at known volumes',
    async () => {
      const oc = await createInstance()
      const cube: ShapeNode = { kind: 'primitive', params: { kind: 'box', x: 10, y: 10, z: 10 } }
      const union = buildSolidMesh(oc, {
        kind: 'boolean',
        op: 'union',
        target: { node: cube, position: [0, 0, 5], rotation: [0, 0, 0] },
        tool: { node: cube, position: [30, 0, 5], rotation: [0, 0, 0] },
      })
      expect(Math.abs(union.volume - 2000)).toBeLessThan(0.01)

      const slab: ShapeNode = { kind: 'primitive', params: { kind: 'box', x: 20, y: 10, z: 10 } }
      const overlap = buildSolidMesh(oc, {
        kind: 'boolean',
        op: 'intersect',
        target: { node: slab, position: [0, 0, 5], rotation: [0, 0, 0] },
        tool: { node: slab, position: [10, 0, 5], rotation: [0, 0, 0] },
      })
      expect(Math.abs(overlap.volume - 1000)).toBeLessThan(0.01)
    },
    120_000,
  )

  it(
    'writes an STL whose bounds match the plate',
    async () => {
      const oc = await createInstance()
      const bytes = exportStl(oc, { kind: 'primitive', params: { kind: 'box', x: 120, y: 80, z: 10 } })
      const text = new TextDecoder().decode(bytes)
      const vertices = [...text.matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) =>
        match.slice(1).map(Number),
      )
      const span = (axis: number) => {
        const values = vertices.map((vertex) => vertex[axis])
        return Math.max(...values) - Math.min(...values)
      }
      expect(vertices.length).toBeGreaterThan(0)
      expect(span(0)).toBeCloseTo(120, 1)
      expect(span(1)).toBeCloseTo(80, 1)
      expect(span(2)).toBeCloseTo(10, 1)

      const placed = exportStl(oc, { kind: 'primitive', params: { kind: 'box', x: 120, y: 80, z: 10 } }, [0, 0, 5], [0, 0, 0])
      const placedVertices = [...new TextDecoder().decode(placed).matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) =>
        match.slice(1).map(Number),
      )
      const heights = placedVertices.map((vertex) => vertex[2])
      expect(Math.min(...heights)).toBeCloseTo(0, 1)
      expect(Math.max(...heights)).toBeCloseTo(10, 1)
    },
    120_000,
  )

  it(
    'writes a STEP file for the plate',
    async () => {
      const oc = await createInstance()
      const bytes = exportStep(oc, { kind: 'primitive', params: { kind: 'box', x: 120, y: 80, z: 10 } }, [0, 0, 5], [0, 0, 0])
      const text = new TextDecoder().decode(bytes)
      expect(text).toContain('ISO-10303-21')
      expect(text.length).toBeGreaterThan(100)
      const triples = [...text.matchAll(/\(\s*([+-]?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)\s*,\s*([+-]?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)\s*,\s*([+-]?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)\s*\)/g)].map((match) =>
        match.slice(1).map(Number),
      )
      const heights = triples.map((point) => point[2]).filter((value) => Number.isFinite(value))
      expect(heights.length).toBeGreaterThan(0)
      expect(Math.min(...heights)).toBeCloseTo(0, 0)
      expect(Math.max(...heights)).toBeCloseTo(10, 0)
    },
    120_000,
  )

  it(
    'scales a cylinder into an elliptical solid',
    async () => {
      const oc = await createInstance()
      const mesh = buildSolidMesh(oc, {
        kind: 'primitive',
        params: { kind: 'cylinder', diameter: 8, height: 20 },
        scale: [2, 1, 1],
      })
      expect(Math.abs(mesh.volume - Math.PI * 640)).toBeLessThan(0.05)
      const span = (axis: number) => {
        let min = Infinity
        let max = -Infinity
        for (let index = axis; index < mesh.positions.length; index += 3) {
          const value = mesh.positions[index] ?? 0
          if (value < min) min = value
          if (value > max) max = value
        }
        return max - min
      }
      expect(Math.abs(span(0) - 16)).toBeLessThan(0.5)
      expect(Math.abs(span(1) - 8)).toBeLessThan(0.5)
      expect(Math.abs(span(2) - 20)).toBeLessThan(0.5)
    },
    120_000,
  )

  it(
    'cuts an elliptical cylinder through the plate and writes STEP',
    async () => {
      const oc = await createInstance()
      const mesh = buildSolidMesh(oc, {
        kind: 'boolean',
        op: 'subtract',
        target: {
          node: { kind: 'primitive', params: { kind: 'box', x: 120, y: 80, z: 10 } },
          position: [0, 0, 5],
          rotation: [0, 0, 0],
        },
        tool: {
          node: {
            kind: 'primitive',
            params: { kind: 'cylinder', diameter: 8, height: 30 },
            scale: [2, 1, 1],
          },
          position: [0, 0, 5],
          rotation: [0, 0, 0],
        },
      })
      const removed = Math.PI * 8 * 4 * 10
      expect(Math.abs(mesh.volume - (96000 - removed))).toBeLessThan(0.05)
      const bytes = exportStep(
        oc,
        {
          kind: 'primitive',
          params: { kind: 'cylinder', diameter: 8, height: 20 },
          scale: [2, 1, 1],
        },
        [0, 0, 10],
        [0, 0, 0],
      )
      const text = new TextDecoder().decode(bytes)
      expect(text).toContain('ISO-10303-21')
      expect(text.length).toBeGreaterThan(100)
    },
    120_000,
  )

  it(
    'scales a cone and a sphere into elliptical solids',
    async () => {
      const oc = await createInstance()
      const cone = buildSolidMesh(oc, {
        kind: 'primitive',
        params: { kind: 'cone', diameter: 16, height: 20 },
        scale: [2, 1, 1],
      })
      const spheres = (
        [
          [2, 1, 1],
          [1, 2, 1],
          [1, 1, 2],
          [2, 2, 1],
        ] as const
      ).map((scale) => ({
        scale,
        mesh: buildSolidMesh(oc, {
          kind: 'primitive',
          params: { kind: 'sphere', diameter: 20 },
          scale: [...scale],
        }),
      }))
      const span = (positions: Float32Array, axis: number) => {
        let min = Infinity
        let max = -Infinity
        for (let index = axis; index < positions.length; index += 3) {
          const value = positions[index] ?? 0
          if (value < min) min = value
          if (value > max) max = value
        }
        return max - min
      }
      let centroidZ = 0
      for (let index = 2; index < cone.positions.length; index += 3) centroidZ += cone.positions[index] ?? 0
      expect(centroidZ / (cone.positions.length / 3)).toBeLessThan(-1)
      expect(Math.abs(cone.volume - (Math.PI * 2560) / 3)).toBeLessThan(0.05)
      expect(Math.abs(span(cone.positions, 0) - 32)).toBeLessThan(0.6)
      expect(Math.abs(span(cone.positions, 1) - 16)).toBeLessThan(0.6)
      expect(Math.abs(span(cone.positions, 2) - 20)).toBeLessThan(0.6)
      let coneRadialError = 0
      for (let index = 0; index < cone.positions.length; index += 3) {
        const x = cone.positions[index] ?? 0
        const y = cone.positions[index + 1] ?? 0
        const z = cone.positions[index + 2] ?? 0
        const remaining = Math.max(0, 1 - (z + 10) / 20)
        coneRadialError = Math.max(coneRadialError, Math.hypot(x / 16, y / 8) - remaining)
      }
      expect(coneRadialError).toBeLessThan(0.05)
      for (const { scale, mesh } of spheres) {
        const radii = scale.map((value) => 10 * value)
        expect(Math.abs(mesh.volume - ((4 / 3) * Math.PI * (radii[0] ?? 0) * (radii[1] ?? 0) * (radii[2] ?? 0)))).toBeLessThan(0.05)
        expect(Math.abs(span(mesh.positions, 0) - 20 * scale[0])).toBeLessThan(0.6)
        expect(Math.abs(span(mesh.positions, 1) - 20 * scale[1])).toBeLessThan(0.6)
        expect(Math.abs(span(mesh.positions, 2) - 20 * scale[2])).toBeLessThan(0.6)
        let surfaceError = 0
        for (let index = 0; index < mesh.positions.length; index += 3) {
          const x = (mesh.positions[index] ?? 0) / (10 * scale[0])
          const y = (mesh.positions[index + 1] ?? 0) / (10 * scale[1])
          const z = (mesh.positions[index + 2] ?? 0) / (10 * scale[2])
          surfaceError = Math.max(surfaceError, Math.abs(Math.hypot(x, y, z) - 1))
        }
        expect(surfaceError).toBeLessThan(0.02)
      }
      const spheroid = (4 / 3) * Math.PI * 20 * 10 * 10
      const cut = buildSolidMesh(oc, {
        kind: 'boolean',
        op: 'subtract',
        target: { node: { kind: 'primitive', params: { kind: 'box', x: 100, y: 100, z: 100 } }, position: [0, 0, 0], rotation: [0, 0, 0] },
        tool: {
          node: { kind: 'primitive', params: { kind: 'sphere', diameter: 20 }, scale: [2, 1, 1] },
          position: [0, 0, 0],
          rotation: [0, 0, 0],
        },
      })
      expect(Math.abs(cut.volume - (1_000_000 - spheroid))).toBeLessThan(0.05)
      const coneVolume = (Math.PI * 2560) / 3
      const coneCut = buildSolidMesh(oc, {
        kind: 'boolean',
        op: 'subtract',
        target: { node: { kind: 'primitive', params: { kind: 'box', x: 100, y: 100, z: 100 } }, position: [0, 0, 0], rotation: [0, 0, 0] },
        tool: {
          node: { kind: 'primitive', params: { kind: 'cone', diameter: 16, height: 20 }, scale: [2, 1, 1] },
          position: [0, 0, 0],
          rotation: [0, 0, 0],
        },
      })
      expect(Math.abs(coneCut.volume - (1_000_000 - coneVolume))).toBeLessThan(0.05)
      const step = new TextDecoder().decode(exportStep(oc, { kind: 'primitive', params: { kind: 'sphere', diameter: 20 }, scale: [2, 1, 1] }))
      expect(step).toContain('ISO-10303-21')
      const triaxial = buildSolidMesh(oc, {
        kind: 'primitive',
        params: { kind: 'sphere', diameter: 20 },
        scale: [2, 1, 0.5],
      })
      expect(Math.abs(triaxial.volume - (4 / 3) * Math.PI * 20 * 10 * 5)).toBeLessThan(0.05)
      const triaxialCut = buildSolidMesh(oc, {
        kind: 'boolean',
        op: 'subtract',
        target: { node: { kind: 'primitive', params: { kind: 'box', x: 100, y: 100, z: 100 } }, position: [0, 0, 0], rotation: [0, 0, 0] },
        tool: {
          node: { kind: 'primitive', params: { kind: 'sphere', diameter: 20 }, scale: [2, 1, 0.5] },
          position: [0, 0, 0],
          rotation: [0, 0, 0],
        },
      })
      expect(Math.abs(triaxialCut.volume - (1_000_000 - (4 / 3) * Math.PI * 20 * 10 * 5))).toBeLessThan(0.05)
      const rotated = exportStl(
        oc,
        { kind: 'primitive', params: { kind: 'sphere', diameter: 20 }, scale: [2, 1, 0.5] },
        [0, 0, 0],
        [0, 0, Math.PI / 2],
      )
      const vertices = [...new TextDecoder().decode(rotated).matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) => match.slice(1).map(Number))
      const stlSpan = (axis: number) => {
        const values = vertices.map((vertex) => vertex[axis] ?? 0)
        return Math.max(...values) - Math.min(...values)
      }
      expect(vertices.length).toBeGreaterThan(0)
      expect(Math.abs(stlSpan(0) - 20)).toBeLessThan(0.6)
      expect(Math.abs(stlSpan(1) - 40)).toBeLessThan(0.6)
      expect(Math.abs(stlSpan(2) - 10)).toBeLessThan(0.6)
      let inward = 0
      for (let index = 0; index < triaxial.indices.length; index += 3) {
        const a = triaxial.indices[index] ?? 0
        const b = triaxial.indices[index + 1] ?? 0
        const c = triaxial.indices[index + 2] ?? 0
        const ax = triaxial.positions[a * 3] ?? 0
        const ay = triaxial.positions[a * 3 + 1] ?? 0
        const az = triaxial.positions[a * 3 + 2] ?? 0
        const bx = triaxial.positions[b * 3] ?? 0
        const by = triaxial.positions[b * 3 + 1] ?? 0
        const bz = triaxial.positions[b * 3 + 2] ?? 0
        const cx = triaxial.positions[c * 3] ?? 0
        const cy = triaxial.positions[c * 3 + 1] ?? 0
        const cz = triaxial.positions[c * 3 + 2] ?? 0
        const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay)
        const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
        const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if (nx * ax + ny * ay + nz * az < 0) inward += 1
      }
      expect(inward).toBe(0)
      const triaxialStep = new TextDecoder().decode(exportStep(oc, { kind: 'primitive', params: { kind: 'sphere', diameter: 20 }, scale: [2, 1, 0.5] }))
      expect(triaxialStep).toContain('ISO-10303-21')
      expect(Math.abs(span(triaxial.positions, 0) - 40)).toBeLessThan(0.6)
      expect(Math.abs(span(triaxial.positions, 1) - 20)).toBeLessThan(0.6)
      expect(Math.abs(span(triaxial.positions, 2) - 10)).toBeLessThan(0.6)
      let triaxialSurfaceError = 0
      for (let index = 0; index < triaxial.positions.length; index += 3) {
        const x = (triaxial.positions[index] ?? 0) / 20
        const y = (triaxial.positions[index + 1] ?? 0) / 10
        const z = (triaxial.positions[index + 2] ?? 0) / 5
        triaxialSurfaceError = Math.max(triaxialSurfaceError, Math.abs(Math.hypot(x, y, z) - 1))
      }
      expect(triaxialSurfaceError).toBeLessThan(0.02)
    },
    120_000,
  )

  it(
    'centers a union that does not sit on the origin and exports the original bounds',
    async () => {
      const oc = await createInstance()
      useEditorStore.setState(useEditorStore.getInitialState(), true)
      setBooleanPreparer(async (node) => buildSolidMesh(oc, node))
      useEditorStore.getState().addSolid('box')
      const box = useEditorStore.getState().objects.find((object) => object.id !== plateId)
      useEditorStore.getState().select(plateId)
      useEditorStore.getState().armBoolean('union')
      await useEditorStore.getState().select(box?.id ?? '')
      const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
      expect(plate?.volume).toBeTruthy()
      expect(Math.abs((plate?.volume ?? 0) - 104_000)).toBeLessThan(1)
      expect(Math.abs((plate?.position[0] ?? 0) - 34)).toBeLessThan(0.6)
      expect(Math.abs(plate?.position[1] ?? 1)).toBeLessThan(0.6)
      expect(Math.abs((plate?.position[2] ?? 0) - 10)).toBeLessThan(0.6)
      const bytes = exportStl(oc, plate?.node ?? { kind: 'primitive', params: { kind: 'box', x: 1, y: 1, z: 1 } }, plate?.position ?? [0, 0, 0], plate?.rotation ?? [0, 0, 0])
      const vertices = [...new TextDecoder().decode(bytes).matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) => match.slice(1).map(Number))
      const stlSpan = (axis: number) => {
        const values = vertices.map((vertex) => vertex[axis] ?? 0)
        return Math.max(...values) - Math.min(...values)
      }
      const zs = vertices.map((vertex) => vertex[2] ?? 0)
      expect(Math.abs(stlSpan(0) - 188)).toBeLessThan(1)
      expect(Math.abs(stlSpan(1) - 80)).toBeLessThan(1)
      expect(Math.abs(stlSpan(2) - 20)).toBeLessThan(1)
      expect(Math.abs(Math.min(...zs))).toBeLessThan(1)
      const turned = exportStl(oc, plate?.node ?? { kind: 'primitive', params: { kind: 'box', x: 1, y: 1, z: 1 } }, plate?.position ?? [0, 0, 0], [0, 0, Math.PI / 2])
      const turnedVertices = [...new TextDecoder().decode(turned).matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) => match.slice(1).map(Number))
      const turnedSpan = (axis: number) => {
        const values = turnedVertices.map((vertex) => vertex[axis] ?? 0)
        return Math.max(...values) - Math.min(...values)
      }
      expect(Math.abs(turnedSpan(0) - 80)).toBeLessThan(1)
      expect(Math.abs(turnedSpan(1) - 188)).toBeLessThan(1)
      const turnedX = turnedVertices.map((vertex) => vertex[0] ?? 0)
      expect(Math.abs((Math.min(...turnedX) + Math.max(...turnedX)) / 2 - (plate?.position[0] ?? 0))).toBeLessThan(1)
      const saved = parseDocument(JSON.parse(JSON.stringify(captureDocument(useEditorStore.getState().objects))))
      useEditorStore.getState().loadScene(saved.objects)
      const reopened = useEditorStore.getState().objects.find((object) => object.name === 'Plate')
      expect(Math.abs((reopened?.position[0] ?? 0) - (plate?.position[0] ?? 0))).toBeLessThan(0.01)
      expect(Math.abs((reopened?.position[2] ?? 0) - (plate?.position[2] ?? 0))).toBeLessThan(0.01)
      const restored = exportStl(oc, reopened?.node ?? plate!.node, reopened?.position ?? [0, 0, 0], reopened?.rotation ?? [0, 0, 0])
      const restoredVertices = [...new TextDecoder().decode(restored).matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) => match.slice(1).map(Number))
      const restoredSpan = (axis: number) => {
        const values = restoredVertices.map((vertex) => vertex[axis] ?? 0)
        return Math.max(...values) - Math.min(...values)
      }
      const restoredZ = restoredVertices.map((vertex) => vertex[2] ?? 0)
      expect(Math.abs(restoredSpan(0) - 188)).toBeLessThan(1)
      expect(Math.abs(Math.min(...restoredZ))).toBeLessThan(1)
    },
    120_000,
  )

  it(
    'keeps an end cut in place after the center moves',
    async () => {
      const oc = await createInstance()
      useEditorStore.setState(useEditorStore.getInitialState(), true)
      setBooleanPreparer(async (node) => buildSolidMesh(oc, node))
      useEditorStore.getState().addSolid('box')
      const box = useEditorStore.getState().objects.find((object) => object.id !== plateId)
      const boxId = box?.id ?? ''
      useEditorStore.getState().setParams(boxId, { kind: 'box', x: 80, y: 100, z: 20 })
      const sized = useEditorStore.getState().objects.find((object) => object.id === boxId)
      useEditorStore.getState().setTransform(boxId, { position: [40, 0, 5], rotation: [0, 0, 0], scale: [1, 1, 1] })
      useEditorStore.getState().select(plateId)
      useEditorStore.getState().armBoolean('subtract')
      await useEditorStore.getState().select(boxId)
      const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
      expect(sized?.params).toEqual({ kind: 'box', x: 80, y: 100, z: 20 })
      expect(plate?.volume).toBeTruthy()
      expect(Math.abs((plate?.volume ?? 0) - 48_000)).toBeLessThan(1)
      expect(Math.abs((plate?.position[0] ?? 0) + 30)).toBeLessThan(0.6)
      expect(Math.abs(plate?.position[1] ?? 1)).toBeLessThan(0.6)
      expect(Math.abs((plate?.position[2] ?? 0) - 5)).toBeLessThan(0.6)
      const bytes = exportStl(oc, plate!.node, plate?.position ?? [0, 0, 0], plate?.rotation ?? [0, 0, 0])
      const vertices = [...new TextDecoder().decode(bytes).matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) => match.slice(1).map(Number))
      const axis = (index: number) => vertices.map((vertex) => vertex[index] ?? 0)
      const xs = axis(0)
      const zs = axis(2)
      expect(Math.abs(Math.min(...xs) + 60)).toBeLessThan(1)
      expect(Math.abs(Math.max(...xs))).toBeLessThan(1)
      expect(Math.abs(Math.min(...zs))).toBeLessThan(1)
      expect(Math.abs(Math.max(...zs) - 10)).toBeLessThan(1)
      useEditorStore.setState(useEditorStore.getInitialState(), true)
    },
    120_000,
  )

  it(
    'bores along the length when a cylinder is turned on two axes',
    async () => {
      const oc = await createInstance()
      useEditorStore.setState(useEditorStore.getInitialState(), true)
      setBooleanPreparer(async (node) => buildSolidMesh(oc, node))
      useEditorStore.getState().addSolid('cylinder')
      const cylinder = useEditorStore.getState().objects.find((object) => object.id !== plateId)
      const cylinderId = cylinder?.id ?? ''
      useEditorStore.getState().setParams(cylinderId, { kind: 'cylinder', diameter: 10, height: 200 })
      useEditorStore.getState().setTransform(cylinderId, {
        position: [0, 0, 5],
        rotation: [Math.PI / 2, Math.PI / 2, 0],
        scale: [1, 1, 1],
      })
      useEditorStore.getState().select(plateId)
      useEditorStore.getState().armBoolean('subtract')
      await useEditorStore.getState().select(cylinderId)
      const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
      expect(Math.abs((plate?.volume ?? 0) - (96_000 - Math.PI * 25 * 120))).toBeLessThan(1)
      const bytes = exportStl(oc, plate!.node, plate?.position ?? [0, 0, 0], plate?.rotation ?? [0, 0, 0])
      const vertices = [...new TextDecoder().decode(bytes).matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) => match.slice(1).map(Number))
      const span = (axis: number) => {
        const values = vertices.map((vertex) => vertex[axis] ?? 0)
        return Math.max(...values) - Math.min(...values)
      }
      const heights = vertices.map((vertex) => vertex[2] ?? 0)
      expect(Math.abs(span(0) - 120)).toBeLessThan(1)
      expect(Math.abs(span(1) - 80)).toBeLessThan(1)
      expect(Math.abs(Math.min(...heights))).toBeLessThan(1)
      expect(Math.abs(Math.max(...heights) - 10)).toBeLessThan(1)
      useEditorStore.setState(useEditorStore.getInitialState(), true)
    },
    120_000,
  )

  it(
    'reports a subtract that removes the whole part',
    async () => {
      const oc = await createInstance()
      useEditorStore.setState(useEditorStore.getInitialState(), true)
      setBooleanPreparer(async (node) => buildSolidMesh(oc, node))
      useEditorStore.getState().addSolid('box')
      const box = useEditorStore.getState().objects.find((object) => object.id !== plateId)
      const boxId = box?.id ?? ''
      useEditorStore.getState().setParams(boxId, { kind: 'box', x: 200, y: 200, z: 40 })
      useEditorStore.getState().setTransform(boxId, { position: [0, 0, 5], rotation: [0, 0, 0], scale: [1, 1, 1] })
      useEditorStore.getState().select(plateId)
      useEditorStore.getState().armBoolean('subtract')
      await useEditorStore.getState().select(boxId)
      const plate = useEditorStore.getState().objects.find((object) => object.id === plateId)
      expect(plate?.status).toBe('error')
      expect(plate?.error).toBe('The tool removed the entire solid.')
      expect(plate?.node.kind).toBe('primitive')
      expect(useEditorStore.getState().objects.some((object) => object.id === boxId)).toBe(true)
      useEditorStore.setState(useEditorStore.getInitialState(), true)
    },
    120_000,
  )
})

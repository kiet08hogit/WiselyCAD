import { createInstance } from 'libcascade/single/init'
import { describe, expect, it } from 'vitest'
import { buildSolidMesh } from './occtSolids'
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
      const mesh = buildSolidMesh(oc, node)
      const holeVolume = Math.PI * 16 * 10
      expect(Math.abs(mesh.volume - (96000 - 4 * holeVolume))).toBeLessThan(1)
      expect(mesh.indices.length).toBeGreaterThan(36)
    },
    120_000,
  )
})

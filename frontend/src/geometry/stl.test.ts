import { Euler, Matrix4, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { parseStl, placeMesh, writeAsciiStl } from './stl'

const ascii = `solid corner
  facet normal 0 0 1
    outer loop
      vertex 0 0 0
      vertex 10 0 0
      vertex 0 8 0
    endloop
  endfacet
endsolid corner
`

describe('stl reference import', () => {
  it('keeps the vertex coordinates from an ASCII file', () => {
    const mesh = parseStl(new TextEncoder().encode(ascii).buffer)
    expect(Array.from(mesh.positions)).toEqual([0, 0, 0, 10, 0, 0, 0, 8, 0])
    const written = writeAsciiStl('corner', mesh)
    const copy = new ArrayBuffer(written.byteLength)
    new Uint8Array(copy).set(written)
    const again = parseStl(copy)
    expect(Array.from(again.positions)).toEqual([0, 0, 0, 10, 0, 0, 0, 8, 0])
  })

  it('writes a moved reference at its placed coordinates', () => {
    const mesh = parseStl(new TextEncoder().encode(ascii).buffer)
    const placed = placeMesh(mesh, [10, 0, 5], [0, 0, Math.PI / 2], [1, 1, 1])
    expect(placed.positions[0]).toBeCloseTo(10)
    expect(placed.positions[1]).toBeCloseTo(0)
    expect(placed.positions[2]).toBeCloseTo(5)
    expect(placed.positions[3]).toBeCloseTo(10)
    expect(placed.positions[4]).toBeCloseTo(10)
    expect(placed.positions[5]).toBeCloseTo(5)
  })

  it('turns a reference the same way the viewport does', () => {
    const mesh = parseStl(new TextEncoder().encode(ascii).buffer)
    const rotation: [number, number, number] = [Math.PI / 2, Math.PI / 3, Math.PI / 5]
    const placed = placeMesh(mesh, [4, -2, 6], rotation, [2, 1, 0.5])
    const matrix = new Matrix4().makeRotationFromEuler(new Euler(rotation[0], rotation[1], rotation[2], 'XYZ'))
    for (let index = 0; index < mesh.positions.length; index += 3) {
      const vector = new Vector3((mesh.positions[index] ?? 0) * 2, mesh.positions[index + 1] ?? 0, (mesh.positions[index + 2] ?? 0) * 0.5).applyMatrix4(matrix)
      expect(placed.positions[index]).toBeCloseTo(vector.x + 4)
      expect(placed.positions[index + 1]).toBeCloseTo(vector.y - 2)
      expect(placed.positions[index + 2]).toBeCloseTo(vector.z + 6)
    }
  })

  it('reads a binary STL triangle', () => {
    const buffer = new ArrayBuffer(84 + 50)
    const view = new DataView(buffer)
    view.setUint32(80, 1, true)
    const coordinates = [1, 2, 3, 4, 5, 6, 7, 8, 9]
    coordinates.forEach((value, index) => view.setFloat32(96 + index * 4, value, true))
    const mesh = parseStl(buffer)
    expect(Array.from(mesh.positions)).toEqual(coordinates)
    expect(Array.from(mesh.indices)).toEqual([0, 1, 2])
  })

  it('reads a binary STL whose header says solid and whose trailer says endsolid', () => {
    const buffer = new ArrayBuffer(84 + 50 + 16)
    const view = new DataView(buffer)
    new TextEncoder().encodeInto('solid part', new Uint8Array(buffer, 0, 80))
    view.setUint32(80, 1, true)
    const coordinates = [1, 2, 3, 4, 5, 6, 7, 8, 9]
    coordinates.forEach((value, index) => view.setFloat32(96 + index * 4, value, true))
    new TextEncoder().encodeInto('endsolid part', new Uint8Array(buffer, 84 + 50))
    const mesh = parseStl(buffer)
    expect(Array.from(mesh.positions)).toEqual(coordinates)
  })

  it('reads a binary STL that has trailing bytes', () => {
    const buffer = new ArrayBuffer(84 + 50 + 4)
    const view = new DataView(buffer)
    new TextEncoder().encodeInto('solid part', new Uint8Array(buffer, 0, 80))
    view.setUint32(80, 1, true)
    const coordinates = [1, 2, 3, 4, 5, 6, 7, 8, 9]
    coordinates.forEach((value, index) => view.setFloat32(96 + index * 4, value, true))
    const mesh = parseStl(buffer)
    expect(Array.from(mesh.positions)).toEqual(coordinates)
  })

  it('rejects a file with no triangles', () => {
    const empty = `solid empty\n${' '.repeat(90)}\nendsolid empty\n`
    expect(() => parseStl(new TextEncoder().encode(empty).buffer)).toThrow(/no triangles/)
  })
})

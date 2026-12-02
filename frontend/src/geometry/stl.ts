import type { MeshBuffers, Vec3 } from '../state/editorStore'

export function parseStl(bytes: ArrayBuffer): MeshBuffers {
  if (bytes.byteLength < 84) throw new Error('The STL file is too small to contain a solid.')
  const view = new DataView(bytes)
  const count = view.getUint32(80, true)
  const declared = 84 + count * 50
  if (count > 0 && bytes.byteLength === declared) return parseBinary(view, count)
  if (count > 0 && bytes.byteLength > declared) {
    const text = new TextDecoder().decode(bytes)
    if (!/^\s*solid\b/i.test(text) || !/vertex\s+[-+0-9.eE]+/i.test(text)) return parseBinary(view, count)
    return parseAscii(text)
  }
  return parseAscii(new TextDecoder().decode(bytes))
}

export function placeMesh(mesh: MeshBuffers, position: Vec3, rotation: Vec3, scale: Vec3): MeshBuffers {
  const positions = new Float32Array(mesh.positions.length)
  for (let index = 0; index < mesh.positions.length; index += 3) {
    const placed = rotate(
      (mesh.positions[index] ?? 0) * scale[0],
      (mesh.positions[index + 1] ?? 0) * scale[1],
      (mesh.positions[index + 2] ?? 0) * scale[2],
      rotation,
    )
    positions[index] = placed[0] + position[0]
    positions[index + 1] = placed[1] + position[1]
    positions[index + 2] = placed[2] + position[2]
  }
  return { positions, indices: mesh.indices }
}

function rotate(x: number, y: number, z: number, rotation: Vec3): [number, number, number] {
  const [rx, ry, rz] = rotation
  const a = Math.cos(rx)
  const b = Math.sin(rx)
  const c = Math.cos(ry)
  const d = Math.sin(ry)
  const e = Math.cos(rz)
  const f = Math.sin(rz)
  return [
    c * e * x - c * f * y + d * z,
    (a * f + b * e * d) * x + (a * e - b * f * d) * y - b * c * z,
    (b * f - a * e * d) * x + (b * e + a * f * d) * y + a * c * z,
  ]
}

export function writeAsciiStl(name: string, mesh: MeshBuffers): Uint8Array {
  const lines = [`solid ${name}`]
  for (let index = 0; index < mesh.indices.length; index += 3) {
    const a = triangle(mesh, mesh.indices[index] ?? 0, mesh.indices[index + 1] ?? 0, mesh.indices[index + 2] ?? 0)
    lines.push('  facet normal 0 0 0', '    outer loop', ...a, '    endloop', '  endfacet')
  }
  lines.push(`endsolid ${name}`, '')
  return new TextEncoder().encode(lines.join('\n'))
}

function parseBinary(view: DataView, count: number): MeshBuffers {
  const positions = new Float32Array(count * 9)
  const indices = new Uint32Array(count * 3)
  for (let triangle = 0; triangle < count; triangle += 1) {
    const offset = 84 + triangle * 50 + 12
    for (let value = 0; value < 9; value += 1) positions[triangle * 9 + value] = view.getFloat32(offset + value * 4, true)
    indices[triangle * 3] = triangle * 3
    indices[triangle * 3 + 1] = triangle * 3 + 1
    indices[triangle * 3 + 2] = triangle * 3 + 2
  }
  return { positions, indices }
}

function parseAscii(text: string): MeshBuffers {
  const values = text.match(/vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g)
  if (!values || values.length < 3 || values.length % 3 !== 0) throw new Error('The STL file has no triangles.')
  const positions = new Float32Array(values.length * 3)
  const indices = new Uint32Array(values.length)
  values.forEach((line, index) => {
    const parts = line.trim().split(/\s+/).slice(1).map(Number)
    if (parts.some((value) => !Number.isFinite(value))) throw new Error('The STL file has a vertex that is not a number.')
    positions[index * 3] = parts[0] ?? 0
    positions[index * 3 + 1] = parts[1] ?? 0
    positions[index * 3 + 2] = parts[2] ?? 0
    indices[index] = index
  })
  return { positions, indices }
}

function triangle(mesh: MeshBuffers, a: number, b: number, c: number) {
  return [a, b, c].map((index) => {
    const x = mesh.positions[index * 3] ?? 0
    const y = mesh.positions[index * 3 + 1] ?? 0
    const z = mesh.positions[index * 3 + 2] ?? 0
    return `      vertex ${x} ${y} ${z}`
  })
}

import type { MeshBuffers, Vec3 } from '../state/editorStore'
import type { ShapeNode } from './shapeTree'

type Response =
  | { id: number; ok: true; kind: 'mesh'; positions: Float32Array; indices: Uint32Array; volume: number }
  | { id: number; ok: true; kind: 'stl'; bytes: Uint8Array }
  | { id: number; ok: true; kind: 'step'; bytes: Uint8Array }
  | { id: number; ok: false; error: string }

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, (response: Response) => void>()

function failPending(message: string) {
  for (const [id, resolve] of pending) resolve({ id, ok: false, error: message })
  pending.clear()
}

function geometryWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<Response>) => {
    const response = event.data
    const resolve = pending.get(response.id)
    pending.delete(response.id)
    resolve?.(response)
  }
  worker.onerror = () => {
    failPending('Geometry worker was reset.')
    worker?.terminate()
    worker = null
  }
  return worker
}

export function buildSolid(node: ShapeNode): Promise<MeshBuffers & { volume: number }> {
  return request('build', node).then((response) => {
    if (!response.ok || response.kind !== 'mesh') throw new Error(response.ok ? 'OpenCascade returned the wrong result.' : response.error)
    return { positions: response.positions, indices: response.indices, volume: response.volume }
  })
}

export function exportSolidStl(node: ShapeNode, position: Vec3, rotation: Vec3): Promise<Uint8Array> {
  return file('stl', node, position, rotation)
}

export function exportSolidStep(node: ShapeNode, position: Vec3, rotation: Vec3): Promise<Uint8Array> {
  return file('step', node, position, rotation)
}

function file(action: 'stl' | 'step', node: ShapeNode, position: Vec3, rotation: Vec3) {
  return request(action, node, position, rotation).then((response) => {
    if (!response.ok || response.kind !== action) throw new Error(response.ok ? 'OpenCascade returned the wrong result.' : response.error)
    return response.bytes
  })
}

function request(action: 'build' | 'stl' | 'step', node: ShapeNode, position?: Vec3, rotation?: Vec3) {
  const id = nextId
  nextId += 1
  geometryWorker().postMessage({ id, action, node, position, rotation })
  return new Promise<Response>((resolve, reject) => {
    pending.set(id, (response) => {
      if (!response.ok) {
        reject(new Error(response.error))
        return
      }
      resolve(response)
    })
  })
}

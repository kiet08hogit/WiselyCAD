import type { MeshBuffers } from '../state/editorStore'
import type { ShapeNode } from './shapeTree'

type Response =
  | { id: number; ok: true; positions: Float32Array; indices: Uint32Array; volume: number }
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
  const id = nextId
  nextId += 1
  geometryWorker().postMessage({ id, node })
  return new Promise((resolve, reject) => {
    pending.set(id, (response) => {
      if (!response.ok) {
        reject(new Error(response.error))
        return
      }
      resolve({ positions: response.positions, indices: response.indices, volume: response.volume })
    })
  })
}

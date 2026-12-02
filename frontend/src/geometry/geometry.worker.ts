import { createInstance } from 'libcascade/single/init'
import wasmUrl from 'libcascade/single/wasm?url'
import { buildSolidMesh } from './occtSolids'
import type { ShapeNode } from './shapeTree'

type Request = { id: number; node: ShapeNode }
type Response =
  | { id: number; ok: true; positions: Float32Array; indices: Uint32Array; volume: number }
  | { id: number; ok: false; error: string }

let instancePromise: ReturnType<typeof createInstance> | null = null
let tail: Promise<void> = Promise.resolve()

function opencascade() {
  instancePromise ??= createInstance({ locateFile: () => wasmUrl })
  return instancePromise
}

self.onmessage = (event: MessageEvent<Request>) => {
  const { id, node } = event.data
  tail = tail.then(async () => {
    try {
      const oc = await opencascade()
      const mesh = buildSolidMesh(oc, node)
      const response: Response = { id, ok: true, positions: mesh.positions, indices: mesh.indices, volume: mesh.volume }
      self.postMessage(response, { transfer: [mesh.positions.buffer, mesh.indices.buffer] })
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'OpenCascade could not build this solid.'
      const response: Response = { id, ok: false, error: message }
      self.postMessage(response)
    }
  }).catch(() => undefined)
}

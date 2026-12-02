import { createInstance } from 'libcascade/single/init'
import wasmUrl from 'libcascade/single/wasm?url'
import { buildSolidMesh, exportStep, exportStl } from './occtSolids'
import type { Vec3 } from '../state/editorStore'
import type { ShapeNode } from './shapeTree'

type Request = { id: number; action: 'build' | 'stl' | 'step'; node: ShapeNode; position?: Vec3; rotation?: Vec3 }
type Response =
  | { id: number; ok: true; kind: 'mesh'; positions: Float32Array; indices: Uint32Array; volume: number }
  | { id: number; ok: true; kind: 'stl'; bytes: Uint8Array }
  | { id: number; ok: true; kind: 'step'; bytes: Uint8Array }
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
      if (event.data.action === 'stl' || event.data.action === 'step') {
        const position = event.data.position ?? [0, 0, 0]
        const rotation = event.data.rotation ?? [0, 0, 0]
        const bytes = event.data.action === 'stl' ? exportStl(oc, node, position, rotation) : exportStep(oc, node, position, rotation)
        const response: Response = { id, ok: true, kind: event.data.action, bytes }
        self.postMessage(response, { transfer: [bytes.buffer] })
        return
      }
      const mesh = buildSolidMesh(oc, node)
      const response: Response = { id, ok: true, kind: 'mesh', positions: mesh.positions, indices: mesh.indices, volume: mesh.volume }
      self.postMessage(response, { transfer: [mesh.positions.buffer, mesh.indices.buffer] })
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'OpenCascade could not build this solid.'
      const response: Response = { id, ok: false, error: message }
      self.postMessage(response)
    }
  }).catch(() => undefined)
}

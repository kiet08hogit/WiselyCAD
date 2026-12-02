import { useEffect } from 'react'
import { buildSolid } from '../geometry/session'
import type { ShapeNode } from './shapeTree'
import { useEditorStore } from '../state/editorStore'

const inflight = new Set<string>()

function requestBuild(id: string, revision: number, node: ShapeNode, attempt = 0) {
  const key = `${id}:${revision}`
  if (inflight.has(key)) return
  inflight.add(key)
  void buildSolid(node)
    .then((mesh) => {
      useEditorStore.getState().commitMesh(id, revision, { positions: mesh.positions, indices: mesh.indices }, mesh.volume)
    })
    .catch((error: unknown) => {
      if (error instanceof Error && error.message === 'Geometry worker was reset.' && attempt < 1) return
      const message = error instanceof Error ? error.message : 'OpenCascade could not build this solid.'
      useEditorStore.getState().failSolid(id, revision, message)
    })
    .finally(() => {
      inflight.delete(key)
      const current = useEditorStore.getState().objects.find((object) => object.id === id)
      if (current?.status !== 'building') return
      const nextAttempt = current.revision === revision ? attempt + 1 : 0
      requestBuild(current.id, current.revision, current.node, nextAttempt)
    })
}

export function useGeometrySync() {
  const objects = useEditorStore((state) => state.objects)

  useEffect(() => {
    for (const object of objects) {
      if (object.status !== 'building' || object.node.kind === 'reference') continue
      requestBuild(object.id, object.revision, object.node)
    }
  }, [objects])
}

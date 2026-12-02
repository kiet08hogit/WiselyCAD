import { Edges, TransformControls } from '@react-three/drei'
import { useThree, type RootState } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useState } from 'react'
import { BufferAttribute, BufferGeometry, type Mesh } from 'three'
import { useEditorStore, type MeshBuffers, type SceneObject } from '../state/editorStore'

type SceneObjectMeshProps = {
  object: SceneObject
}

function orbitControls(getThree: RootState['get']) {
  return getThree().controls as { enabled?: boolean } | null
}

function readTransform(mesh: Mesh) {
  return {
    position: [mesh.position.x, mesh.position.y, mesh.position.z] as SceneObject['position'],
    rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z] as SceneObject['rotation'],
    scale: [mesh.scale.x, mesh.scale.y, mesh.scale.z] as SceneObject['scale'],
  }
}

function SelectionGizmo({ mesh, objectId }: { mesh: Mesh; objectId: string }) {
  const mode = useEditorStore((state) => state.gizmoMode)
  const setTransform = useEditorStore((state) => state.setTransform)
  const setGizmoDragging = useEditorStore((state) => state.setGizmoDragging)
  const getThree = useThree((state) => state.get)

  useEffect(() => {
    return () => {
      if (useEditorStore.getState().gizmoDragging) {
        useEditorStore.getState().setTransform(objectId, readTransform(mesh))
      }
      const orbit = orbitControls(getThree)
      if (orbit) orbit.enabled = true
      useEditorStore.getState().setGizmoDragging(false)
    }
  }, [getThree, mesh, objectId])

  return (
    <TransformControls
      object={mesh}
      mode={mode}
      space="world"
      onMouseDown={() => {
        setGizmoDragging(true)
        const orbit = orbitControls(getThree)
        if (orbit) orbit.enabled = false
      }}
      onMouseUp={() => {
        const orbit = orbitControls(getThree)
        if (orbit) orbit.enabled = true
        setTransform(objectId, readTransform(mesh))
        setGizmoDragging(false)
      }}
    />
  )
}

function SolidGeometry({ mesh }: { mesh: MeshBuffers }) {
  const [geometry] = useState(() => new BufferGeometry())

  useLayoutEffect(() => {
    geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    geometry.setIndex(new BufferAttribute(mesh.indices, 1))
    geometry.computeVertexNormals()
  }, [geometry, mesh])

  useLayoutEffect(() => () => geometry.dispose(), [geometry])

  return <primitive object={geometry} attach="geometry" />
}

export function SceneObjectMesh({ object }: SceneObjectMeshProps) {
  const [mesh, setMesh] = useState<Mesh | null>(null)
  const selected = useEditorStore((state) => state.selectedId === object.id)
  const dragging = useEditorStore((state) => state.gizmoDragging && state.selectedId === object.id)
  const select = useEditorStore((state) => state.select)

  useLayoutEffect(() => {
    if (!mesh || dragging) return
    mesh.position.set(object.position[0], object.position[1], object.position[2])
    mesh.rotation.set(object.rotation[0], object.rotation[1], object.rotation[2])
    if (object.status !== 'building') mesh.scale.set(object.scale[0], object.scale[1], object.scale[2])
  }, [dragging, mesh, object.position, object.rotation, object.scale, object.status])

  if (!object.mesh) return null

  return (
    <>
      <mesh
        ref={setMesh}
        onClick={(event) => {
          event.stopPropagation()
          select(object.id)
        }}
      >
        <SolidGeometry mesh={object.mesh} />
        <meshStandardMaterial color={object.color} roughness={0.55} metalness={0.08} />
        {selected ? <Edges threshold={15} color="#3b82f6" /> : null}
      </mesh>
      {selected && mesh ? <SelectionGizmo mesh={mesh} objectId={object.id} /> : null}
    </>
  )
}

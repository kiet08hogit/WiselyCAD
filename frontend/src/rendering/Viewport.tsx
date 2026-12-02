import { OrbitControls, OrthographicCamera as OrthoCam, PerspectiveCamera as PerspCam } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import { MOUSE, OrthographicCamera, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3, type Camera } from 'three'
import { useEditorStore } from '../state/editorStore'
import { SceneObjectMesh } from './SceneObjectMesh'
import { WorkPlane } from './WorkPlane'

const workPlane = new Plane(new Vector3(0, 0, 1), 0)
const hitPoint = new Vector3()

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function fitCamera(camera: Camera, width: number, height: number) {
  const aspect = width / Math.max(height, 1)
  if (camera instanceof OrthographicCamera) {
    const viewHeight = 320
    camera.top = viewHeight / 2
    camera.bottom = -viewHeight / 2
    camera.left = (-viewHeight * aspect) / 2
    camera.right = (viewHeight * aspect) / 2
    camera.updateProjectionMatrix()
  }
  if (camera instanceof PerspectiveCamera) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }
}

function ViewCamera() {
  const projection = useEditorStore((state) => state.projection)
  const persp = useRef<PerspectiveCamera>(null)
  const ortho = useRef<OrthographicCamera>(null)
  const previousKind = useRef(projection)
  const { size } = useThree()

  useLayoutEffect(() => {
    const perspective = persp.current
    const orthographic = ortho.current
    if (!perspective || !orthographic) return

    perspective.up.set(0, 0, 1)
    orthographic.up.set(0, 0, 1)

    const next = projection === 'perspective' ? perspective : orthographic
    const previous = projection === 'perspective' ? orthographic : perspective
    if (previousKind.current !== projection) {
      next.position.copy(previous.position)
      next.up.set(0, 0, 1)
      next.lookAt(0, 0, 5)
      previousKind.current = projection
    } else if (!perspective.userData.aimed) {
      perspective.lookAt(0, 0, 5)
      orthographic.lookAt(0, 0, 5)
      perspective.userData.aimed = true
    }

    fitCamera(perspective, size.width, size.height)
    fitCamera(orthographic, size.width, size.height)
  }, [projection, size.height, size.width])

  return (
    <>
      <PerspCam
        ref={persp}
        makeDefault={projection === 'perspective'}
        fov={35}
        near={0.1}
        far={8000}
        position={[180, -180, 120]}
        up={[0, 0, 1]}
      />
      <OrthoCam
        ref={ortho}
        makeDefault={projection === 'orthographic'}
        near={0.1}
        far={8000}
        position={[180, -180, 120]}
        up={[0, 0, 1]}
      />
    </>
  )
}

function CursorTracker() {
  const { camera, pointer } = useThree()
  const raycaster = useRef(new Raycaster())
  const lastKey = useRef('')

  useFrame(() => {
    raycaster.current.setFromCamera(pointer as Vector2, camera)
    const hit = raycaster.current.ray.intersectPlane(workPlane, hitPoint)
    if (!hit) {
      if (lastKey.current !== '') {
        lastKey.current = ''
        useEditorStore.getState().setCursor(null)
      }
      return
    }
    const key = `${hitPoint.x.toFixed(1)},${hitPoint.y.toFixed(1)}`
    if (key === lastKey.current) return
    lastKey.current = key
    useEditorStore.getState().setCursor([hitPoint.x, hitPoint.y, 0])
  })

  return null
}

function SceneContents() {
  const objects = useEditorStore((state) => state.objects)
  return objects.map((object) => <SceneObjectMesh key={object.id} object={object} />)
}

export function Viewport() {
  const clearSelection = useEditorStore((state) => state.clearSelection)

  return (
    <Canvas
      className="h-full w-full"
      gl={{ antialias: true }}
      onPointerMissed={() => {
        if (!useEditorStore.getState().gizmoDragging) clearSelection()
      }}
    >
      <color attach="background" args={['#141414']} />
      <hemisphereLight args={['#f4f6f8', '#2a2e33', 0.9]} />
      <directionalLight position={[120, -80, 180]} intensity={1.15} />
      <ViewCamera />
      <WorkPlane />
      <SceneContents />
      <OrbitControls
        makeDefault
        enableDamping={!prefersReducedMotion()}
        dampingFactor={0.12}
        target={[0, 0, 5]}
        mouseButtons={{
          LEFT: MOUSE.ROTATE,
          MIDDLE: MOUSE.DOLLY,
          RIGHT: MOUSE.PAN,
        }}
      />
      <CursorTracker />
    </Canvas>
  )
}

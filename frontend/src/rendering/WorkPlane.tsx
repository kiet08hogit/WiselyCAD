import { Grid } from '@react-three/drei'
import { DoubleSide } from 'three'
import { useEditorStore } from '../state/editorStore'

export function WorkPlane() {
  const gridVisible = useEditorStore((state) => state.gridVisible)

  return (
    <>
      {gridVisible ? (
        <Grid
          args={[1000, 1000]}
          cellSize={10}
          cellThickness={0.7}
          cellColor="#3a3f46"
          sectionSize={100}
          sectionThickness={1.15}
          sectionColor="#6a7580"
          fadeDistance={1200}
          fadeStrength={1}
          infiniteGrid
          side={DoubleSide}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={() => null}
        />
      ) : null}
      <axesHelper args={[120]} raycast={() => null} />
    </>
  )
}

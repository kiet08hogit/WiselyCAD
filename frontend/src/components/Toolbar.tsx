import { Button } from './ui/button'
import { Separator } from './ui/separator'
import { Tooltip } from './ui/tooltip'
import { useEditorStore, type GizmoMode, type Projection } from '../state/editorStore'
import type { BooleanOp } from '../geometry/shapeTree'
import type { SolidKind } from '../geometry/solids'

const projections: { id: Projection; label: string; hint: string }[] = [
  { id: 'perspective', label: 'Perspective', hint: 'Perspective camera' },
  { id: 'orthographic', label: 'Orthographic', hint: 'Orthographic camera' },
]

const shapes: { id: SolidKind; label: string }[] = [
  { id: 'box', label: 'Box' },
  { id: 'cylinder', label: 'Cylinder' },
  { id: 'sphere', label: 'Sphere' },
  { id: 'cone', label: 'Cone' },
]

const booleans: { id: BooleanOp; label: string }[] = [
  { id: 'union', label: 'Union' },
  { id: 'subtract', label: 'Subtract' },
  { id: 'intersect', label: 'Intersect' },
]

const modes: { id: GizmoMode; label: string; hint: string }[] = [
  { id: 'translate', label: 'Move', hint: 'Translate the selection' },
  { id: 'rotate', label: 'Rotate', hint: 'Rotate the selection' },
  { id: 'scale', label: 'Scale', hint: 'Scale the selection' },
]

export function Toolbar() {
  const projection = useEditorStore((state) => state.projection)
  const gizmoMode = useEditorStore((state) => state.gizmoMode)
  const gridVisible = useEditorStore((state) => state.gridVisible)
  const setProjection = useEditorStore((state) => state.setProjection)
  const setGizmoMode = useEditorStore((state) => state.setGizmoMode)
  const setGridVisible = useEditorStore((state) => state.setGridVisible)
  const addSolid = useEditorStore((state) => state.addSolid)
  const pendingBoolean = useEditorStore((state) => state.pendingBoolean)
  const armBoolean = useEditorStore((state) => state.armBoolean)
  const selectedId = useEditorStore((state) => state.selectedId)
  const duplicate = useEditorStore((state) => state.duplicate)
  const remove = useEditorStore((state) => state.remove)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)
  const canUndo = useEditorStore((state) => state.past.length > 0)
  const canRedo = useEditorStore((state) => state.future.length > 0)

  return (
    <header className="flex items-center gap-2 overflow-x-auto border-b border-line bg-panel px-2">
      <span className="px-1 text-[12px] font-medium tracking-normal text-ink">MiniCAD</span>
      <Separator />
      <div className="flex items-center gap-1" role="toolbar" aria-label="Camera">
        {projections.map((item) => (
          <Tooltip key={item.id} label={item.hint}>
            <Button
              variant={projection === item.id ? 'pressed' : 'ghost'}
              aria-pressed={projection === item.id}
              onClick={() => setProjection(item.id)}
            >
              {item.label}
            </Button>
          </Tooltip>
        ))}
      </div>
      <Separator />
      <div className="flex items-center gap-1" role="toolbar" aria-label="Create solid">
        {shapes.map((shape) => (
          <Tooltip key={shape.id} label={`Create a ${shape.label.toLowerCase()}`}>
            <Button onClick={() => addSolid(shape.id)}>{shape.label}</Button>
          </Tooltip>
        ))}
      </div>
      <Separator />
      <div className="flex items-center gap-1" role="toolbar" aria-label="Boolean">
        {booleans.map((item) => (
          <Tooltip key={item.id} label={`${item.label} the selection with the next solid you pick`}>
            <Button
              variant={pendingBoolean === item.id ? 'pressed' : 'ghost'}
              aria-pressed={pendingBoolean === item.id}
              disabled={!selectedId}
              onClick={() => armBoolean(item.id)}
            >
              {item.label}
            </Button>
          </Tooltip>
        ))}
      </div>
      <Separator />
      <div className="flex items-center gap-1" role="toolbar" aria-label="Edit">
        <Tooltip label="Duplicate the selection">
          <Button disabled={!selectedId} onClick={() => selectedId && duplicate(selectedId)}>
            Duplicate
          </Button>
        </Tooltip>
        <Tooltip label="Delete the selection">
          <Button disabled={!selectedId} onClick={() => selectedId && remove(selectedId)}>
            Delete
          </Button>
        </Tooltip>
        <Tooltip label="Undo">
          <Button disabled={!canUndo} onClick={undo}>
            Undo
          </Button>
        </Tooltip>
        <Tooltip label="Redo">
          <Button disabled={!canRedo} onClick={redo}>
            Redo
          </Button>
        </Tooltip>
      </div>
      <Separator />
      <div className="flex items-center gap-1" role="toolbar" aria-label="Transform">
        {modes.map((item) => (
          <Tooltip key={item.id} label={item.hint}>
            <Button
              variant={gizmoMode === item.id ? 'pressed' : 'ghost'}
              aria-pressed={gizmoMode === item.id}
              onClick={() => setGizmoMode(item.id)}
            >
              {item.label}
            </Button>
          </Tooltip>
        ))}
      </div>
      <Separator />
      <Tooltip label={gridVisible ? 'Hide the work-plane grid' : 'Show the work-plane grid'}>
        <Button variant={gridVisible ? 'pressed' : 'ghost'} aria-pressed={gridVisible} onClick={() => setGridVisible(!gridVisible)}>
          Grid
        </Button>
      </Tooltip>
    </header>
  )
}

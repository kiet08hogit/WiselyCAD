import { useEffect } from 'react'
import { TooltipProvider } from './ui/tooltip'
import { ObjectTree } from './ObjectTree'
import { PropertiesPanel } from './PropertiesPanel'
import { StatusBar } from './StatusBar'
import { Toolbar } from './Toolbar'
import { Viewport } from '../rendering/Viewport'
import { useGeometrySync } from '../geometry/useGeometrySync'
import { useProjectSync } from '../projects/useProjectSync'
import { useEditorStore } from '../state/editorStore'
import { blocksModelShortcuts } from './shortcuts'

export function EditorShell() {
  const clearSelection = useEditorStore((state) => state.clearSelection)
  useGeometrySync()
  useProjectSync()

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (blocksModelShortcuts(event.target)) return
      if (event.key === 'Escape') {
        clearSelection()
        return
      }
      if (event.key === 'Backspace' || event.key === 'Delete') {
        const id = useEditorStore.getState().selectedId
        if (id) useEditorStore.getState().remove(id)
        return
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) useEditorStore.getState().redo()
        else useEditorStore.getState().undo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [clearSelection])

  return (
    <TooltipProvider>
      <div className="grid h-full grid-rows-[auto_minmax(0,1fr)_28px] bg-canvas text-ink">
        <Toolbar />
        <div className="grid min-h-0 grid-cols-[240px_minmax(0,1fr)_288px]">
          <ObjectTree />
          <main className="min-h-0 min-w-0 border-x border-line">
            <h1 className="sr-only">WiselyCAD viewport</h1>
            <Viewport />
          </main>
          <PropertiesPanel />
        </div>
        <StatusBar />
      </div>
    </TooltipProvider>
  )
}

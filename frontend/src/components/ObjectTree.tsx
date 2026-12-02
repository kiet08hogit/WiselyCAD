import { bodyLabel } from '../geometry/solids'
import { ScrollArea } from './ui/scroll-area'
import { useEditorStore } from '../state/editorStore'

export function ObjectTree() {
  const objects = useEditorStore((state) => state.objects)
  const selectedId = useEditorStore((state) => state.selectedId)
  const select = useEditorStore((state) => state.select)

  return (
    <aside className="flex min-h-0 flex-col bg-panel" aria-label="Objects">
      <div className="border-b border-line px-3 py-2 text-[11px] font-medium text-muted">Objects</div>
      <ScrollArea className="min-h-0 flex-1">
        <ul className="py-1">
          {objects.map((object) => {
            const selected = object.id === selectedId
            return (
              <li key={object.id}>
                <button
                  type="button"
                  aria-current={selected ? 'true' : undefined}
                  className={
                    selected
                      ? 'flex w-full items-center justify-between bg-select-dim px-3 py-1.5 text-left text-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-select'
                      : 'flex w-full items-center justify-between px-3 py-1.5 text-left text-muted hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-select'
                  }
                  onClick={() => select(object.id)}
                >
                  <span>{object.name}</span>
                  <span className="font-mono text-[11px] text-muted">{bodyLabel(object.params)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </ScrollArea>
    </aside>
  )
}

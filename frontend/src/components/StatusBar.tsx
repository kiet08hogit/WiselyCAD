import { useEditorStore } from '../state/editorStore'

function coord(value: number | undefined) {
  return value === undefined ? '--' : value.toFixed(1)
}

export function StatusBar() {
  const cursor = useEditorStore((state) => state.cursor)
  const objects = useEditorStore((state) => state.objects)
  const selectedId = useEditorStore((state) => state.selectedId)
  const selected = objects.find((object) => object.id === selectedId)
  const pendingBoolean = useEditorStore((state) => state.pendingBoolean)

  return (
    <footer className="flex items-center gap-4 border-t border-line bg-panel px-3 text-[11px] text-muted">
      <span className="font-mono text-ink tabular-nums">
        X {coord(cursor?.[0])} Y {coord(cursor?.[1])} Z {coord(cursor?.[2])}
      </span>
      <span>mm</span>
      <span>Local only</span>
      <span>
        {pendingBoolean
          ? `Pick a solid to ${pendingBoolean}`
          : selected?.status === 'building'
            ? 'Building solid'
            : selected?.status === 'error'
              ? selected.error
              : 'Ready'}
      </span>
      <span className="ml-auto text-ink">{selected ? selected.name : 'Nothing selected'}</span>
    </footer>
  )
}

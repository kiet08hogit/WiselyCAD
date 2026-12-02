import { useState } from 'react'
import { bodyLabel, type SolidParams } from '../geometry/solids'
import { useEditorStore } from '../state/editorStore'
import { ScrollArea } from './ui/scroll-area'

function degrees(radians: number) {
  return ((radians * 180) / Math.PI).toFixed(2)
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className="font-mono text-ink tabular-nums">{value}</span>
    </div>
  )
}

function DimensionField({
  label,
  value,
  onCommit,
}: {
  label: string
  value: number
  onCommit: (next: number) => void
}) {
  const [text, setText] = useState(() => value.toFixed(2))

  function commit(raw: string) {
    const next = Number(raw)
    if (!Number.isFinite(next) || next <= 0) {
      setText(value.toFixed(2))
      return
    }
    if (next !== value) onCommit(next)
    else setText(value.toFixed(2))
  }

  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-muted">{label}</span>
      <input
        aria-label={label}
        className="w-24 border border-line bg-canvas px-1.5 py-0.5 text-right font-mono text-ink tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-select"
        inputMode="decimal"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={(event) => commit(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}

function fieldsFor(id: string, params: SolidParams, commit: (params: SolidParams) => void) {
  switch (params.kind) {
    case 'box':
      return [
        <DimensionField key={`${id}-x-${params.x}`} label="X, mm" value={params.x} onCommit={(x) => commit({ ...params, x })} />,
        <DimensionField key={`${id}-y-${params.y}`} label="Y, mm" value={params.y} onCommit={(y) => commit({ ...params, y })} />,
        <DimensionField key={`${id}-z-${params.z}`} label="Z, mm" value={params.z} onCommit={(z) => commit({ ...params, z })} />,
      ]
    case 'cylinder':
      return [
        <DimensionField key={`${id}-d-${params.diameter}`} label="Diameter, mm" value={params.diameter} onCommit={(diameter) => commit({ ...params, diameter })} />,
        <DimensionField key={`${id}-h-${params.height}`} label="Height, mm" value={params.height} onCommit={(height) => commit({ ...params, height })} />,
      ]
    case 'sphere':
      return [
        <DimensionField key={`${id}-d-${params.diameter}`} label="Diameter, mm" value={params.diameter} onCommit={(diameter) => commit({ ...params, diameter })} />,
      ]
    case 'cone':
      return [
        <DimensionField key={`${id}-d-${params.diameter}`} label="Diameter, mm" value={params.diameter} onCommit={(diameter) => commit({ ...params, diameter })} />,
        <DimensionField key={`${id}-h-${params.height}`} label="Height, mm" value={params.height} onCommit={(height) => commit({ ...params, height })} />,
      ]
  }
}

export function PropertiesPanel() {
  const objects = useEditorStore((state) => state.objects)
  const selectedId = useEditorStore((state) => state.selectedId)
  const setParams = useEditorStore((state) => state.setParams)
  const selected = objects.find((object) => object.id === selectedId)

  return (
    <aside className="flex min-h-0 flex-col bg-panel" aria-label="Properties">
      <div className="border-b border-line px-3 py-2 text-[11px] font-medium text-muted">Properties</div>
      <ScrollArea className="min-h-0 flex-1">
        {selected ? (
          <div className="flex flex-col gap-4 px-3 py-3">
            <div>
              <div className="text-ink">{selected.name}</div>
              <div className="text-muted">{bodyLabel(selected.params)}</div>
            </div>
            <section className="flex flex-col gap-1.5">
              <h2 className="text-muted">Dimensions</h2>
              {selected.params.kind === 'boolean' ? (
                <p className="text-muted">This solid is a boolean. Edit the primitives before combining them.</p>
              ) : (
                fieldsFor(selected.id, selected.params, (params) => setParams(selected.id, params))
              )}
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="text-muted">Volume, mm³</h2>
              <Readout label="Volume" value={selected.volume === null ? '--' : selected.volume.toFixed(2)} />
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="text-muted">Position, mm</h2>
              <Readout label="X" value={selected.position[0].toFixed(2)} />
              <Readout label="Y" value={selected.position[1].toFixed(2)} />
              <Readout label="Z" value={selected.position[2].toFixed(2)} />
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="text-muted">Rotation, deg</h2>
              <Readout label="X" value={degrees(selected.rotation[0])} />
              <Readout label="Y" value={degrees(selected.rotation[1])} />
              <Readout label="Z" value={degrees(selected.rotation[2])} />
            </section>
            <section className="flex items-center justify-between gap-3">
              <h2 className="text-muted">Color</h2>
              <span className="flex items-center gap-2 font-mono text-ink">
                <span className="inline-block h-3 w-3 border border-line" style={{ backgroundColor: selected.color }} />
                {selected.color}
              </span>
            </section>
            {selected.error ? <p className="text-[#f0b4b4]">{selected.error}</p> : null}
          </div>
        ) : (
          <p className="px-3 py-3 text-muted">Nothing selected.</p>
        )}
      </ScrollArea>
    </aside>
  )
}

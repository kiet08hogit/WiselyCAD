import { useState } from 'react'
import { bodyLabel, type SolidParams } from '../geometry/solids'
import { useEditorStore } from '../state/editorStore'
import { dimensionCommit } from './dimensionField'
import { ScrollArea } from './ui/scroll-area'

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
  signed = false,
  onCommit,
}: {
  label: string
  value: number
  signed?: boolean
  onCommit: (next: number) => void
}) {
  const [text, setText] = useState(() => value.toFixed(2))

  function commit(raw: string) {
    const next = dimensionCommit(raw, value, signed)
    if (next === null) {
      setText(value.toFixed(2))
      return
    }
    onCommit(next)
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

function fieldsFor(
  id: string,
  params: SolidParams,
  scale: [number, number, number] | undefined,
  commit: (params: SolidParams) => void,
  commitScale: (scale: [number, number, number]) => void,
) {
  switch (params.kind) {
    case 'box':
      return [
        <DimensionField key={`${id}-x-${params.x}`} label="X, mm" value={params.x} onCommit={(x) => commit({ ...params, x })} />,
        <DimensionField key={`${id}-y-${params.y}`} label="Y, mm" value={params.y} onCommit={(y) => commit({ ...params, y })} />,
        <DimensionField key={`${id}-z-${params.z}`} label="Z, mm" value={params.z} onCommit={(z) => commit({ ...params, z })} />,
      ]
    case 'cylinder':
    case 'cone':
      if (scale) {
        return [
          <DimensionField
            key={`${id}-dx-${params.diameter * scale[0]}`}
            label="Diameter X, mm"
            value={params.diameter * scale[0]}
            onCommit={(value) => commitScale([value / params.diameter, scale[1], scale[2]])}
          />,
          <DimensionField
            key={`${id}-dy-${params.diameter * scale[1]}`}
            label="Diameter Y, mm"
            value={params.diameter * scale[1]}
            onCommit={(value) => commitScale([scale[0], value / params.diameter, scale[2]])}
          />,
          <DimensionField
            key={`${id}-h-${params.height * scale[2]}`}
            label="Height, mm"
            value={params.height * scale[2]}
            onCommit={(value) => commitScale([scale[0], scale[1], value / params.height])}
          />,
        ]
      }
      return [
        <DimensionField key={`${id}-d-${params.diameter}`} label="Diameter, mm" value={params.diameter} onCommit={(diameter) => commit({ ...params, diameter })} />,
        <DimensionField key={`${id}-h-${params.height}`} label="Height, mm" value={params.height} onCommit={(height) => commit({ ...params, height })} />,
      ]
    case 'sphere':
      if (scale) {
        return [
          <DimensionField
            key={`${id}-dx-${params.diameter * scale[0]}`}
            label="Diameter X, mm"
            value={params.diameter * scale[0]}
            onCommit={(value) => commitScale([value / params.diameter, scale[1], scale[2]])}
          />,
          <DimensionField
            key={`${id}-dy-${params.diameter * scale[1]}`}
            label="Diameter Y, mm"
            value={params.diameter * scale[1]}
            onCommit={(value) => commitScale([scale[0], value / params.diameter, scale[2]])}
          />,
          <DimensionField
            key={`${id}-dz-${params.diameter * scale[2]}`}
            label="Diameter Z, mm"
            value={params.diameter * scale[2]}
            onCommit={(value) => commitScale([scale[0], scale[1], value / params.diameter])}
          />,
        ]
      }
      return [<DimensionField key={`${id}-d-${params.diameter}`} label="Diameter, mm" value={params.diameter} onCommit={(diameter) => commit({ ...params, diameter })} />]
  }
}

export function PropertiesPanel() {
  const objects = useEditorStore((state) => state.objects)
  const selectedId = useEditorStore((state) => state.selectedId)
  const setParams = useEditorStore((state) => state.setParams)
  const setPrimitiveScale = useEditorStore((state) => state.setPrimitiveScale)
  const setTransform = useEditorStore((state) => state.setTransform)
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
              ) : selected.params.kind === 'reference' ? (
                <p className="text-muted">This is an imported reference mesh. It is not a solid and cannot be used in a boolean.</p>
              ) : (
                fieldsFor(
                  selected.id,
                  selected.params,
                  selected.node.kind === 'primitive' ? selected.node.scale : undefined,
                  (params) => setParams(selected.id, params),
                  (scale) => setPrimitiveScale(selected.id, scale),
                )
              )}
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="text-muted">Volume, mm³</h2>
              <Readout label="Volume" value={selected.volume === null ? '--' : selected.volume.toFixed(2)} />
            </section>
            <section className="flex flex-col gap-1.5">
              <h2 className="text-muted">Position, mm</h2>
              {(['X', 'Y', 'Z'] as const).map((axis, index) => (
                <DimensionField
                  key={`${selected.id}-p${axis}-${selected.position[index]}`}
                  label={`Position ${axis}, mm`}
                  signed
                  value={selected.position[index]}
                  onCommit={(next) => {
                    const position: [number, number, number] = [...selected.position]
                    position[index] = next
                    setTransform(selected.id, { position, rotation: selected.rotation, scale: selected.scale })
                  }}
                />
              ))}
            </section>
            <section className="flex flex-col gap-1.5">
              <h2 className="text-muted">Rotation, deg</h2>
              {(['X', 'Y', 'Z'] as const).map((axis, index) => (
                <DimensionField
                  key={`${selected.id}-r${axis}-${selected.rotation[index]}`}
                  label={`Rotation ${axis}, deg`}
                  signed
                  value={(selected.rotation[index] * 180) / Math.PI}
                  onCommit={(degrees) => {
                    const rotation: [number, number, number] = [...selected.rotation]
                    rotation[index] = (degrees * Math.PI) / 180
                    setTransform(selected.id, { position: selected.position, rotation, scale: selected.scale })
                  }}
                />
              ))}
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

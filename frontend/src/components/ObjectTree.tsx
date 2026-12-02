import { useEffect, useState } from 'react'
import { bodyLabel } from '../geometry/solids'
import { useProjectStore } from '../projects/projectStore'
import { deleteCurrentProject, openSavedProject, renameCurrentProject, restoreCurrentVersion, versionsForCurrentProject } from '../projects/useProjectSync'
import type { ProjectVersion } from '../projects/api'
import { ScrollArea } from './ui/scroll-area'
import { useEditorStore } from '../state/editorStore'

function ProjectSelect() {
  const projects = useProjectStore((state) => state.projects)
  const projectId = useProjectStore((state) => state.projectId)
  const projectName = useProjectStore((state) => state.projectName)
  const status = useProjectStore((state) => state.status)
  const [loaded, setLoaded] = useState<{ projectId: string; versions: ProjectVersion[] } | null>(null)
  const versions = loaded?.projectId === projectId ? loaded.versions : []
  useEffect(() => {
    if (!projectId || status === 'saving' || status === 'error') return
    let cancelled = false
    void versionsForCurrentProject().then((next) => {
      if (!cancelled) setLoaded({ projectId, versions: next })
    })
    return () => {
      cancelled = true
    }
  }, [projectId, status])
  if (projects.length === 0 && !projectId) return null
  return (
    <div className="flex flex-col gap-2 border-b border-line px-3 py-2 text-muted">
      <label className="flex items-center gap-2">
        Project
        <select
          aria-label="Open project"
          className="min-w-0 flex-1 border border-line bg-canvas px-1 py-0.5 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-select"
          value={projectId ?? ''}
          onChange={(event) => {
            if (event.target.value) void openSavedProject(event.target.value).catch(() => undefined)
          }}
        >
          <option value="">Select</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      {projectId ? (
        <>
          <label className="flex items-center gap-2">
            Name
            <input
              aria-label="Project name"
              className="min-w-0 flex-1 border border-line bg-canvas px-1 py-0.5 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-select"
              defaultValue={projectName}
              key={projectName}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
              onBlur={(event) => {
                const input = event.currentTarget
                const name = input.value.trim()
                if (!name || name === projectName) {
                  input.value = projectName
                  return
                }
                void renameCurrentProject(name).then(() => {
                  if (useProjectStore.getState().projectName !== name) input.value = useProjectStore.getState().projectName
                })
              }}
            />
          </label>
          <label className="flex items-center gap-2">
            Version
            <select
              aria-label="Restore version"
              className="min-w-0 flex-1 border border-line bg-canvas px-1 py-0.5 text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-select"
              value=""
              onFocus={() => {
                const currentId = projectId
                if (!currentId) return
                void versionsForCurrentProject().then((next) => {
                  if (useProjectStore.getState().projectId === currentId) setLoaded({ projectId: currentId, versions: next })
                })
              }}
              onChange={(event) => {
                const versionId = event.target.value
                if (versionId) void restoreCurrentVersion(versionId).catch(() => undefined)
              }}
            >
              <option value="">Restore</option>
              {versions.map((version) => (
                <option key={version.id} value={version.id}>
                  v{version.versionNumber}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="self-start text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-select"
            onClick={() => void deleteCurrentProject().catch(() => undefined)}
          >
            Delete project
          </button>
        </>
      ) : null}
    </div>
  )
}

export function ObjectTree() {
  const objects = useEditorStore((state) => state.objects)
  const selectedId = useEditorStore((state) => state.selectedId)
  const select = useEditorStore((state) => state.select)

  return (
    <aside className="flex min-h-0 flex-col bg-panel" aria-label="Objects">
      <div className="border-b border-line px-3 py-2 text-[11px] font-medium text-muted">Objects</div>
      <ProjectSelect />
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

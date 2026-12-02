import { beforeEach, describe, expect, it, vi } from 'vitest'
import { plateId, useEditorStore } from '../state/editorStore'
import { useProjectStore } from './projectStore'

const gate = vi.hoisted(() => {
  let open: (value?: void) => void = () => undefined
  const promise = new Promise<void>((resolve) => {
    open = resolve
  })
  return { promise, open: () => open() }
})

const hold = vi.hoisted(() => {
  let waiting: Promise<void> | null = null
  let releaseHold: () => void = () => undefined
  return {
    arm() {
      waiting = new Promise<void>((resolve) => {
        releaseHold = () => {
          waiting = null
          resolve()
        }
      })
    },
    release() {
      releaseHold()
    },
    async pause() {
      if (waiting) await waiting
    },
  }
})

const calls = vi.hoisted(() => [] as string[])

const saved: string[] = []
let inFlight = 0
let maxInFlight = 0
const openProject = vi.hoisted(() => vi.fn(async () => ({ version: 1, objects: [] })))
const listVersions = vi.hoisted(() => vi.fn(async () => [] as { id: string; versionNumber: number; createdAt: string }[]))

vi.mock('./api', () => ({
  ensureSession: async () => undefined,
  createProject: async () => ({ id: 'created', name: 'Untitled', currentRevision: 0 }),
  saveDocument: async (_projectId: string, document: string) => {
    calls.push('save-start')
    inFlight += 1
    maxInFlight = Math.max(maxInFlight, inFlight)
    saved.push(document)
    if (saved.length === 1) await gate.promise
    await hold.pause()
    calls.push('save-end')
    inFlight -= 1
    return { id: 'version', versionNumber: saved.length }
  },
  deleteProject: async () => undefined,
  listProjects: async () => [],
  listVersions,
  openProject,
  renameProject: async () => ({ id: 'p1', name: 'Plate', currentRevision: 1 }),
  restoreVersion: async () => {
    calls.push('restore')
    return { id: 'version', versionNumber: 1, createdAt: '2026-12-02T00:00:00Z' }
  },
}))

describe('project save queue', () => {
  beforeEach(() => {
    hold.release()
    calls.length = 0
    saved.length = 0
    inFlight = 0
    maxInFlight = 0
    useEditorStore.setState(useEditorStore.getInitialState(), true)
    useProjectStore.setState({ projectId: 'p1', projectName: 'Plate', status: 'local', error: null, projects: [] })
  })

  it('writes an overlapping manual save after the one already in flight', async () => {
    const { saveCurrentProject } = await import('./useProjectSync')
    const first = saveCurrentProject()
    await vi.waitUntil(() => saved.length === 1)
    useEditorStore.getState().setTransform(plateId, {
      position: [12, 0, 5],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    })
    const second = saveCurrentProject()
    gate.open()
    await first
    await second

    expect(maxInFlight).toBe(1)
    expect(saved).toHaveLength(2)
    expect(JSON.parse(saved[0] ?? '{}').objects[0].position[0]).toBe(0)
    expect(JSON.parse(saved[1] ?? '{}').objects[0].position[0]).toBe(12)
  })

  it('keeps a rename error that arrives while a save is uploading', async () => {
    hold.arm()
    const { saveCurrentProject } = await import('./useProjectSync')
    const saving = saveCurrentProject()
    await vi.waitUntil(() => useProjectStore.getState().status === 'saving')
    useProjectStore.getState().setStatus('error', 'The project could not be renamed.')
    hold.release()
    await saving
    expect(useProjectStore.getState().status).toBe('error')
    expect(useProjectStore.getState().error).toBe('The project could not be renamed.')
  })

  it('shows a file error and keeps the solids already on screen', async () => {
    openProject.mockRejectedValueOnce(new Error('Solid Plate is missing a boolean operand.'))
    const { openSavedProject } = await import('./useProjectSync')
    await openSavedProject('p1')

    expect(useProjectStore.getState().status).toBe('error')
    expect(useProjectStore.getState().error).toBe('Solid Plate is missing a boolean operand.')
    expect(useEditorStore.getState().objects.map((object) => object.id)).toEqual([plateId])
  })

  it('shows a version list failure in the status bar', async () => {
    listVersions.mockRejectedValueOnce(new Error('The version list could not be loaded.'))
    const { versionsForCurrentProject } = await import('./useProjectSync')
    await expect(versionsForCurrentProject()).resolves.toEqual([])
    expect(useProjectStore.getState().status).toBe('error')
    expect(useProjectStore.getState().error).toBe('The version list could not be loaded.')
  })

  it('stores the starting plate when a project is created', async () => {
    const { createAndOpenProject } = await import('./useProjectSync')
    await createAndOpenProject()

    expect(useProjectStore.getState().projectId).toBe('created')
    expect(useProjectStore.getState().status).toBe('saved')
    const document = JSON.parse(saved.at(-1) ?? '{}') as { objects: { name: string; params: { kind: string; x: number; y: number; z: number } }[] }
    expect(document.objects).toHaveLength(1)
    expect(document.objects[0]?.name).toBe('Plate')
    expect(document.objects[0]?.params).toEqual({ kind: 'box', x: 120, y: 80, z: 10 })
  })

  it('reports a restore so the version menu loads the new copy', async () => {
    const seen: string[] = []
    const stop = useProjectStore.subscribe((state) => seen.push(state.status))
    const { restoreCurrentVersion } = await import('./useProjectSync')
    await restoreCurrentVersion('version')
    stop()

    expect(seen).toContain('saving')
    expect(useProjectStore.getState().status).toBe('saved')
    expect(useEditorStore.getState().objects).toEqual([])
  })

  it('finishes the save already in flight before a restore replaces it', async () => {
    hold.arm()
    const { saveCurrentProject, restoreCurrentVersion } = await import('./useProjectSync')
    const saving = saveCurrentProject()
    await vi.waitUntil(() => calls.includes('save-start'))
    const restoring = restoreCurrentVersion('version')
    const during = saveCurrentProject()
    await Promise.resolve()

    expect(calls).not.toContain('restore')
    expect(saved).toHaveLength(1)
    hold.release()
    await saving
    await restoring
    await during

    expect(calls.indexOf('save-end')).toBeLessThan(calls.indexOf('restore'))
    expect(saved).toHaveLength(1)
    expect(useProjectStore.getState().status).toBe('saved')
  })
})

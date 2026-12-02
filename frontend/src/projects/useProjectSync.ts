import { useEffect } from 'react'
import { useEditorStore } from '../state/editorStore'
import { captureDocument } from './document'
import { createProject, deleteProject, ensureSession, listProjects, listVersions, openProject, renameProject, restoreVersion, saveDocument } from './api'
import { useProjectStore } from './projectStore'

let savedDocument = ''
let pendingDocument: string | null = null
let pendingForce = false
let tail: Promise<void> = Promise.resolve()
let ignoreResult = false

async function holdWrites() {
  ignoreResult = true
  await tail
}

function releaseWrites() {
  ignoreResult = false
}

export function useProjectSync() {
  const objects = useEditorStore((state) => state.objects)
  const dragging = useEditorStore((state) => state.gizmoDragging)
  const projectId = useProjectStore((state) => state.projectId)

  useEffect(() => {
    let cancelled = false
    void ensureSession()
      .then(() => listProjects())
      .then((projects) => {
        if (!cancelled) useProjectStore.getState().setProjects(projects)
      })
      .catch((error: unknown) => {
        if (!cancelled) useProjectStore.getState().setStatus('local', message(error))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!projectId || dragging) return
    const document = JSON.stringify(captureDocument(objects))
    if (document === savedDocument) return
    const timer = window.setTimeout(() => {
      void persist(document)
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [dragging, objects, projectId])
}

export async function saveCurrentProject() {
  const objects = useEditorStore.getState().objects
  await persist(JSON.stringify(captureDocument(objects)), true)
}

export async function createAndOpenProject() {
  await holdWrites()
  try {
    await ensureSession()
    const project = await createProject('Untitled')
    useEditorStore.getState().loadScene(useEditorStore.getInitialState().objects)
    useProjectStore.getState().setCurrent(project)
    useProjectStore.getState().setProjects(await listProjects())
    releaseWrites()
    await persist(JSON.stringify(captureDocument(useEditorStore.getState().objects)), true)
  } catch (error: unknown) {
    releaseWrites()
    report(error, 'The project could not be created.')
  }
}

export async function renameCurrentProject(name: string) {
  const projectId = useProjectStore.getState().projectId
  if (!projectId) return
  try {
    const project = await renameProject(projectId, name)
    useProjectStore.getState().setCurrent(project)
    useProjectStore.getState().setProjects(await listProjects())
  } catch (error: unknown) {
    report(error, 'The project could not be renamed.')
  }
}

export async function deleteCurrentProject() {
  const projectId = useProjectStore.getState().projectId
  if (!projectId) return
  await holdWrites()
  try {
    await deleteProject(projectId)
    useEditorStore.setState(useEditorStore.getInitialState(), true)
    useProjectStore.getState().setCurrent(null)
    useProjectStore.getState().setProjects(await listProjects())
    useProjectStore.getState().setStatus('local')
    savedDocument = ''
  } catch (error: unknown) {
    report(error, 'The project could not be deleted.')
  } finally {
    releaseWrites()
  }
}

export async function versionsForCurrentProject() {
  const projectId = useProjectStore.getState().projectId
  if (!projectId) return []
  try {
    return await listVersions(projectId)
  } catch (error: unknown) {
    report(error, 'The version list could not be loaded.')
    return []
  }
}

export async function restoreCurrentVersion(versionId: string) {
  const projectId = useProjectStore.getState().projectId
  if (!projectId) return
  await holdWrites()
  useProjectStore.getState().setStatus('saving')
  try {
    await restoreVersion(projectId, versionId)
    const document = await openProject(projectId)
    useEditorStore.getState().loadScene(document.objects)
    savedMark()
    useProjectStore.getState().setStatus('saved')
  } catch (error: unknown) {
    report(error, 'The version could not be restored.')
  } finally {
    releaseWrites()
  }
}

export async function openSavedProject(projectId: string) {
  await holdWrites()
  try {
    await ensureSession()
    const document = await openProject(projectId)
    useEditorStore.getState().loadScene(document.objects)
    const project = useProjectStore.getState().projects.find((item) => item.id === projectId)
    useProjectStore.getState().setCurrent(project ?? { id: projectId, name: 'Project', currentRevision: 0 })
    savedMark()
    useProjectStore.getState().setStatus('saved')
  } catch (error: unknown) {
    report(error, 'The project could not be opened.')
  } finally {
    releaseWrites()
  }
}

async function persist(document: string, force = false) {
  if (ignoreResult) return
  if (!force && document === savedDocument && useProjectStore.getState().projectId) return
  pendingDocument = document
  pendingForce = pendingForce || force
  const run = tail.then(flush)
  tail = run.catch(() => undefined)
  try {
    await run
  } catch {
    // flush already recorded the error on the project status
  }
}

async function flush() {
  const document = pendingDocument
  const force = pendingForce
  if (document === null) return
  pendingDocument = null
  pendingForce = false
  if (!force && document === savedDocument && useProjectStore.getState().projectId) return
  useProjectStore.getState().setStatus('saving')
  try {
    await ensureSession()
    let projectId = useProjectStore.getState().projectId
    if (!projectId) {
      const created = await createProject(useProjectStore.getState().projectName || 'Untitled')
      useProjectStore.getState().setCurrent(created)
      projectId = created.id
    }
    await saveDocument(projectId, document)
    if (ignoreResult) return
    savedDocument = document
    if (useProjectStore.getState().status === 'saving') useProjectStore.getState().setStatus('saved')
  } catch (error: unknown) {
    if (ignoreResult) return
    useProjectStore.getState().setStatus('error', message(error))
    throw error
  }
}

function savedMark() {
  savedDocument = JSON.stringify(captureDocument(useEditorStore.getState().objects))
}

function report(error: unknown, fallback: string) {
  useProjectStore.getState().setStatus('error', error instanceof Error ? error.message : fallback)
}

function message(error: unknown) {
  if (error instanceof Error && error.message === 'Failed to fetch') return 'The project service is not reachable.'
  return error instanceof Error ? error.message : 'The project could not be saved.'
}

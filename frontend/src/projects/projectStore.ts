import { create } from 'zustand'

export type SaveStatus = 'local' | 'saving' | 'saved' | 'error'

type ProjectRecord = {
  id: string
  name: string
  currentRevision: number
}

type ProjectState = {
  projects: ProjectRecord[]
  projectId: string | null
  projectName: string
  status: SaveStatus
  error: string | null
  fileError: string | null
  setProjects: (projects: ProjectRecord[]) => void
  setCurrent: (project: ProjectRecord | null) => void
  setStatus: (status: SaveStatus, error?: string | null) => void
  setFileError: (fileError: string | null) => void
}

export const useProjectStore = create<ProjectState>((set) => ({
  projects: [],
  projectId: null,
  projectName: 'Untitled',
  status: 'local',
  error: null,
  fileError: null,
  setProjects: (projects) => set({ projects }),
  setCurrent: (project) =>
    set({
      projectId: project?.id ?? null,
      projectName: project?.name ?? 'Untitled',
      projects: project ? upsert(useProjectStore.getState().projects, project) : useProjectStore.getState().projects,
    }),
  setStatus: (status, error = null) => set({ status, error }),
  setFileError: (fileError) => set({ fileError }),
}))

function upsert(projects: ProjectRecord[], project: ProjectRecord) {
  const rest = projects.filter((item) => item.id !== project.id)
  return [project, ...rest]
}

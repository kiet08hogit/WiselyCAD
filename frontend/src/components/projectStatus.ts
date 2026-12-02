import type { SaveStatus } from '../projects/projectStore'

export function projectStatusText(status: SaveStatus, error: string | null, projectName: string) {
  if (status === 'saving') return 'Saving'
  if (status === 'saved') return projectName
  if (status === 'error' || error) return error ?? 'The project could not be saved.'
  return 'Local only'
}

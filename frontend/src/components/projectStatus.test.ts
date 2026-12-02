import { describe, expect, it } from 'vitest'
import { projectStatusText } from './projectStatus'

describe('project status text', () => {
  it('shows a connection failure while the model stays local', () => {
    expect(projectStatusText('local', 'The project service is not reachable.', 'Untitled')).toBe('The project service is not reachable.')
    expect(projectStatusText('local', null, 'Untitled')).toBe('Local only')
  })

  it('shows saving and the project name once a save lands', () => {
    expect(projectStatusText('saving', null, 'Plate')).toBe('Saving')
    expect(projectStatusText('saved', null, 'Plate')).toBe('Plate')
    expect(projectStatusText('error', 'The project could not be renamed.', 'Plate')).toBe('The project could not be renamed.')
  })
})

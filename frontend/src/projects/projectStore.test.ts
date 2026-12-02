import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useProjectStore } from './projectStore'

describe('project store', () => {
  beforeEach(() => {
    useProjectStore.setState({ status: 'saved', error: null, fileError: null, projectName: 'Plate' })
  })

  afterEach(() => {
    useProjectStore.setState({ status: 'local', error: null, fileError: null, projectName: 'Untitled' })
  })

  it('reports a file error without marking the project save as failed', () => {
    useProjectStore.getState().setFileError('The STL file could not be read.')
    expect(useProjectStore.getState().status).toBe('saved')
    expect(useProjectStore.getState().error).toBeNull()
    expect(useProjectStore.getState().fileError).toBe('The STL file could not be read.')
    useProjectStore.getState().setStatus('saving')
    expect(useProjectStore.getState().fileError).toBe('The STL file could not be read.')
    useProjectStore.getState().setFileError(null)
    expect(useProjectStore.getState().fileError).toBeNull()
    expect(useProjectStore.getState().status).toBe('saving')
  })
})

import { describe, expect, it } from 'vitest'
import { blocksModelShortcuts } from './shortcuts'

describe('model shortcuts', () => {
  it('stays quiet while a form control has focus', () => {
    expect(blocksModelShortcuts({ tagName: 'SELECT' })).toBe(true)
    expect(blocksModelShortcuts({ tagName: 'INPUT' })).toBe(true)
    expect(blocksModelShortcuts({ tagName: 'TEXTAREA' })).toBe(true)
    expect(blocksModelShortcuts({ isContentEditable: true })).toBe(true)
    expect(blocksModelShortcuts({ tagName: 'BUTTON' })).toBe(false)
    expect(blocksModelShortcuts(null)).toBe(false)
  })
})

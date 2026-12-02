const typingTags = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

type ShortcutTarget = EventTarget | { tagName?: string; isContentEditable?: boolean } | null

export function blocksModelShortcuts(target: ShortcutTarget) {
  if (!target || typeof target !== 'object') return false
  const element = target as { tagName?: string; isContentEditable?: boolean }
  if (element.isContentEditable) return true
  return typeof element.tagName === 'string' && typingTags.has(element.tagName)
}

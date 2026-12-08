import type { Page } from '../components/BottomNav'
import type { PracticeMode } from './practice-mode'

export function pageHref(page: Page, q = '', mode: PracticeMode = 'simple1', tier = '') {
  const path = page === 'search' ? '/' : `/${page}`
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (page === 'practice' && mode !== 'simple1') params.set('mode', mode)
  if (page === 'practice' && mode === 'tier' && tier) params.set('tier', tier)
  return params.size ? `${path}?${params}` : path
}

export const searchHref = (q: string) => pageHref('search', q.trim())

export function isPlainClick(event: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

import { useSyncExternalStore } from 'react'
import { emptyRootLearning, migrateRootGroups, nextRootGroup, parseRootLearning, updateRootMemory, type RootLearningState } from './root-memory'

const KEY = 'wubi86.root-learning.v1'
const listeners = new Set<() => void>()
function load() {
  try { return parseRootLearning(localStorage.getItem(KEY)) } catch { return emptyRootLearning() }
}
let state = load()
let persistent = true

function commit(next: RootLearningState) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
    persistent = true
  } catch {
    // Keep this session usable even when storage is unavailable or full.
    persistent = false
  }
  listeners.forEach((listener) => listener())
}

window.addEventListener('storage', (event) => {
  if (event.key === KEY || event.key === null) {
    state = load()
    listeners.forEach((listener) => listener())
  }
})

export const rootProgress = {
  get: () => state,
  isPersistent: () => persistent,
  configureGroups(groups: string[]) {
    const migrated = migrateRootGroups(state, groups)
    if (migrated !== state) commit(migrated)
  },
  record(char: string, correct: boolean) {
    commit({ ...state, records: { ...state.records, [char]: updateRootMemory(state.records[char], correct, Date.now()) } })
  },
  selectGroup(index: number) { commit({ ...state, nextGroup: index }) },
  completeGroup(groups: string[], index: number) {
    const completedGroups = [...new Set([...state.completedGroups, groups[index]])]
    commit({ ...state, completedGroups, nextGroup: nextRootGroup(groups, completedGroups, index) })
  },
  reset() { commit(emptyRootLearning()) },
}

export function useRootLearning() {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    () => state,
  )
}

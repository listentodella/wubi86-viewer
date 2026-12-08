export const ROOT_GROUP_SIZE = 12
export const ROOT_CARRY_LIMIT = 4
const DAY = 24 * 60 * 60 * 1000

export const ROOT_ZONES = [
  { zone: 1, name: '横区', keys: 'gfdsa' },
  { zone: 2, name: '竖区', keys: 'hjklm' },
  { zone: 3, name: '撇区', keys: 'trewq' },
  { zone: 4, name: '点区', keys: 'yuiop' },
  { zone: 5, name: '折区', keys: 'nbvcx' },
]

export interface RootGroup {
  zone: number
  part: number
  chars: string
}

export const rootZone = (key: string) => ROOT_ZONES.find((zone) => zone.keys.includes(key) && key.length === 1)

export interface RootMemory {
  attempts: number
  errors: number
  /** First-try correct answers in separate encounters since the last mistake. */
  streak: number
  lastSeen: number
  dueAt: number
}

export interface RootLearningState {
  version: 1
  records: Record<string, RootMemory>
  completedGroups: string[]
  nextGroup: number
  grouping: 'legacy' | 'zones-v1' | 'characters-v2' | 'tutorial-v3'
}

export const emptyRootLearning = (): RootLearningState => ({ version: 1, records: {}, completedGroups: [], nextGroup: 0, grouping: 'tutorial-v3' })

/** Group by the actual root key, not by a guessed first stroke (e.g. 力 belongs to L / 竖区). */
export function rootGroups(chars: string, keys: Record<string, string>): RootGroup[] {
  const unique = [...new Set(chars)]
  if (unique.some((ch) => !rootZone(keys[ch] ?? ''))) return []
  const groups: RootGroup[] = []
  for (const zone of ROOT_ZONES) {
    // The source string follows the tutorial's frequency order; preserve that priority within each zone.
    const ordered = unique.filter((ch) => zone.keys.includes(keys[ch]))
    const count = Math.ceil(ordered.length / ROOT_GROUP_SIZE)
    let offset = 0
    // Balance the final groups so 25 roots become 9 + 8 + 8, rather than 12 + 12 + 1.
    for (let part = 0; part < count; part++) {
      const size = Math.ceil((ordered.length - offset) / (count - part))
      groups.push({ zone: zone.zone, part: part + 1, chars: ordered.slice(offset, offset + size).join('') })
      offset += size
    }
  }
  return groups
}

/** Preserve per-root memory and credit new groups only when every root was in a completed old group. */
export function migrateRootGroups(state: RootLearningState, groups: string[]): RootLearningState {
  if (state.grouping === 'tutorial-v3' || !groups.length) return state
  const practised = new Set(state.completedGroups.join(''))
  const completedGroups = groups.filter((group) => [...group].every((ch) => practised.has(ch)))
  const firstIncomplete = groups.findIndex((group) => !completedGroups.includes(group))
  return { ...state, grouping: 'tutorial-v3', completedGroups, nextGroup: Math.max(0, firstIncomplete) }
}

/** A correction after revealing the answer must not call this again for the same question. */
export function updateRootMemory(previous: RootMemory | undefined, correct: boolean, now: number): RootMemory {
  const errors = (previous?.errors ?? 0) + (correct ? 0 : 1)
  const streak = correct ? (previous?.streak ?? 0) + 1 : 0
  const days = streak === 1 ? 1 : streak === 2 ? 3 : 7
  return {
    attempts: (previous?.attempts ?? 0) + 1,
    errors,
    streak,
    lastSeen: now,
    dueAt: correct && errors > 0 ? now + days * DAY : now,
  }
}

export const needsConsolidation = (record: RootMemory) => record.errors > 0 && record.streak < 3

/** Due mistakes first, then recent failures and high error rates; ties favor the least recently practised. */
export function rootReviewCandidates(chars: string, records: Record<string, RootMemory>, now: number, dueOnly = false): string[] {
  return [...new Set(chars)]
    .filter((ch) => records[ch]?.errors > 0 && (!dueOnly || records[ch].dueAt <= now))
    .sort((a, b) => {
      const x = records[a], y = records[b]
      return Number(y.dueAt <= now) - Number(x.dueAt <= now)
        || Number(needsConsolidation(y)) - Number(needsConsolidation(x))
        || Number(y.streak === 0) - Number(x.streak === 0)
        || y.errors / y.attempts - x.errors / x.attempts
        || x.lastSeen - y.lastSeen
        || a.codePointAt(0)! - b.codePointAt(0)!
    })
}

export function rootGroupRound(chars: string, group: string, records: Record<string, RootMemory>, now: number) {
  const base = [...new Set(group)]
  const carry = rootReviewCandidates(chars, records, now, true)
    .filter((ch) => !base.includes(ch))
    .slice(0, ROOT_CARRY_LIMIT)
  return { base, carry, chars: [...carry, ...base].join('') }
}

export function nextRootGroup(groups: string[], completed: string[], current: number): number {
  for (let step = 1; step <= groups.length; step++) {
    const index = (current + step) % groups.length
    if (!completed.includes(groups[index])) return index
  }
  return (current + 1) % Math.max(groups.length, 1)
}

/** Validate local data so an old or damaged browser record cannot break practice. */
export function parseRootLearning(raw: string | null): RootLearningState {
  const empty = emptyRootLearning()
  try {
    const value = JSON.parse(raw ?? 'null')
    if (!value || value.version !== 1) return empty
    const records: Record<string, RootMemory> = {}
    for (const [ch, record] of Object.entries(value.records ?? {})) {
      if ([...ch].length !== 1 || !record || typeof record !== 'object') continue
      const r = record as RootMemory
      if (![r.attempts, r.errors, r.streak, r.lastSeen, r.dueAt].every((n) => Number.isSafeInteger(n) && n >= 0)) continue
      if (!r.attempts || r.errors > r.attempts || r.streak > r.attempts - r.errors) continue
      records[ch] = { attempts: r.attempts, errors: r.errors, streak: r.streak, lastSeen: r.lastSeen, dueAt: r.dueAt }
    }
    return {
      version: 1,
      records,
      completedGroups: Array.isArray(value.completedGroups)
        ? [...new Set<string>(value.completedGroups.filter((g: unknown) => typeof g === 'string' && [...g].length > 0 && [...g].length <= ROOT_GROUP_SIZE))]
        : [],
      nextGroup: Number.isSafeInteger(value.nextGroup) && value.nextGroup >= 0 ? value.nextGroup : 0,
      grouping: ['tutorial-v3', 'characters-v2', 'zones-v1'].includes(value.grouping) ? value.grouping : 'legacy',
    }
  } catch {
    return empty
  }
}

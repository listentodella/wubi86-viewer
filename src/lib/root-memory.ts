export const ROOT_GROUP_SIZE = 12
export const ROOT_CARRY_LIMIT = 4
const DAY = 24 * 60 * 60 * 1000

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
}

export const emptyRootLearning = (): RootLearningState => ({ version: 1, records: {}, completedGroups: [], nextGroup: 0 })

export function rootGroups(chars: string): string[] {
  const unique = [...new Set(chars)]
  const groups: string[] = []
  for (let i = 0; i < unique.length; i += ROOT_GROUP_SIZE) groups.push(unique.slice(i, i + ROOT_GROUP_SIZE).join(''))
  return groups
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
    }
  } catch {
    return empty
  }
}

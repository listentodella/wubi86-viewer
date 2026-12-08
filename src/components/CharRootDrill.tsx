import { SearchLink } from './AppLink'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { PracticeTier, RootInfo } from '../lib/data'
import { accuracy, tierQuestion } from '../lib/practice'
import { migrateRootGroups, needsConsolidation, nextRootGroup, rootGroupRound, rootGroups, rootReviewCandidates, rootZone, ROOT_ZONES, ROOT_GROUP_SIZE, type RootGroup, type RootMemory } from '../lib/root-memory'
import { rootProgress, useRootLearning } from '../lib/root-progress'
import { recordTierRound } from '../lib/tier-progress'
import { CodeDrill } from './CodeDrill'
import { RootChartPanel } from './RootChartPanel'

type Mode = 'group' | 'review'
type Order = 'tutorial' | 'random'

const groupLabel = (group: RootGroup) => `${ROOT_ZONES.find((zone) => zone.zone === group.zone)!.name}第 ${group.part} 组`

function makeRound(tier: PracticeTier, mode: Mode, group: number, id: number, records: Record<string, RootMemory>, now: number, order: Order) {
  const plan = rootGroupRound(tier.chars, rootGroups(tier.chars, tier.rootKeys ?? {})[group]?.chars ?? '', records, now)
  const review = rootReviewCandidates(tier.chars, records, now).slice(0, ROOT_GROUP_SIZE)
  return { mode, group, id, order, base: mode === 'group' ? plan.base : [], carry: mode === 'group' ? plan.carry : review, chars: mode === 'group' ? plan.chars : review.join('') }
}

interface Props {
  tier: PracticeTier
  roots: Record<string, RootInfo>
  onSearch: (q: string) => void
  nextAction?: ReactNode
}

export function CharRootDrill({ tier, roots, onSearch, nextAction }: Props) {
  const stored = useRootLearning()
  const groups = useMemo(() => rootGroups(tier.chars, tier.rootKeys ?? {}), [tier])
  const groupChars = useMemo(() => groups.map((group) => group.chars), [groups])
  const learning = migrateRootGroups(stored, groupChars)
  useEffect(() => rootProgress.configureGroups(groupChars), [groupChars])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = window.setInterval(update, 60_000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  // Freeze the question set until a new round starts. Recording a mistake must not change a running round.
  const [round, setRound] = useState(() => makeRound(tier, 'group', Math.max(0, Math.min(learning.nextGroup, groups.length - 1)), 0, learning.records, now, 'tutorial'))
  const startRound = useCallback((mode: Mode, group = round.group, order = round.order) => {
    const startedAt = Date.now()
    setNow(startedAt)
    if (mode === 'group') rootProgress.selectGroup(group)
    setRound(makeRound(tier, mode, group, round.id + 1, rootProgress.get().records, startedAt, order))
  }, [tier, round.group, round.id, round.order])
  const draw = useCallback((used: Set<string>) => {
    const remainingCarry = round.carry.filter((ch) => !used.has(ch)).join('')
    // Review first, then follow the tutorial's frequency priority within the selected zone.
    const remaining = [...round.chars].filter((ch) => !used.has(ch)).join('')
    const pool = remainingCarry || remaining
    const chars = remainingCarry || round.mode === 'review' || round.order === 'tutorial' ? [...pool].slice(0, 1).join('') : pool
    return tierQuestion({ ...tier, chars }, used)
  }, [tier, round])

  const reviewed = rootReviewCandidates(tier.chars, learning.records, now)
  const pending = reviewed.filter((ch) => needsConsolidation(learning.records[ch]))
  const due = reviewed.filter((ch) => learning.records[ch].dueAt <= now)
  const completed = groupChars.filter((group) => learning.completedGroups.includes(group)).length
  const nextGroup = nextRootGroup(groupChars, learning.completedGroups, round.group)
  const currentGroup = groups[round.group]
  const currentZone = ROOT_ZONES.find((zone) => zone.zone === currentGroup?.zone)
  const resumeGroup = Math.min(learning.nextGroup, groups.length - 1)
  if (!currentZone) return <section className="card p-7 text-center">成字字根分区数据未加载，请联网刷新后重试。</section>

  return (
    <div className="space-y-5">
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="font-kai text-xl">成字字根 · 按区学习</h3>
          <span className="text-sm text-ink-2 dark:text-white/55">5 个区 · {[...tier.chars].length} 字 · 已练 {completed}/{groups.length} 组</span>
        </div>
        <p className="mt-2 text-sm leading-6 text-ink-2 dark:text-white/55">
          按晓览原书第 14 页的 99 字完整练习，包含氵、扌、忄等可输入的偏旁字根。保留横 → 竖 → 撇 → 点 → 折五区，每组最多 12 字、不跨区。
        </p>
        <p className="mt-2 text-sm leading-6 text-ink-2 dark:text-white/55">原表按字频排列，越靠前越要打熟。各区内优先练教材靠前的字，题目显示原表序位；熟悉后可选组内随机。答对后可查看讲解再继续，也可勾选自动下一题。</p>
        {tier.chart && <details className="mt-3 text-sm"><summary className="cursor-pointer text-cinnabar">查看晓览原表与优先顺序（99 字）</summary><RootChartPanel chart={tier.chart} className="mt-3" /></details>}
        <div role="group" aria-label="成字字根分区" className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {ROOT_ZONES.map((zone) => {
            const indices = groups.flatMap((group, index) => group.zone === zone.zone ? [index] : [])
            const zoneDone = indices.filter((index) => learning.completedGroups.includes(groups[index].chars)).length
            return (
              <button key={zone.zone} aria-pressed={round.mode === 'group' && currentZone.zone === zone.zone}
                onClick={() => startRound('group', indices.find((index) => !learning.completedGroups.includes(groups[index].chars)) ?? indices[0])}
                className={`rounded-xl border px-2 py-3 text-sm transition ${round.mode === 'group' && currentZone.zone === zone.zone ? 'border-cinnabar/60 bg-cinnabar/10' : 'border-black/10 hover:border-cinnabar/40 dark:border-white/15'}`}>
                <span className="block font-medium">{zone.name}</span>
                <span className="mt-1 block font-mono text-xs">{[...zone.keys].join(' ').toUpperCase()}</span>
                <span className="mt-1 block text-xs text-ink-2 dark:text-white/50">{indices.reduce((sum, index) => sum + [...groups[index].chars].length, 0)} 字 · 已练 {zoneDone}/{indices.length} 组</span>
              </button>
            )
          })}
        </div>
        <div role="group" aria-label={`${currentZone.name}分组`} className="mt-3 flex flex-wrap gap-2">
          {groups.map((group, index) => group.zone === currentZone.zone && (
            <button
              key={group.chars}
              aria-pressed={round.mode === 'group' && round.group === index}
              onClick={() => startRound('group', index)}
              className={`rounded-xl border px-2 py-3 text-sm transition ${round.mode === 'group' && round.group === index ? 'border-cinnabar/60 bg-cinnabar/10' : 'border-black/10 hover:border-cinnabar/40 dark:border-white/15'}`}
            >
              <span className="block">{groupLabel(group)}</span>
              <span className="mt-1 block text-xs text-ink-2 dark:text-white/50">{[...group.chars].length} 字{learning.completedGroups.includes(group.chars) ? ' · 已练过' : ''}</span>
              <span className="mt-2 block font-zhengkai-roots text-lg tracking-wide">{group.chars}</span>
            </button>
          ))}
        </div>
        <div role="group" aria-label="组内出题顺序" className="mt-3 flex flex-wrap gap-2">
          {([['tutorial', '按教材优先级'], ['random', '组内随机']] as const).map(([order, label]) => (
            <button key={order} className={`btn text-sm ${round.order === order ? '!border-cinnabar/50 !bg-cinnabar/10' : ''}`} aria-pressed={round.order === order} onClick={() => startRound('group', round.group, order)}>{label}</button>
          ))}
        </div>
        <p className="mt-3 text-xs leading-6 text-ink-2 dark:text-white/55">每组先单独复习最多 4 个到期错字，再练本区；复习题标注原所属区，不占用本组字数。按键盘所属区分类，不按汉字首笔猜区。</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn disabled:opacity-40" disabled={!reviewed.length} aria-pressed={round.mode === 'review'} onClick={() => startRound('review')}>
            易错字复习{reviewed.length ? ` · ${Math.min(reviewed.length, ROOT_GROUP_SIZE)} 题` : ''}
          </button>
          <span className="text-sm text-ink-2 dark:text-white/55">待巩固 {pending.length} 字 · 到期复习 {due.length} 字</span>
        </div>
        <details className="mt-3 text-sm text-ink-2 dark:text-white/55">
          <summary className="cursor-pointer">错题池与复习规则</summary>
          <p className="mt-2 leading-6">
            答错或看答案立即记入错题池，同题改正不重复计次。后续连续 3 次首次答对后移出待巩固；
            依次在 1 天、3 天、7 天后安排复习，再答错则重新巩固。易错字复习优先到期、最近答错和错误率高的字，也可提前练习。
          </p>
          <p className="mt-1 leading-6">答题记录和已练分组保存在本机浏览器；中途退出，下次从该组重新开始。旧版记录会保留，新组内所有字都曾完成过才标记已练过；已练过不代表全部掌握。</p>
          {reviewed.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {reviewed.map((ch) => {
                const record = learning.records[ch]
                return (
                  <SearchLink key={ch} className="rounded-xl border border-black/10 px-3 py-2 text-left dark:border-white/15" query={ch} onSearch={onSearch} title={`查看「${ch}」的取码讲解`}>
                    <span className="font-zhengkai-roots text-2xl">{ch}</span>
                    <span className="ml-2 text-xs">{rootZone(tier.rootKeys?.[ch] ?? '')?.name} · 错 {record.errors}/{record.attempts} 次 · {Math.round(record.errors / record.attempts * 100)}%</span>
                    <span className="mt-1 block text-xs">{needsConsolidation(record) ? `连续答对 ${record.streak}/3` : '已巩固'} · {record.dueAt <= now ? '待复习' : '已安排复习'}</span>
                  </SearchLink>
                )
              })}
            </div>
          )}
        </details>
        {!rootProgress.isPersistent() && <p className="mt-3 text-sm text-cinnabar">浏览器暂时无法保存，当前练习仍可继续；关闭页面后本次记录可能丢失。</p>}
      </section>

      {round.chars ? (
        <CodeDrill
          key={round.id}
          roots={roots}
          onSearch={onSearch}
          total={[...round.chars].length}
          draw={draw}
          questionFont="zheng"
          autoAdvanceDefault={false}
          subtitle={`成字字根 · ${round.mode === 'group' ? groupLabel(currentGroup) : '易错字复习'} · ${tier.hint}`}
          questionLabel={(q) => `${round.carry.includes(q.text) ? '错题复习' : '本组练习'} · ${rootZone(tier.rootKeys?.[q.text] ?? '')?.name ?? ''}${tier.rootRanks?.[q.text] ? ` · 教材序位 ${tier.rootRanks[q.text]}/${[...tier.chars].length}` : ''}`}
          mistakeNote="已记入错题池，后续练习会优先复习。"
          options={<span className="text-ink-2 dark:text-white/55">{round.mode === 'group' ? `本组 ${round.base.length} 字＋错字复习 ${round.carry.length} 字` : `易错字复习 ${round.carry.length} 字`} · 共 {[...round.chars].length} 题 · 本轮不重复</span>}
          onAttempt={(q, correct) => { rootProgress.record(q.text, correct); setNow(Date.now()) }}
          onRestart={() => startRound(round.mode)}
          onFinish={(stats) => {
            recordTierRound(tier.id, accuracy(stats), stats.score)
            if (round.mode === 'group') rootProgress.completeGroup(groupChars, round.group)
          }}
          extraActions={
            <>
              <button className="btn" onClick={() => startRound('group', round.mode === 'group' ? nextGroup : resumeGroup)}>
                {round.mode === 'group' ? `下一组：${groupLabel(groups[nextGroup])} →` : '继续分区练习 →'}
              </button>
              {reviewed.length > 0 && round.mode === 'group' && <button className="btn" onClick={() => startRound('review')}>复习易错字 →</button>}
              {completed === groups.length && nextAction}
            </>
          }
        />
      ) : <section className="card p-7 text-center text-ink-2 dark:text-white/55">还没有错题，先从分组练习开始。</section>}
    </div>
  )
}

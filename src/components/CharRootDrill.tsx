import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { PracticeTier, RootInfo } from '../lib/data'
import { accuracy, tierQuestion } from '../lib/practice'
import { needsConsolidation, nextRootGroup, rootGroupRound, rootGroups, rootReviewCandidates, ROOT_GROUP_SIZE, type RootMemory } from '../lib/root-memory'
import { rootProgress, useRootLearning } from '../lib/root-progress'
import { recordTierRound } from '../lib/tier-progress'
import { CodeDrill } from './CodeDrill'

type Mode = 'group' | 'review'

function makeRound(tier: PracticeTier, mode: Mode, group: number, id: number, records: Record<string, RootMemory>, now: number) {
  const plan = rootGroupRound(tier.chars, rootGroups(tier.chars)[group] ?? '', records, now)
  const review = rootReviewCandidates(tier.chars, records, now).slice(0, ROOT_GROUP_SIZE)
  return { mode, group, id, base: mode === 'group' ? plan.base : [], carry: mode === 'group' ? plan.carry : review, chars: mode === 'group' ? plan.chars : review.join('') }
}

interface Props {
  tier: PracticeTier
  roots: Record<string, RootInfo>
  onSearch: (q: string) => void
  nextAction?: ReactNode
}

export function CharRootDrill({ tier, roots, onSearch, nextAction }: Props) {
  const learning = useRootLearning()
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
  const groups = rootGroups(tier.chars)
  // Freeze the question set until a new round starts. Recording a mistake must not change a running round.
  const [round, setRound] = useState(() => makeRound(tier, 'group', Math.min(learning.nextGroup, groups.length - 1), 0, learning.records, now))
  const startRound = useCallback((mode: Mode, group = round.group) => {
    const startedAt = Date.now()
    setNow(startedAt)
    if (mode === 'group') rootProgress.selectGroup(group)
    setRound(makeRound(tier, mode, group, round.id + 1, rootProgress.get().records, startedAt))
  }, [tier, round.group, round.id])
  const draw = useCallback((used: Set<string>) => {
    const remainingCarry = round.carry.filter((ch) => !used.has(ch)).join('')
    return tierQuestion({ ...tier, chars: remainingCarry || round.chars }, used)
  }, [tier, round])

  const reviewed = rootReviewCandidates(tier.chars, learning.records, now)
  const pending = reviewed.filter((ch) => needsConsolidation(learning.records[ch]))
  const due = reviewed.filter((ch) => learning.records[ch].dueAt <= now)
  const completed = groups.filter((group) => learning.completedGroups.includes(group)).length
  const nextGroup = nextRootGroup(groups, learning.completedGroups, round.group)

  return (
    <div className="space-y-5">
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="font-kai text-xl">成字字根 · 分组与记忆</h3>
          <span className="text-sm text-ink-2 dark:text-white/55">{groups.length} 组 × {ROOT_GROUP_SIZE} 字 · 已练 {completed}/{groups.length} 组</span>
        </div>
        <p className="mt-2 text-sm leading-6 text-ink-2 dark:text-white/55">
          固定分组，组内随机。每组 12 个字，开始时先复习最多 4 个到期错字；本组已有的字不重复加入。
        </p>
        <div role="group" aria-label="成字字根分组" className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
          {groups.map((group, index) => (
            <button
              key={group}
              aria-pressed={round.mode === 'group' && round.group === index}
              onClick={() => startRound('group', index)}
              className={`rounded-xl border px-2 py-3 text-sm transition ${round.mode === 'group' && round.group === index ? 'border-cinnabar/60 bg-cinnabar/10' : 'border-black/10 hover:border-cinnabar/40 dark:border-white/15'}`}
            >
              <span className="block">第 {index + 1} 组</span>
              <span className="mt-1 block text-xs text-ink-2 dark:text-white/50">{learning.completedGroups.includes(group) ? '已练过' : `${[...group].length} 字`}</span>
            </button>
          ))}
        </div>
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
          <p className="mt-1 leading-6">答题记录和已练分组保存在本机浏览器；中途退出，下次从该组重新开始。已练过表示完成过整组，不代表全部掌握。</p>
          {reviewed.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {reviewed.map((ch) => {
                const record = learning.records[ch]
                return (
                  <button key={ch} className="rounded-xl border border-black/10 px-3 py-2 text-left dark:border-white/15" onClick={() => onSearch(ch)} title={`查看「${ch}」的取码讲解`}>
                    <span className="font-zhengkai-roots text-2xl">{ch}</span>
                    <span className="ml-2 text-xs">错 {record.errors}/{record.attempts} 次 · {Math.round(record.errors / record.attempts * 100)}%</span>
                    <span className="mt-1 block text-xs">{needsConsolidation(record) ? `连续答对 ${record.streak}/3` : '已巩固'} · {record.dueAt <= now ? '待复习' : '已安排复习'}</span>
                  </button>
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
          subtitle={`成字字根 · ${round.mode === 'group' ? `第 ${round.group + 1}/${groups.length} 组` : '易错字复习'} · ${tier.hint}`}
          questionLabel={(q) => round.carry.includes(q.text) ? '错题复习' : '本组练习'}
          mistakeNote="已记入错题池，后续练习会优先复习。"
          options={<span className="text-ink-2 dark:text-white/55">{round.mode === 'group' ? `本组 ${round.base.length} 字＋错字复习 ${round.carry.length} 字` : `易错字复习 ${round.carry.length} 字`} · 共 {[...round.chars].length} 题 · 本轮不重复</span>}
          onAttempt={(q, correct) => { rootProgress.record(q.text, correct); setNow(Date.now()) }}
          onRestart={() => startRound(round.mode)}
          onFinish={(stats) => {
            recordTierRound(tier.id, accuracy(stats), stats.score)
            if (round.mode === 'group') rootProgress.completeGroup(groups, round.group)
          }}
          extraActions={
            <>
              <button className="btn" onClick={() => startRound('group', round.mode === 'group' ? nextGroup : Math.min(learning.nextGroup, groups.length - 1))}>
                {round.mode === 'group' ? `下一组：第 ${nextGroup + 1} 组 →` : '继续分组练习 →'}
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

import { useCallback, useEffect, useState } from 'react'
import { getTiers, type PracticeTier, type RootInfo } from '../lib/data'
import { accuracy, tierQuestion } from '../lib/practice'
import { recordTierRound, resetTierRecords, useTierRecords } from '../lib/tier-progress'
import { rootProgress } from '../lib/root-progress'
import { CharRootDrill } from './CharRootDrill'
import { CodeDrill } from './CodeDrill'
import { FingerWarmup } from './FingerWarmup'
import { ROOT_CHART } from './RootChartPanel'
import { AppLink } from './AppLink'
import { tierHref } from '../lib/practice-mode'

const ROUND = 10

interface TierDrillProps {
  roots: Record<string, RootInfo>
  onSearch: (q: string) => void
  focusTierId?: 'simple1' | 'simple2'
  nextPractice?: { label: string; href: string; onClick: () => void }
  selectedTierId?: string
  onTierChange?: (id: string) => void
}

/** Reuse the learning route engine for both the route and its two direct beginner entries. */
export function TierDrill({ roots, onSearch, focusTierId, nextPractice, selectedTierId, onTierChange }: TierDrillProps) {
  const [tiers, setTiers] = useState<PracticeTier[] | null>(null)
  const [tierId, setTierId] = useState('')
  const [run, setRun] = useState(0)
  const records = useTierRecords()

  useEffect(() => {
    let alive = true
    getTiers()
      .then((file) => {
        if (!alive) return
        const list = (file.tiers ?? []).filter((item) => !focusTierId || item.id === focusTierId)
        setTiers(list)
        setTierId((id) => (list.some((item) => item.id === id) ? id : list[0]?.id || ''))
      })
      .catch(() => {
        if (alive) setTiers([])
      })
    return () => {
      alive = false
    }
  }, [focusTierId])

  const tier = tiers?.find((t) => t.id === (selectedTierId ?? tierId)) ?? tiers?.[0] ?? null
  const selectTier = (id: string) => {
    setTierId(id)
    setRun((n) => n + 1)
    onTierChange?.(id)
  }
  const draw = useCallback(
    (used: Set<string>) => (tier ? tierQuestion(tier, used) : Promise.resolve(null)),
    [tier],
  )

  if (!tiers) {
    return <section className="card p-10 text-center text-ink-2 dark:text-white/50">加载练习路线…</section>
  }
  if (!tier) {
    return (
      <section className="card p-10 text-center text-cinnabar">
        练习路线数据缺失，请先运行 npm run data 生成 public/data。
      </section>
    )
  }

  const charCount = [...tier.chars].length
  const fullRound = ['simple1', 'keyname'].includes(tier.id)
  const total = fullRound ? charCount : Math.min(ROUND, charCount)
  const idx = tiers.findIndex((t) => t.id === tier.id)
  const next = tiers.length > 1 ? tiers[(idx + 1) % tiers.length] : null
  const record = records[tier.id]
  const step = focusTierId === 'simple1' ? 1 : 2

  return (
    <div className="space-y-5">
      {!focusTierId && <FingerWarmup />}

      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-kai text-xl">{focusTierId ? `${tier.title}练习 · 入门第 ${step} 步` : '练习路线'}</h3>
          <span className="text-xs text-ink-2 dark:text-white/45">
            {focusTierId
              ? `${[...tier.chars].length} 字 · ${record ? `最佳 ${Math.round(record.best * 100)}% · ${record.rounds} 轮` : '未练过'}`
              : '练习路线：键名 → 一级简码 → 成字字根 → 单笔画 → 常用字 500 → 二简 / 识别码 → 1500 字 → 3000 字'}
          </span>
          {!focusTierId && (
            <button className="btn ml-auto !px-2.5 text-xs" onClick={() => {
              resetTierRecords()
              rootProgress.reset()
              setRun((n) => n + 1)
            }}>
              清空进度
            </button>
          )}
        </div>
        {!focusTierId && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {tiers.map((t) => {
              const rec = records[t.id]
              const active = t.id === tier.id
              return (
                <AppLink
                  key={t.id}
                  href={tierHref(t.id)}
                  aria-current={active ? 'page' : undefined}
                  onNavigate={() => selectTier(t.id)}
                  className={`flex flex-col gap-1 rounded-2xl border px-3 py-2 text-left transition ${
                    active
                      ? 'border-cinnabar/60 bg-cinnabar/10'
                      : 'border-black/10 hover:border-cinnabar/40 dark:border-white/15'
                  }`}
                >
                  <span className="flex items-baseline gap-1.5">
                    <span className="text-[11px] text-ink-2/60 dark:text-white/35">阶段 {t.stage}</span>
                    <span className="font-kai text-base">{t.title}</span>
                    <span className="ml-auto text-[11px] text-ink-2/60 dark:text-white/35">{[...t.chars].length} 字</span>
                  </span>
                  <span className="text-[11px] leading-4 text-ink-2/80 dark:text-white/45">{t.hint}</span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    {rec ? `最佳 ${Math.round(rec.best * 100)}% · ${rec.rounds} 轮` : '未练过'}
                  </span>
                </AppLink>
              )
            })}
          </div>
        )}
      </section>

      {tier.id === 'charroot' ? (
        <CharRootDrill
          key={`${tier.id}-${run}`}
          tier={tier}
          roots={roots}
          onSearch={onSearch}
          nextAction={next && <AppLink className="btn" href={tierHref(next.id)} onNavigate={() => selectTier(next.id)}>下一层：{next.title} →</AppLink>}
        />
      ) : <CodeDrill
        key={`${tier.id}-${run}`}
        roots={roots}
        onSearch={onSearch}
        total={total}
        draw={draw}
        subtitle={`${tier.title} · ${focusTierId ? `入门第 ${step} 步` : `阶段 ${tier.stage}`} · ${tier.hint}`}
        options={
          <span className="text-ink-2 dark:text-white/55">
            本层 {charCount} 字 · {fullRound ? `每轮全部 ${total} 题，随机不重复` : `一轮 ${total} 题`} · 可勾选答对自动下一题
          </span>
        }
        chart={tier.chart ?? ROOT_CHART}
        onFinish={(s) => recordTierRound(tier.id, accuracy(s), s.score)}
        extraActions={
          nextPractice ? (
            <AppLink className="btn" href={nextPractice.href} onNavigate={nextPractice.onClick}>下一步：{nextPractice.label} →</AppLink>
          ) : next ? (
            <AppLink
              className="btn"
              href={tierHref(next.id)}
              onNavigate={() => selectTier(next.id)}
            >
              下一层：{next.title} →
            </AppLink>
          ) : null
        }
      />}
    </div>
  )
}

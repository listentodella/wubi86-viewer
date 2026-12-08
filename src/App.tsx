import { AppLink, SearchLink } from './components/AppLink'
import { pageHref } from './lib/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getChar, getMeta, getRoots, getWordCodes, type CharRecord, type DictCode, type Meta, type RootInfo } from './lib/data'
import { history } from './lib/history'
import { CharCard } from './components/CharCard'
import { WordCard } from './components/WordCard'
import { MAX_PLAN_CHARS } from './lib/plan'
import { CodeResults } from './components/CodeResults'
import { HistoryPanel } from './components/HistoryPanel'
import { RootsPage } from './components/RootsPage'
import { ReviewPage } from './components/ReviewPage'
import { PracticePage } from './components/PracticePage'
import { GuidePage } from './components/GuidePage'
import { PICK_DEFAULT, RootPicker, type PickState } from './components/RootPicker'

import { ROOT_FONT_LABEL, nextRootFont, useRootFont } from './lib/root-font'
import { BottomNav, type Page } from './components/BottomNav'
import { isCoarsePointer } from './lib/mobile'
import { readPracticeMode, type PracticeMode } from './lib/practice-mode'

function readLocation(): { page: Page; q: string; practiceMode: PracticeMode; practiceTier: string } {
  const p = location.pathname.replace(/\/+$/, '')
  const page: Page = p === '/roots' ? 'roots' : p === '/review' ? 'review' : p === '/practice' ? 'practice' : p === '/guide' ? 'guide' : 'search'
  const params = new URLSearchParams(location.search)
  return { page, q: params.get('q') ?? '', practiceMode: readPracticeMode(location.search), practiceTier: params.get('tier') ?? 'keyname' }
}

const isCode = (q: string) => /^[a-z]{1,4}$/i.test(q)
const hanOnly = (q: string) => [...q].filter((c) => /\p{Script=Han}|〇/u.test(c)).join('')
const historyKey = (q: string) => (isCode(q) ? q.toLowerCase() : hanOnly(q))

interface SearchResult {
  q: string
  kind: 'code' | 'han' | 'none'
  word?: { text: string; codes: DictCode[]; recs: (CharRecord | null)[] }
  chars: { ch: string; rec: CharRecord | null }[]
}

function CharCardLoader({ ch, roots, onSearch }: { ch: string; roots: Record<string, RootInfo>; onSearch: (q: string) => void }) {
  const [rec, setRec] = useState<CharRecord | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    getChar(ch).then((r) => alive && setRec(r))
    return () => {
      alive = false
    }
  }, [ch])
  if (rec === undefined) return null
  return <CharCard ch={ch} rec={rec} roots={roots} onSearch={onSearch} />
}

const EXAMPLES = ['胜', '国', '露', '我', '鹏', '五笔', '学习', '中华人民共和国', 'etgg', 'ggtt']

export default function App() {
  const [loc, setLoc] = useState(readLocation)
  const [input, setInput] = useState(loc.q)
  const [roots, setRoots] = useState<Record<string, RootInfo> | null>(null)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [result, setResult] = useState<SearchResult | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  /** 反查面板的状态放在这里，去查例字再回来时键位和所选字根都还在。 */
  const [pick, setPick] = useState<PickState>(PICK_DEFAULT)
  /** 当前这屏是从反查里点进来的，给一个「返回字根反查」。 */
  const [fromPick, setFromPick] = useState(false)
  const { mode: rootFont, setMode: setRootFont } = useRootFont()
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const composing = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    getRoots().then(setRoots)
    getMeta().then(setMeta)
    const onPop = () => {
      const l = readLocation()
      setLoc(l)
      setInput(l.q)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const navigate = useCallback((page: Page, q: string, replace = false, practiceMode: PracticeMode = 'simple1', practiceTier = 'keyname') => {
    const url = pageHref(page, q, practiceMode, practiceTier === 'keyname' ? '' : practiceTier)
    if (url !== location.pathname + location.search || location.hash) {
      if (replace) window.history.replaceState(null, '', url)
      else window.history.pushState(null, '', url)
    }
    setLoc({ page, q, practiceMode, practiceTier })
  }, [])

  const search = useCallback(
    (q: string) => {
      setInput(q)
      navigate('search', q.trim())
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [navigate],
  )

  const q = loc.page === 'search' ? loc.q.trim() : ''
  useEffect(() => {
    let alive = true
    if (!q) {
      setResult(null)
      return
    }
    ;(async (): Promise<SearchResult> => {
      if (isCode(q)) return { q, kind: 'code', chars: [] }
      const han = hanOnly(q)
      if (!han) return { q, kind: 'none', chars: [] }
      const list = [...han].slice(0, MAX_PLAN_CHARS)
      const all = [...new Set(list)]
      const uniq = all.slice(0, 16)
      const recs = new Map(await Promise.all(all.map(async (ch) => [ch, await getChar(ch)] as const)))
      let word: SearchResult['word']
      if (list.length > 1) {
        word = { text: list.join(''), codes: await getWordCodes(list.join('')), recs: list.map((c) => recs.get(c) ?? null) }
      }
      return { q, kind: 'han', word, chars: uniq.map((ch) => ({ ch, rec: recs.get(ch) ?? null })) }
    })().then((r) => alive && setResult(r))
    return () => {
      alive = false
    }
  }, [q])

  // record settled queries into history
  useEffect(() => {
    if (!result || result.kind === 'none') return
    const t = window.setTimeout(() => history.record(historyKey(result.q)), 1500)
    return () => window.clearTimeout(t)
  }, [result])

  const onInput = (v: string) => {
    setInput(v)
    setFromPick(false)
    if (!composing.current) navigate('search', v.trim(), true)
  }

  /** 从反查里点例字：记住来路，详情页顶上给一个返回入口。 */
  const openFromPick = (ch: string) => {
    search(ch)
    setFromPick(true)
  }

  /** 面板要等这一屏渲染完才在 DOM 里，轮询几帧再滚过去。 */
  const scrollToPicker = () => {
    let tries = 0
    const tick = () => {
      const el = document.getElementById('root-picker')
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        return
      }
      if (++tries < 20) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }

  const backToPick = () => {
    setFromPick(false)
    setInput('')
    navigate('search', '')
    scrollToPicker()
  }

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const pages = [
    ['search', '查询'],
    ['roots', '字根表'],
    ['guide', '教程'],
    ['review', '复习'],
    ['practice', '练习'],
  ] as const

  return (
    <div
      className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 pb-20 sm:px-6 sm:pb-0"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <header className="flex flex-wrap items-center gap-3 py-5">
        <SearchLink query={''} onSearch={search} className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-cinnabar font-kai text-2xl text-white shadow-md shadow-cinnabar/30">
            五
          </span>
          <span className="text-left leading-tight">
            <span className="block font-kai text-xl">五笔字根图解</span>
            <span className="block text-[11px] tracking-wider text-ink-2 dark:text-white/45">86 版 · 微软五笔词库</span>
          </span>
        </SearchLink>
        <nav className="ml-auto hidden items-center gap-1 text-sm sm:flex">
          {pages.map(([p, label]) => (
            <AppLink
              key={p}
              href={pageHref(p, p === 'search' ? input.trim() : '')}
              onNavigate={() => navigate(p, p === 'search' ? input.trim() : '')}
              aria-current={loc.page === p ? 'page' : undefined}
              className={`rounded-full px-3 py-1.5 transition ${
                loc.page === p ? 'bg-ink text-paper dark:bg-white dark:text-black' : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              {label}
            </AppLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:ml-0">
          <button
            className="btn !px-2.5"
            onClick={() => setRootFont(nextRootFont(rootFont))}
            title={`切换字根字形（现在是${ROOT_FONT_LABEL[rootFont]}，点一下换另一种）`}
          >
            字形<span className="hidden sm:inline">：{ROOT_FONT_LABEL[rootFont]}</span>
          </button>
          <button className="btn !px-2.5" onClick={() => setHistoryOpen(true)} title="查询记录">
            🕘<span className="hidden sm:inline">记录</span>
          </button>
          <button className="btn !px-2.5" onClick={toggleTheme} title="切换明暗">
            {dark ? '☀' : '☾'}
          </button>
          <a className="btn !px-2.5" href={REPO_URL} target="_blank" rel="noreferrer" title="GitHub 源代码" aria-label="GitHub">
            <GitHubIcon className="h-[1.1em] w-[1.1em]" />
          </a>
        </div>
      </header>

      <main className="flex-1 pb-8">
        {loc.page === 'search' && (
          <>
            <div className={`transition-all ${q ? 'pt-2' : 'pt-[10vh]'}`}>
              {!q && (
                <div className="mb-8 text-center">
                  <h1 className="font-kai text-4xl sm:text-5xl">一字一拆，看懂五笔</h1>
                  <p className="mt-3 text-ink-2 dark:text-white/55">
                    输入汉字、词语或五笔编码，田字格高亮每个字根，并自动讲解取码规则。
                  </p>
                </div>
              )}
              <div className="relative mx-auto max-w-2xl">
                <input
                  ref={inputRef}
                  autoFocus={!isCoarsePointer()}
                  value={input}
                  onChange={(e) => onInput(e.target.value)}
                  onCompositionStart={() => (composing.current = true)}
                  onCompositionEnd={(e) => {
                    composing.current = false
                    onInput(e.currentTarget.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && input.trim() && historyKey(input.trim())) history.record(historyKey(input.trim()))
                    if (e.key === 'Escape') onInput('')
                  }}
                  placeholder="输入汉字 / 词语 / 编码，如：胜、五笔、etgg"
                  className="w-full rounded-2xl border border-black/10 bg-white/90 py-4 pl-5 pr-12 text-xl shadow-[0_8px_30px_rgba(60,40,20,0.08)] outline-none transition placeholder:text-ink-2/40 focus:border-cinnabar/50 focus:ring-4 focus:ring-cinnabar/10 dark:border-white/10 dark:bg-white/5 dark:placeholder:text-white/25"
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  enterKeyHint="search"
                />
                {input && (
                  <button
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-ink-2/50 hover:text-cinnabar dark:text-white/40"
                    onClick={() => {
                      onInput('')
                      inputRef.current?.focus()
                    }}
                    aria-label="清空"
                  >
                    ✕
                  </button>
                )}
              </div>
              {!q && (
                <div className="mx-auto mt-5 flex max-w-2xl flex-wrap justify-center gap-2">
                  {EXAMPLES.map((e) => (
                    <SearchLink key={e} className="btn text-sm" query={e} onSearch={search}>
                      <span className={isCode(e) ? 'font-mono' : 'font-kai text-base'}>{e}</span>
                    </SearchLink>
                  ))}
                </div>
              )}
            </div>

            {!q && <RootPicker roots={roots} state={pick} onState={setPick} onPickChar={openFromPick} />}

            <div className="mt-8 space-y-5">
              {q && fromPick && (
                <div className="mx-auto max-w-2xl">
                  <button className="btn text-sm" onClick={backToPick}>
                    ← 返回字根反查
                  </button>
                </div>
              )}
              {q && !roots && <p className="text-center text-ink-2">加载字根数据…</p>}
              {roots && result && result.q === q && (
                <>
                  {result.kind === 'code' && (
                    <CodeResults
                      code={q.toLowerCase()}
                      roots={roots}
                      onSearch={search}
                      renderChar={(ch) => <CharCardLoader ch={ch} roots={roots} onSearch={search} />}
                    />
                  )}
                  {result.kind === 'none' && (
                    <p className="text-center text-ink-2 dark:text-white/50">
                      请输入汉字，或 1～4 位五笔编码（a～y，z 为万能键）。
                    </p>
                  )}
                  {result.word && (
                    <WordCard word={result.word.text} codes={result.word.codes} recs={result.word.recs} onSearch={search} />
                  )}
                  {result.chars.map(({ ch, rec }) => (
                    <CharCard key={ch} ch={ch} rec={rec} roots={roots} onSearch={search} />
                  ))}
                </>
              )}
            </div>
          </>
        )}
        {loc.page === 'roots' && roots && <RootsPage roots={roots} onSearch={search} />}
        {loc.page === 'review' && roots && <ReviewPage roots={roots} onSearch={search} />}
        {loc.page === 'guide' && (
          <GuidePage
            onPractice={(mode) => {
              navigate('practice', '', false, mode)
              window.scrollTo({ top: 0 })
            }}
            onRoots={() => {
              navigate('roots', '')
              window.scrollTo({ top: 0 })
            }}
          />
        )}
        {loc.page === 'practice' && (
          <PracticePage
            roots={roots ?? {}}
            onSearch={search}
            mode={loc.practiceMode}
            tierId={loc.practiceTier}
            onTierChange={(tier) => navigate('practice', '', false, 'tier', tier)}
            onModeChange={(mode) => navigate('practice', '', false, mode)}
            onGuide={() => {
              navigate('guide', '')
              window.scrollTo({ top: 0 })
            }}
          />
        )}
      </main>

      <footer className="border-t border-black/5 py-4 text-center text-xs text-ink-2/70 dark:border-white/10 dark:text-white/35">
        <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span
            title={
              meta
                ? `收录 ${meta.chars.toLocaleString()} 字、${meta.words.toLocaleString()} 词；字根拆解 ${meta.decomposed.toLocaleString()} 字，笔画 ${meta.strokes.toLocaleString()} 字`
                : undefined
            }
          >
            数据：微软五笔 ·{' '}
            <a className={FOOT_LINK} href="https://github.com/sdcb/search-wubi" target="_blank" rel="noreferrer">
              search-wubi
            </a>{' '}
            ·{' '}
            <a className={FOOT_LINK} href="https://github.com/skishore/makemeahanzi" target="_blank" rel="noreferrer">
              Make Me a Hanzi
            </a>
          </span>
          <span aria-hidden>|</span>
          <a className={`inline-flex items-center gap-1 ${FOOT_LINK}`} href={REPO_URL} target="_blank" rel="noreferrer">
            <GitHubIcon className="h-3.5 w-3.5" />
            GitHub
          </a>
          <span aria-hidden>·</span>
          <a className={FOOT_LINK} href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer">
            AGPL-3.0
          </a>
        </p>
      </footer>

      <HistoryPanel
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSearch={search}
        onReview={() => {
          setHistoryOpen(false)
          navigate('review', '')
        }}
      />

      <BottomNav page={loc.page} searchQuery={input.trim()} onNavigate={(p) => navigate(p, p === 'search' ? input.trim() : '')} />
    </div>
  )
}

const REPO_URL = 'https://github.com/listentodella/wubi86-viewer'
const FOOT_LINK = 'transition hover:text-ink dark:hover:text-white/80'

function GitHubIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

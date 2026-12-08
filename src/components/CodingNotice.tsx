/** An exception hint before answering; the precise mapping is revealed with the answer. */
export function CodingNotice({ note, detailed = false }: { note?: string; detailed?: boolean }) {
  if (!note) return null
  return (
    <aside aria-label="特殊取码提示" className="rounded-xl border border-amber-500/40 bg-amber-50 px-3 py-2.5 text-left text-sm leading-6 text-amber-950 dark:bg-amber-400/10 dark:text-amber-100">
      <div className="flex flex-wrap items-center gap-x-2">
        <strong><span aria-hidden="true">⚠ </span>特殊取码</strong>
        <span>86 取码顺序与现代笔顺不同</span>
      </div>
      {detailed
        ? <><p className="mt-1">{note}</p><p className="mt-1 text-xs">书写按现代笔顺；输入按 86 取码。可分别播放「书写笔顺」和「取码演示」对照。</p></>
        : <p className="mt-1 text-xs">作答后可对照两种演示，不必改变日常书写顺序。</p>}
    </aside>
  )
}

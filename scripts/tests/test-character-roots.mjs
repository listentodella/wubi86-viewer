import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { buildParts, explainChar } from '../../src/lib/explain.ts'
import { charQuestion, tierQuestion } from '../../src/lib/practice.ts'
import { PRACTICE_CHARACTER_ROOTS, TUTORIAL_ROOT_ENTRIES, TUTORIAL_ROOT_ANSWERS, TUTORIAL_ROOT_RANKS } from '../lib/character-roots.mjs'

const read = (path) => JSON.parse(readFileSync(new URL(`../../public/data/${path}`, import.meta.url), 'utf8'))
const record = (ch) => read(`c/${(ch.codePointAt(0) >> 4).toString(16)}.json`)[ch]
const roots = read('roots.json')
const tier = read('tiers.json').tiers.find((t) => t.id === 'charroot')
const originalFetch = globalThis.fetch
globalThis.fetch = async (url) => new Response(JSON.stringify(read(String(url).replace(/^\/data\//, '').split('?')[0])), { headers: { 'content-type': 'application/json' } })
test.after(() => { globalThis.fetch = originalFetch })

test('完整保留晓览99字及原表字频顺序，恢复教材偏旁，排除表外字', () => {
  const columns = ['了上也用方小心三文十手', '力二门由几西己四五马儿', '干车士八早石六九七广古',
    '止巴雨耳米刀丁乃厂川贝', '辛甲竹寸虫羽尸曰夕斤戈', '卜弓犬巳匕廿皿囗臼弋孑',
    '氵豕艹钅亻扌辶忄宀阝廴', '讠彳戋廾刂厶匚冫彡疒灬', '攵彐巛夂卩勹凵冖冂亠丬']
  assert.equal(new Set(tier.chars).size, 99)
  assert.equal(tier.chars, columns.join(''))
  assert.equal(tier.chars, PRACTICE_CHARACTER_ROOTS)
  assert.deepEqual(tier.answerCodes, TUTORIAL_ROOT_ANSWERS)
  assert.deepEqual(tier.rootRanks, TUTORIAL_ROOT_RANKS)
  for (const [index, ch] of [...tier.chars].entries()) assert.equal(tier.rootRanks[ch], index + 1)
  for (const ch of '氵扌宀忄') {
    assert(tier.chars.includes(ch), ch)
    assert(!explainChar(ch, record(ch), roots).summary.some((s) => s.includes('不纳入')), ch)
  }
  for (const ch of '虍幺乂馬車門貝') assert(!tier.chars.includes(ch), ch)
  for (const ch of '虍幺乂') assert(record(ch), `${ch} still available in reference`)
  const source = new Map(readFileSync(new URL('../../data-src/data-chars.tsv', import.meta.url), 'utf8').split('\n').slice(1).map((line) => { const f = line.split('\t'); return [f[1], f] }))
  for (const ch of tier.chars) assert.equal(source.get(ch)[3], ch, `${ch} simplified`)
})

test('教材候选序号与字母编码分开保存，原表图片可核对完整99字', async () => {
  for (const [ch, rank] of [['寸', 2], ['巳', 2], ['皿', 2], ['囗', 3], ['阝', 3], ['讠', 2], ['卩', 2], ['凵', 4]]) {
    const entry = TUTORIAL_ROOT_ENTRIES.find((e) => e.char === ch)
    assert.equal(entry.candidate, rank, ch)
    const q = await tierQuestion({ ...tier, chars: ch }, new Set())
    assert.equal(q.code, entry.code)
    assert.match(q.code, /^[a-y]{3,4}$/)
  }
  const image = readFileSync(new URL(`../../public${tier.chart.src}`, import.meta.url))
  assert.equal(image.readUInt32BE(16), tier.chart.width)
  assert.equal(image.readUInt32BE(20), tier.chart.height)
  assert.match(tier.chart.caption, /晓览.*第 14 页/)
  assert.match(tier.chart.alt, /99/)
})

test('每题按86全码作答；完整题库的编码、笔画名、动画高亮逐项相符', async () => {
  for (const ch of tier.chars) {
    const rec = record(ch)
    const q = await tierQuestion({ ...tier, chars: ch }, new Set())
    assert.equal(q.code, rec.full, ch)
    const parts = buildParts(rec, roots)
    assert.equal(parts.map((p) => p.letter).join(''), q.code, ch)
    for (const p of parts.slice(1)) {
      assert.equal(p.kind, 'stroke', ch)
      assert.equal(p.strokes.length, 1, ch)
      const index = p.strokes[0], type = Number(rec.ss[index])
      assert(index >= 0 && index < rec.s.length, ch)
      assert.equal(p.letter, ' ghtyn'[type], `${ch} ${p.label}`)
      assert(p.label.endsWith(`·${['', '横', '竖', '撇', '点', '折'][type]}`), ch)
    }
  }
  assert.equal((await tierQuestion({ ...tier, chars: '方' }, new Set())).code, 'yygn', 'do not replace full code with YY')
})

test('止等六字的取码映射保持现代书写笔顺不变，并给出明确例外说明', () => {
  const cases = [
    ['止', 'hhhg', '2121', [0, 2, 3]], ['方', 'yygn', '4153', [0, 1, 2]],
    ['力', 'ltn', '53', [1, 0]], ['乃', 'etn', '53', [1, 0]],
    ['戈', 'agnt', '1534', [0, 1, 2]], ['戋', 'gggt', '11534', [0, 1, 3]],
  ]
  for (const [ch, code, ss, indices] of cases) {
    const rec = record(ch), ex = explainChar(ch, rec, roots)
    assert.equal(ex.full, code)
    assert.equal(rec.ss, ss)
    assert.deepEqual(ex.parts.slice(1).flatMap((p) => p.strokes), indices)
    assert(ex.summary.some((line) => line.startsWith('取码提示：') && line.includes('现代')))
    const paths = JSON.parse(readFileSync(new URL(`../../data-src/hanzi-writer-data/${ch}.json`, import.meta.url), 'utf8')).strokes
    assert.deepEqual(rec.s, paths, `${ch}: never reorder handwriting to fit Wubi`)
  }
  assert.equal(buildParts(record('止'), roots)[2].label, '取码次笔·竖')
})

test('虍按虎头前四笔H、七A、折杂合识别码V拆分，三键都有有效讲解和高亮', () => {
  const rec = record('虍'), ex = explainChar('虍', rec, roots)
  assert.equal(rec.t, 0)
  assert.equal(rec.q, 'source')
  assert.equal(ex.full, 'hav')
  assert.deepEqual(ex.parts.map(({ letter, kind, strokes, color }) => ({ letter, kind, strokes, color })), [
    { letter: 'h', kind: 'root', strokes: [0, 1, 2, 3], color: 0 },
    { letter: 'a', kind: 'root', strokes: [4, 5], color: 1 },
    { letter: 'v', kind: 'id', strokes: [5], color: 4 },
  ])
  assert.equal(ex.parts[0].label, '虎头前四笔')
  assert.equal(ex.parts[1].label, '七')
  assert.equal(ex.parts[2].label, '识别码 53')
  assert.deepEqual(ex.strokeColor, [0, 0, 0, 0, 1, 1])
  assert(ex.summary.some((s) => s.includes('偏旁部件')))
  assert(ex.summary.some((s) => s.includes('折') && s.includes('杂合') && s.includes('53') && s.includes('V')))
  assert(!ex.summary.some((s) => s.includes('本身就是一个成字字根')))
  assert(!ex.parts.some((p) => p.kind === 'pad'))
  assert(!tier.chars.includes('虍'))
})

test('特殊取码提示覆盖含忄在内的七个教材例外，普通字和简码题不误报', async () => {
  const marked = []
  for (const ch of tier.chars) {
    const q = await tierQuestion({ ...tier, chars: ch }, new Set())
    if (q.codingNote) marked.push(ch)
    assert.equal(q.codingNote, record(ch).rootCoding?.note, ch)
  }
  assert.deepEqual(new Set(marked), new Set('止方力乃戈戋忄'))
  assert((await charQuestion('止')).codingNote)
  assert.equal((await charQuestion('五')).codingNote, undefined)
  const shorthand = await tierQuestion({ ...tier, chars: '方', codeLen: 2, answerCodes: { 方: 'yy' } }, new Set())
  assert.equal(shorthand.codingNote, undefined)
})

test('虍的查询和动画使用虎的前六笔，保留虎字头比例', () => {
  const tiger = JSON.parse(readFileSync(new URL('../../data-src/hanzi-writer-data/虎.json', import.meta.url), 'utf8'))
  const rec = record('虍')
  assert.deepEqual(rec.s, tiger.strokes.slice(0, 6))
  assert.equal(rec.ss, '215315')
  assert.match(rec.shapeNote, /虎.*前六笔/)
  assert.deepEqual(record('虎').s, tiger.strokes)
})

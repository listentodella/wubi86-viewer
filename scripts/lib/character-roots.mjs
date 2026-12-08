import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Transcribed from 晓览, printed p.14: read each column top to bottom, then left to right.
// Component forms such as 氵、扌、忄 are explicitly included in the printed 99-entry table.
const tutorial = JSON.parse(readFileSync(new URL('../../data-src/tutorial-character-roots.json', import.meta.url), 'utf8'))
export const TUTORIAL_ROOT_SOURCE = tutorial.source
export const TUTORIAL_ROOT_ENTRIES = tutorial.columns.flat().map(([char, printed], index) => {
  const match = printed.match(/^([a-y]{3,4})([2-9])?$/)
  assert(match && [...char].length === 1, `Invalid tutorial character root: ${char} ${printed}`)
  return { char, code: match[1], candidate: Number(match[2] ?? 1), rank: index + 1 }
})
assert.equal(TUTORIAL_ROOT_ENTRIES.length, 99)
assert.equal(new Set(TUTORIAL_ROOT_ENTRIES.map((entry) => entry.char)).size, 99)
export const PRACTICE_CHARACTER_ROOTS = TUTORIAL_ROOT_ENTRIES.map((entry) => entry.char).join('')
export const TUTORIAL_ROOT_ANSWERS = Object.fromEntries(TUTORIAL_ROOT_ENTRIES.map(({ char, code }) => [char, code]))
export const TUTORIAL_ROOT_RANKS = Object.fromEntries(TUTORIAL_ROOT_ENTRIES.map(({ char, rank }) => [char, rank]))

export const COMPONENT_ROOTS = new Set('囗彳攵厶匚讠巛冂勹廾冫卄罒爫廴覀艹凵卩阝㔾彡虍氵刂忄灬宀辶冖钅扌夂丬丷疒彐亻亠匸氺朩䒑镸龶龵癶釒糹訁')

// Indices into the unchanged modern stroke animation. Wubi86 takes these
// strokes in its coding order, which differs from modern handwriting order.
// Verified against data-wubi-v86.tsv and the Hanzi Writer stroke paths.
export const ROOT_CODING_OVERRIDES = {
  止: { take: [0, 2, 3], note: '86 五笔取竖、竖、横，对应书写第 1、3、4 笔；现代笔顺是竖、横、竖、横。第二个取码笔画是竖 H，不是书写第 2 笔的横 G。' },
  方: { take: [0, 1, 2], note: '86 五笔取点、横、折，对应书写第 1、2、3 笔；现代书写最后一笔是撇，但取码末笔按折 N，因此全码是 YYGN。' },
  力: { take: [1, 0], note: '86 五笔取撇、折；现代书写先折后撇。按 L 报户口后输入 TN，全码 LTN，只有两笔，不再重复取末笔。' },
  乃: { take: [1, 0], note: '86 五笔取撇、折；现代书写先折后撇。按 E 报户口后输入 TN，全码 ETN，只有两笔，不再重复取末笔。' },
  戈: { take: [0, 1, 2], note: '86 五笔取横、折、撇，对应书写第 1、2、3 笔；取码末笔按撇 T，不取现代书写最后一点，全码 AGNT。' },
  戋: { take: [0, 1, 3], note: '86 五笔取横、横、撇，对应书写第 1、2、4 笔；取码末笔按撇 T，不取现代书写最后一点，全码 GGGT。' },
  忄: { take: [0, 2, 1], note: '86 五笔取点、竖、点，对应书写第 1、3、2 笔；现代笔顺是点、点、竖。该偏旁在晓览原书的成字字根表中。' },
}

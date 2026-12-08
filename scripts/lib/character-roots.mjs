// An explicit beginner syllabus, not the source dictionary's broad char_unit flag.
// That flag also includes component shapes such as 虍、氵、扌、宀.
// Keep these shapes in the reference data, but do not ask beginners to type them
// as independent characters. Font coverage and simplified-form checks still apply.
export const PRACTICE_CHARACTER_ROOTS = '五戋二十士干雨寸三石古厂犬西丁七戈弋廿上止卜早虫曰川力车四甲皿由几贝竹手斤用乃豕八儿夕乂方文广门六辛小米心己羽尸巳了也耳孑九刀臼马巴弓匕幺'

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
  忄: { take: [0, 2, 1], note: '86 五笔取点、竖、点，对应书写第 1、3、2 笔；现代笔顺是点、点、竖。该偏旁不纳入入门成字字根练习。' },
}

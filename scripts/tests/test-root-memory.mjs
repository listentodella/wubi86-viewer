import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  emptyRootLearning, migrateRootGroups, needsConsolidation, nextRootGroup, parseRootLearning,
  rootGroupRound, rootGroups, rootReviewCandidates, rootZone, ROOT_ZONES, updateRootMemory,
} from '../../src/lib/root-memory.ts'
import { KEYS } from '../../src/lib/keys.ts'

const tier = JSON.parse(readFileSync(new URL('../../public/data/tiers.json', import.meta.url), 'utf8')).tiers.find((t) => t.id === 'charroot')
const zonedGroups = rootGroups(tier.chars, tier.rootKeys)
const groups = zonedGroups.map((group) => group.chars)
const NOW = 1_800_000_000_000
const DAY = 86_400_000
const wrong = (when = NOW) => updateRootMemory(undefined, false, when)

test('99个教材成字字根按五区分10小组，各组不跨区、最多12字且完整覆盖', () => {
  assert.equal(groups.length, 10)
  assert.deepEqual(groups.map((group) => [...group].length), [11, 11, 9, 9, 9, 8, 10, 9, 12, 11])
  assert.deepEqual(new Set(groups.join('')), new Set(tier.chars))
  assert.equal(new Set(groups.join('')).size, 99)
  assert.deepEqual(rootGroups(tier.chars, tier.rootKeys), zonedGroups)
  for (const group of zonedGroups) for (const ch of group.chars) assert.equal(rootZone(tier.rootKeys[ch]).zone, group.zone)
  assert.deepEqual(ROOT_ZONES.map((zone) => zonedGroups.filter((group) => group.zone === zone.zone).reduce((n, group) => n + [...group.chars].length, 0)), [22, 18, 17, 19, 23])
  const font = new Set(JSON.parse(readFileSync(new URL('../../public/fonts/zhengkai-roots.json', import.meta.url), 'utf8')).chars)
  for (const ch of groups.join('')) assert(font.has(ch), ch)
  for (const ch of '釒貝馬車糹門訁匸氺朩䒑镸龶龵癶') assert(!tier.chars.includes(ch), ch)
})

test('按所在键分区，各区所有分组连续保留教材字频优先级', () => {
  const source = new Map(readFileSync(new URL('../../data-src/data-wubi-v86.tsv', import.meta.url), 'utf8').split('\n').slice(1).filter(Boolean).map((line) => line.split('\t').slice(0, 2)))
  for (const ch of tier.chars) assert.equal(tier.rootKeys[ch], source.get(ch)[0], ch)
  for (const zone of ROOT_ZONES) {
    for (const key of zone.keys) assert.equal(KEYS[key].zone, zone.zone)
    const chars = zonedGroups.filter((group) => group.zone === zone.zone).flatMap((group) => [...group.chars])
    const positions = chars.map((ch) => tier.rootRanks[ch])
    assert.deepEqual(positions, positions.toSorted((a, b) => a - b))
    assert.deepEqual(chars, [...tier.chars].filter((ch) => zone.keys.includes(tier.rootKeys[ch])))
  }
  assert.equal(rootZone(tier.rootKeys['力']).name, '竖区')
  assert.equal(rootZone(tier.rootKeys['心']).name, '折区')
  assert.equal(rootZone(tier.rootKeys['小']).name, '点区')
  assert.equal(groups[0], '三十二西五干士石七古雨')
})

test('键位数据缺失时不悄悄漏字或恢复混区，重复字只计一次', () => {
  assert.deepEqual(rootGroups(tier.chars, {}), [])
  assert.deepEqual(rootGroups(tier.chars, { ...tier.rootKeys, '力': 'z' }), [])
  assert.deepEqual(rootGroups(tier.chars + tier.chars, tier.rootKeys), zonedGroups)
  assert.equal(rootZone(''), undefined)
})

test('保留本组全部字，最多额外带4个错字且不重复', () => {
  const first = rootGroupRound(tier.chars, groups[0], {}, NOW)
  assert.equal(first.base.length, groups[0].length)
  assert.equal(first.carry.length, 0)
  const records = Object.fromEntries([...groups[0]].slice(0, 6).map((ch) => [ch, wrong()]))
  const next = rootGroupRound(tier.chars, groups[1], records, NOW)
  assert.equal(next.base.length, groups[1].length)
  assert.equal(next.carry.length, 4)
  assert.equal(new Set(next.chars).size, groups[1].length + 4)
  assert([...groups[1]].every((ch) => next.chars.includes(ch)))
  assert(next.carry.every((ch) => records[ch]?.errors === 1))
  assert.equal(rootReviewCandidates(tier.chars, records, NOW).length, 6, '未带入的错字仍留在池中')
  const replay = rootGroupRound(tier.chars, groups[0], records, NOW)
  assert.equal(replay.carry.length, 0, '本组错字不重复带入')
  assert.equal([...replay.chars].length, groups[0].length)
})

test('只有错过的字进入错题池；错误率高的优先，不混入其他题库的字', () => {
  const [high, low, correct] = [...groups[0]]
  const records = {
    [high]: { ...wrong(), attempts: 10, errors: 8 },
    [low]: { ...wrong(), attempts: 10, errors: 1 },
    [correct]: updateRootMemory(undefined, true, NOW),
    '馬': wrong(),
  }
  assert.deepEqual(rootReviewCandidates(tier.chars, records, NOW), [high, low])
})

test('错字首次独立答对后隔1天、3天、7天复习，三连对移出待巩固', () => {
  let record = wrong()
  assert(needsConsolidation(record))
  for (const [streak, days] of [[1, 1], [2, 3], [3, 7]]) {
    record = updateRootMemory(record, true, record.dueAt)
    assert.equal(record.streak, streak)
    assert.equal(record.dueAt - record.lastSeen, days * DAY)
    assert.equal(needsConsolidation(record), streak < 3)
  }
  const failedAgain = updateRootMemory(record, false, record.dueAt)
  assert.equal(failedAgain.streak, 0)
  assert.equal(failedAgain.errors, 2)
  assert.equal(failedAgain.dueAt, failedAgain.lastSeen)
  assert(needsConsolidation(failedAgain))
})

test('未到期错字不自动带入，允许主动提前复习；已巩固的到期后也会再出现', () => {
  const [ch] = [...groups[0]]
  const record = updateRootMemory(wrong(), true, NOW)
  const records = { [ch]: record }
  assert.deepEqual(rootGroupRound(tier.chars, groups[1], records, NOW).carry, [])
  assert.deepEqual(rootReviewCandidates(tier.chars, records, NOW), [ch])
  assert.deepEqual(rootGroupRound(tier.chars, groups[1], records, NOW + DAY).carry, [ch])
  records[ch] = { ...record, attempts: 4, streak: 3, dueAt: NOW + 7 * DAY }
  assert.deepEqual(rootReviewCandidates(tier.chars, records, NOW, true), [])
  assert.deepEqual(rootReviewCandidates(tier.chars, records, NOW + 7 * DAY, true), [ch])
})

test('到期优先于未到期，最近再次出错优先于已经连续答对的字', () => {
  const [due, future, failed] = [...groups[0]]
  const records = {
    [due]: { ...wrong(), attempts: 20, errors: 1, streak: 1 },
    [future]: { ...wrong(), attempts: 10, errors: 9, dueAt: NOW + DAY },
    [failed]: { ...wrong(), attempts: 10, errors: 1 },
  }
  assert.deepEqual(rootReviewCandidates(tier.chars, records, NOW), [failed, due, future])
})

test('完整覆盖所有区，即使有错题也不占用本组字数', () => {
  const records = {}
  const covered = new Set()
  for (const group of groups) {
    const round = rootGroupRound(tier.chars, group, records, NOW)
    assert.equal(round.base.length, [...group].length)
    assert(round.carry.length <= 4)
    assert.equal(new Set(round.chars).size, [...round.chars].length)
    for (const ch of round.base) {
      covered.add(ch)
      records[ch] = wrong()
    }
  }
  assert.deepEqual(covered, new Set(tier.chars))
})

test('下一组先沿当前区继续再进入下一区；最后一组后找回未练组或重新开始', () => {
  assert.equal(nextRootGroup(groups, [groups[0]], 0), 1)
  assert.equal(nextRootGroup(groups, [groups[0], groups[1]], 0), 2)
  assert.equal(nextRootGroup(groups, groups.filter((_, i) => i !== 3), groups.length - 1), 3)
  assert.equal(nextRootGroup(groups, groups, groups.length - 1), 0)
})

test('旧版九组迁移保留逐字错题、复习时间；按完整覆盖迁移新分组且只迁移一次', () => {
  const legacy = []
  for (let i = 0; i < tier.chars.length; i += 12) legacy.push(tier.chars.slice(i, i + 12))
  const parsed = parseRootLearning(JSON.stringify({ version: 1, records: { '用': wrong() }, completedGroups: legacy.slice(0, 4), nextGroup: 4 }))
  assert.equal(parsed.grouping, 'legacy')
  const migrated = migrateRootGroups(parsed, groups)
  assert.deepEqual(migrated.records, parsed.records)
  const covered = new Set(legacy.slice(0, 4).join(''))
  assert.deepEqual(migrated.completedGroups, groups.filter((group) => [...group].every((ch) => covered.has(ch))))
  assert.equal(migrated.nextGroup, groups.findIndex((group) => !migrated.completedGroups.includes(group)))
  assert.equal(migrateRootGroups(migrated, groups), migrated)
  assert.deepEqual(parseRootLearning(JSON.stringify(migrated)), migrated)
  const allDone = migrateRootGroups({ ...parsed, completedGroups: legacy }, groups)
  assert.deepEqual(allDone.completedGroups, groups)
  assert.equal(allDone.nextGroup, 0)
  assert.equal(migrateRootGroups(parsed, []), parsed, '缺分区数据时不能提前丢失旧进度')
})

test('记录序列化后可恢复错误率、复习时间和分组位置', () => {
  const state = { ...emptyRootLearning(), records: { '用': wrong() }, completedGroups: [groups[0]], nextGroup: 1 }
  assert.deepEqual(parseRootLearning(JSON.stringify(state)), state)
})

test('旧五区题库迁移保留已练字和错题，按教材重新映射完成组', () => {
  const old = parseRootLearning(JSON.stringify({
    version: 1, grouping: 'zones-v1', nextGroup: 10,
    completedGroups: ['五戋二十士干雨寸三石古厂', '犬西丁覀七戈弋廿匚廾卄艹'],
    records: { '虍': wrong(), '止': wrong() },
  }))
  const migrated = migrateRootGroups(old, groups)
  assert.deepEqual(migrated.records, old.records)
  assert.deepEqual(migrated.completedGroups, groups.slice(0, 2))
  assert.equal(migrated.nextGroup, 2)
  assert.equal(migrated.grouping, 'tutorial-v3')
  assert.deepEqual(rootReviewCandidates(tier.chars, migrated.records, NOW), ['止'])
  assert(!rootGroupRound(tier.chars, groups[0], migrated.records, NOW).chars.includes('虍'))
  assert.equal(migrateRootGroups(migrated, groups), migrated)
})

test('69字旧进度迁移到99字：不将新增字算作完成，恢复教材偏旁错题并保留所有历史', () => {
  const oldChars = '五戋二十士干雨寸三石古厂犬西丁七戈弋廿上止卜早虫曰川力车四甲皿由几贝竹手斤用乃豕八儿夕乂方文广门六辛小米心己羽尸巳了也耳孑九刀臼马巴弓匕幺'
  const completedGroups = oldChars.match(/.{1,12}/g)
  const old = parseRootLearning(JSON.stringify({ version: 1, grouping: 'characters-v2', completedGroups, nextGroup: 7,
    records: { '氵': wrong(), '止': wrong(), '幺': wrong(), '虍': wrong() } }))
  const migrated = migrateRootGroups(old, groups)
  assert.deepEqual(migrated.records, old.records)
  assert.deepEqual(migrated.completedGroups, [groups[0], groups[2], groups[4], groups[8]])
  assert.equal(migrated.nextGroup, 1)
  assert.equal(migrated.grouping, 'tutorial-v3')
  assert.deepEqual(new Set(rootReviewCandidates(tier.chars, migrated.records, NOW)), new Set('氵止'))
  assert.equal(migrateRootGroups(migrated, groups), migrated)
  assert.deepEqual(parseRootLearning(JSON.stringify(migrated)), migrated)
})

test('损坏、旧版或不合法的本地记录不影响继续练习', () => {
  for (const raw of [null, '', '{bad', 'null', '[]', '{"version":2}']) assert.deepEqual(parseRootLearning(raw), emptyRootLearning())
  const state = parseRootLearning(JSON.stringify({ version: 1, records: {
    '用': wrong(),
    '力': { ...wrong(), attempts: 0 },
    '文': { ...wrong(), errors: 2 },
    '车': { ...wrong(), dueAt: -1 },
    '心': { ...wrong(), streak: 20 },
    '手': null,
    '两个字': wrong(),
  }, completedGroups: [groups[0], groups[0], null, 3], nextGroup: -1 }))
  assert.deepEqual(Object.keys(state.records), ['用'])
  assert.deepEqual(state.completedGroups, [groups[0]])
  assert.equal(state.nextGroup, 0)
})

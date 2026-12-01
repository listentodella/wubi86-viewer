import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  emptyRootLearning, needsConsolidation, nextRootGroup, parseRootLearning,
  rootGroupRound, rootGroups, rootReviewCandidates, updateRootMemory,
} from '../../src/lib/root-memory.ts'

const tier = JSON.parse(readFileSync(new URL('../../public/data/tiers.json', import.meta.url), 'utf8')).tiers.find((t) => t.id === 'charroot')
const groups = rootGroups(tier.chars)
const NOW = 1_800_000_000_000
const DAY = 86_400_000
const wrong = (when = NOW) => updateRootMemory(undefined, false, when)

test('108个有正楷的简体成字字根固定分9组，每组12字，无遗漏或重复', () => {
  assert.equal(groups.length, 9)
  for (const group of groups) assert.equal([...group].length, 12)
  assert.equal(groups.join(''), tier.chars)
  assert.equal(new Set(groups.join('')).size, 108)
  assert.deepEqual(rootGroups(tier.chars), groups)
  const font = new Set(JSON.parse(readFileSync(new URL('../../public/fonts/zhengkai-roots.json', import.meta.url), 'utf8')).chars)
  for (const ch of groups.join('')) assert(font.has(ch), ch)
  for (const ch of '釒貝馬車糹門訁匸氺朩䒑镸龶龵癶') assert(!tier.chars.includes(ch), ch)
})

test('新用户每组12题；下一组保留12字，最多额外带4个错字且不重复', () => {
  const first = rootGroupRound(tier.chars, groups[0], {}, NOW)
  assert.equal(first.base.length, 12)
  assert.equal(first.carry.length, 0)
  const records = Object.fromEntries([...groups[0]].slice(0, 6).map((ch) => [ch, wrong()]))
  const next = rootGroupRound(tier.chars, groups[1], records, NOW)
  assert.equal(next.base.length, 12)
  assert.equal(next.carry.length, 4)
  assert.equal(new Set(next.chars).size, 16)
  assert([...groups[1]].every((ch) => next.chars.includes(ch)))
  assert(next.carry.every((ch) => records[ch]?.errors === 1))
  assert.equal(rootReviewCandidates(tier.chars, records, NOW).length, 6, '未带入的错字仍留在池中')
  const replay = rootGroupRound(tier.chars, groups[0], records, NOW)
  assert.equal(replay.carry.length, 0, '本组错字不重复带入')
  assert.equal([...replay.chars].length, 12)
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

test('完整覆盖九组，即使有错题也不占用新字名额', () => {
  const records = {}
  const covered = new Set()
  for (const group of groups) {
    const round = rootGroupRound(tier.chars, group, records, NOW)
    assert.equal(round.base.length, 12)
    assert(round.carry.length <= 4)
    assert.equal(new Set(round.chars).size, [...round.chars].length)
    for (const ch of round.base) {
      covered.add(ch)
      records[ch] = wrong()
    }
  }
  assert.deepEqual(covered, new Set(tier.chars))
})

test('下一组跳过已练分组，第九组后可找回未练组或开始第二轮', () => {
  assert.equal(nextRootGroup(groups, [groups[0]], 0), 1)
  assert.equal(nextRootGroup(groups, [groups[0], groups[1]], 0), 2)
  assert.equal(nextRootGroup(groups, groups.filter((_, i) => i !== 3), 8), 3)
  assert.equal(nextRootGroup(groups, groups, 8), 0)
})

test('记录序列化后可恢复错误率、复习时间和分组位置', () => {
  const state = { ...emptyRootLearning(), records: { '用': wrong() }, completedGroups: [groups[0]], nextGroup: 1 }
  assert.deepEqual(parseRootLearning(JSON.stringify(state)), state)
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

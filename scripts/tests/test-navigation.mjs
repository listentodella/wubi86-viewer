import assert from 'node:assert/strict'
import test from 'node:test'
import { isPlainClick, pageHref, searchHref } from '../../src/lib/navigation.ts'
import { readPracticeMode, tierHref } from '../../src/lib/practice-mode.ts'

test('中键及修饰键点击保留浏览器默认行为，仅普通左键交给页面处理', () => {
  const event = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }
  assert(isPlainClick(event))
  for (const button of [1, 2]) assert(!isPlainClick({ ...event, button }))
  for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) assert(!isPlainClick({ ...event, [modifier]: true }))
})

test('导航链接可刷新，查询参数编码正确且新标签页保留指定练习层级', () => {
  for (const page of ['roots', 'guide', 'review']) assert.equal(pageHref(page), `/${page}`)
  const url = new URL(searchHref('止 & + ?'), 'https://test.local')
  assert.equal(url.pathname, '/')
  assert.equal(url.searchParams.get('q'), '止 & + ?')
  const practice = new URL(tierHref('charroot'), 'https://test.local')
  assert.equal(readPracticeMode(practice.search), 'tier')
  assert.equal(practice.searchParams.get('tier'), 'charroot')
  assert.equal(pageHref('practice', '', 'tier', 'charroot'), tierHref('charroot'))
})

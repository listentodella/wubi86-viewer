import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { parseSegments } from './segment.mjs'

export const SRC = 'data-src'

export function loadWubi() {
  const lines = readFileSync(join(SRC, 'data-wubi-v86.tsv'), 'utf8').split('\n').filter((l) => l.trim()).slice(1)
  const map = new Map()
  for (const l of lines) {
    const f = l.replace(/\r$/, '').split('\t')
    const units = [...f[7].replace(/[〖〗]/g, '')].join('').split('※').filter(Boolean)
    map.set(f[0], {
      char: f[0],
      code: f[1],
      short: f[2] ? f[2].split('/') : [],
      more: f[3],
      keyUnit: f[4] === '1',
      strokeUnit: f[5] === '1',
      // The source incorrectly marks 虍 as a whole-character root. Its own
      // decomposition is the four-stroke H root + 七 A + identification V.
      charUnit: f[6] === '1' && f[0] !== '虍',
      units,
      flag: f[8],
      segments: /\d/.test(f[9] ?? '') ? parseSegments(f[9]) : null,
    })
  }
  return map
}

export function loadChars() {
  const lines = readFileSync(join(SRC, 'data-chars.tsv'), 'utf8').split('\n').filter((l) => l.trim()).slice(1)
  const map = new Map()
  for (const l of lines) {
    const f = l.replace(/\r$/, '').split('\t')
    map.set(f[1], {
      ids: f[7],
      pinyin: f[8],
      radical: f[9],
      strokes: Number(f[10]),
      strokeSeq: f[11],
      freq: Number(f[12]) || 0,
      jianti: f[3],
    })
  }
  return map
}

const hwCache = new Map()
const characterShapes = JSON.parse(readFileSync(new URL('../character-shapes.json', import.meta.url), 'utf8'))
export function loadHanziWriter(ch) {
  if (hwCache.has(ch)) return hwCache.get(ch)
  const p = join(SRC, 'hanzi-writer-data', `${ch}.json`)
  let v = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null
  const shape = characterShapes[ch]
  if (v && shape) {
    const source = JSON.parse(readFileSync(join(SRC, 'hanzi-writer-data', `${shape.source}.json`), 'utf8'))
    if (shape.strokes.length !== v.strokes.length || shape.strokes.some((i, pos) => !Number.isInteger(i) || i < 0 || !source.strokes[i] || !source.medians[i] || (pos > 0 && i <= shape.strokes[pos - 1]))) {
      throw new Error(`Invalid character shape: ${ch}`)
    }
    v = { ...v, strokes: shape.strokes.map((i) => source.strokes[i]), medians: shape.strokes.map((i) => source.medians[i]), shapeNote: shape.note }
  }
  hwCache.set(ch, v)
  return v
}

export function loadMs() {
  const lines = readFileSync(join(SRC, 'ms-wubi.tsv'), 'utf8').split('\n').filter((l) => l.trim())
  return lines.map((l, i) => {
    const [code, word, w] = l.replace(/\r$/, '').split('\t')
    return { code, word, weight: Number(w), idx: i }
  })
}

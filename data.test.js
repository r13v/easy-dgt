import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'

const read = (f) => JSON.parse(readFileSync(new URL(`src/data/${f}`, import.meta.url)))
const questions = read('questions.json')
const words = read('words.json')
const scenes = read('scenes.json')

test('у вопроса три варианта, один ответ и полный перевод', () => {
  assert.equal(new Set(questions.map((q) => q.id)).size, questions.length)
  for (const q of questions) {
    assert.equal(new Set(q.o).size, 3, `#${q.id}`)
    assert.ok(q.o[q.a], `#${q.id}`)
    assert.ok(q.ru.q && q.ru.o.length === 3 && q.ru.o.every(Boolean), `#${q.id}`)
  }
})

test('объяснение всегда на двух языках и с цитатой', () => {
  for (const { id, exp } of questions) {
    if (exp) assert.ok(exp.es && exp.ru && exp.ref && (exp.quote || exp.ref.startsWith('cat:')), `#${id}`)
  }
})

test('картинки на месте', () => {
  for (const q of questions) {
    if (q.img) assert.ok(existsSync(new URL(`public/signs/${q.img}`, import.meta.url)), `#${q.id}`)
  }
})

test('у каждой схемы есть вопрос и файл', () => {
  const ids = new Set(questions.map((q) => String(q.id)))
  for (const id of Object.keys(scenes)) {
    assert.ok(ids.has(id), `#${id}`)
    assert.ok(existsSync(new URL(`public/scenes/${id}.svg`, import.meta.url)), `#${id}`)
  }
})

test('у каждой схемы есть PNG для терминала', () => {
  const pngs = readdirSync(new URL('core/scenes/', import.meta.url))
  assert.deepEqual(pngs.sort(), Object.keys(scenes).map((id) => `${id}.png`).sort())
})

test('у каждого испанского слова есть перевод', () => {
  for (const q of questions) {
    for (const text of [q.q, ...q.o, q.exp?.es ?? '', q.exp?.quote ?? '']) {
      for (const [w] of text.matchAll(/\p{L}+/gu)) assert.ok(words[w.toLowerCase()]?.[1], `#${q.id}: ${w}`)
    }
  }
})

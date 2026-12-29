import { expect, test } from 'claude-code/testing'

import { newSchedule } from '../core/fsrs'
import { fitPicture, parseDuration, pickQuestion, pngSize } from '../core/session'
import type { Question } from '../src/question'

const q = (id: number) => ({ id }) as Question
const NOW = 1_000

const data = (due: Record<number, number>, newToday = 0) => ({
  version: 1 as const,
  cards: Object.fromEntries(Object.entries(due).map(([id, at]) => [id, { ...newSchedule(0), due: at }])),
  newToday: { day: new Date(NOW).toDateString(), count: newToday },
})

test('новые и повторения чередуются', () => {
  const all = [q(1), q(2), q(3)]
  expect(pickQuestion(all, data({ 1: 900, 2: 500 }), NOW, false)?.id).toBe(2)
  expect(pickQuestion(all, data({ 1: 900, 2: 500 }), NOW, true)?.id).toBe(3)
})

test('после 20 новых за день сначала идут все повторения', () => {
  const all = [q(1), q(2)]
  expect(pickQuestion(all, data({ 1: 900 }, 19), NOW, true)?.id).toBe(2)
  expect(pickQuestion(all, data({ 1: 900 }, 20), NOW, true)?.id).toBe(1)
  expect(pickQuestion(all, { ...data({ 1: 900 }), newToday: { day: 'вчера', count: 20 } }, NOW, true)?.id).toBe(2)
})

test('без повторений идут новые сверх лимита, потом ближайшее повторение', () => {
  expect(pickQuestion([q(1), q(2)], data({ 1: 3_000 }, 20), NOW, false)?.id).toBe(2)
  expect(pickQuestion([q(1), q(2)], data({ 1: 3_000, 2: 2_000 }), NOW, true)?.id).toBe(2)
})

test('пауза понимает минуты, часы и дни', () => {
  expect(parseDuration('30m')).toBe(1_800_000)
  expect(parseDuration('2d')).toBe(172_800_000)
  expect(parseDuration('0h')).toBe(undefined)
  expect(parseDuration('час')).toBe(undefined)
})

test('картинка вписывается в отведённое место без искажений', () => {
  const picture = { png: '', alt: '', width: 480, height: 320 }
  expect(fitPicture(picture, 40, 9)).toEqual({ rows: 9, columns: 27 })
  expect(fitPicture(picture, 15, 9)).toEqual({ rows: 5, columns: 15 })
})

test('размер PNG читается из заголовка', () => {
  const header = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 1, 224, 0, 0, 1, 64]
  expect(pngSize(btoa(String.fromCharCode(...header)))).toEqual({ width: 480, height: 320 })
})

import { QUESTIONS, type Question } from './data'

/** Открытый экран. Хранится, чтобы перезагрузка или закрытие приложения не сбрасывали вопрос */
export type Study = { name: 'study'; title: string; questions: Question[]; index: number; picked?: number }
export type Exam = { name: 'exam'; questions: Question[]; index: number; answers: (number | null)[]; deadline: number; done: boolean }
export type Place = Study | Exam

const KEY = 'easy-dgt:place'

export function savePlace(place: Place) {
  localStorage.setItem(KEY, JSON.stringify({ ...place, questions: place.questions.map((q) => q.id) }))
}

export const clearPlace = () => localStorage.removeItem(KEY)

export function loadPlace(): Place | undefined {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  if (!saved) return
  const byId = new Map(QUESTIONS.map((q) => [q.id, q]))
  const questions = saved.questions.map((id: Question['id']) => byId.get(id))
  // Обновление сайта могло убрать вопрос, тогда место уже не восстановить
  if (questions.every(Boolean)) return { ...saved, questions }
}

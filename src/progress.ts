import type { Question } from './data'
import { shuffle } from './shuffle'

/** id вопроса → верен ли последний ответ */
type Progress = Record<string, boolean>
const KEY = 'easy-dgt:progress'

let progress: Progress = JSON.parse(localStorage.getItem(KEY) ?? '{}')

export const isMistake = (q: Question) => progress[q.id] === false
export const isLearned = (q: Question) => progress[q.id] === true

export function record(q: Question, ok: boolean) {
  progress = { ...progress, [q.id]: ok }
  localStorage.setItem(KEY, JSON.stringify(progress))
}

/** Сначала ошибки и новые вперемешку, выученные в конце */
export const studyOrder = (qs: Question[]) => [
  ...shuffle(qs.filter((q) => !isLearned(q))),
  ...shuffle(qs.filter(isLearned)),
]

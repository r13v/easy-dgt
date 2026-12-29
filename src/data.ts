import questionsJson from './data/questions.json'
import scenesJson from './data/scenes.json'
import wordsJson from './data/words.json'
import type { Question } from './question'

export * from './question'

export const QUESTIONS = questionsJson as Question[]
/** Настоящие вопросы DGT, без собранных по каталогу знаков */
export const EXAM_QUESTIONS = QUESTIONS.filter((q) => q.topic !== 'catalogo')
/** id вопроса → описание схемы public/scenes/<id>.svg */
export const SCENES: Record<string, string> = scenesJson
/** форма слова → [начальная форма, перевод] */
export const WORDS = wordsJson as unknown as Record<string, [string, string]>

const LAWS: Record<string, [string, string]> = {
  rgc: ['Reglamento General de Circulación', 'BOE-A-2003-23514'],
  ltsv: ['Ley de Tráfico', 'BOE-A-2015-11722'],
  rgcond: ['Reglamento General de Conductores', 'BOE-A-2009-9481'],
  rgv: ['Reglamento General de Vehículos', 'BOE-A-1999-1826'],
}

export function source(ref: string, issue?: number): { label: string; url?: string } {
  const [kind, part] = ref.split(':')
  if (kind === 'mag') return { label: `Revista Tráfico y Seguridad Vial, n.º ${issue}` }
  if (kind === 'manual') return { label: `Manual del permiso B (DGT), p. ${part}` }
  if (kind === 'dicc') return { label: `Diccionario del permiso B (DGT), p. ${part}` }
  if (kind === 'cat') {
    return {
      label: `Catálogo oficial de señales, ${part}`,
      url: 'https://www.boe.es/buscar/act.php?id=BOE-A-2003-23514#A5',
    }
  }
  const [name, boe] = LAWS[kind]
  // У новых статей RGC id в BOE не совпадает с номером
  const article = ref === 'rgc:a1-5' ? '152' : part.match(/^a(\d+)$/)?.[1]
  return {
    label: article ? `${name}, art. ${article}` : `${name}, anexo`,
    url: `https://www.boe.es/buscar/act.php?id=${boe}#${part}`,
  }
}

import questionsJson from './data/questions.json'
import scenesJson from './data/scenes.json'
import wordsJson from './data/words.json'

export type Question = {
  id: number
  /** Номер журнала; у вопросов по каталогу знаков его нет */
  issue?: number
  topic: keyof typeof TOPICS
  q: string
  o: string[]
  a: number
  img?: string
  ru: { q: string; o: string[] }
  /** Без quote текст es сам дословно взят из источника */
  exp?: { es: string; ru: string; ref: string; quote?: string }
}

export const TOPICS = {
  senales: ['Señales', 'Знаки и разметка'],
  prioridad: ['Prioridad', 'Приоритет'],
  velocidad: ['Velocidad', 'Скорость и дистанция'],
  maniobras: ['Maniobras', 'Манёвры и обгон'],
  parada: ['Parada y estacionamiento', 'Остановка и стоянка'],
  via: ['Uso de la vía', 'Дорога и полосы'],
  luces: ['Luces', 'Световые приборы'],
  seguridad: ['Seguridad', 'Ремни, шлемы, дети, груз'],
  conductor: ['El conductor', 'Алкоголь, усталость, внимание'],
  vehiculo: ['El vehículo', 'Техника и обслуживание'],
  documentos: ['Documentos', 'Документы и баллы'],
  accidentes: ['Accidentes', 'ДТП и поломки'],
  vulnerables: ['Usuarios vulnerables', 'Пешеходы, велосипеды, самокаты'],
  catalogo: ['Catálogo de señales', 'Все знаки, каталог 2025'],
} as const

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

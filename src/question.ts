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

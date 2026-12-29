import type { Schedule } from './fsrs'

/** Файлы и часы агента: в Claude Code это `$`, в pi — Node */
export type Files = {
  /** Папка данных, см. dataDir */
  dir: string
  exists(path: string): Promise<boolean>
  read(path: string): Promise<string>
  /** Пишет файл и создаёт его папки */
  write(path: string, text: string): Promise<void>
  mtimeMs(path: string): Promise<number>
  /** Создаёт одну папку; false, если она уже есть. Атомарно, поэтому годится для лока */
  mkdir(path: string): Promise<boolean>
  mkdirp(path: string): Promise<void>
  /** false, если переименовать не вышло */
  rename(from: string, to: string): Promise<boolean>
  remove(path: string): Promise<void>
  sleep(ms: number): Promise<void>
}

export type Data = {
  version: 1
  /** id вопроса → расписание; вопроса без ответов здесь нет */
  cards: Record<string, Schedule>
  /** Сколько новых вопросов начато за день (местная дата) */
  newToday?: { day: string; count: number }
  /** До какого момента полоска скрыта */
  hiddenUntil?: number
}

type Review = { ts: number; question: number; picked: number; isRight: boolean; durationMs: number }

/** Claude Code и pi держат данные в одной папке, поэтому расписание общее */
export const dataDir = (home: string, xdgDataHome?: string) => `${xdgDataHome || `${home}/.local/share`}/easy-dgt`

const LOCK_STALE_MS = 10_000

const parse = (path: string, text: string): Data => {
  try {
    const data = JSON.parse(text) as Data
    if (typeof data.cards !== 'object') throw new Error('нет cards')
    return data
  } catch (e) {
    throw new Error(`не читается ${path}: ${String(e)}`)
  }
}

export const createStore = () => {
  const session = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  let cache: { data: Data; mtimeMs: number } | undefined

  /** Данные с диска; файл перечитывается, только если его изменила другая сессия */
  const load = async (files: Files): Promise<Data> => {
    const path = `${files.dir}/data.json`
    if (!(await files.exists(path))) return { version: 1, cards: {} }
    const mtimeMs = await files.mtimeMs(path)
    if (cache?.mtimeMs !== mtimeMs) cache = { data: parse(path, await files.read(path)), mtimeMs }
    return cache.data
  }

  /**
   * Лок — папка, потому что mkdir атомарен в обоих агентах. Лок старше 10 секунд остался от умершей
   * сессии: сначала его переименовывают, чтобы удалил только один из ожидающих.
   */
  const withLock = async <T>(files: Files, work: () => Promise<T>): Promise<T> => {
    const lock = `${files.dir}/lock`
    const token = `${session}-${Math.random().toString(36).slice(2, 8)}`
    await files.mkdirp(files.dir)
    for (let waited = 0; !(await files.mkdir(lock)); waited += 100) {
      const heldSince = await files.mtimeMs(lock).catch(() => undefined)
      if (heldSince !== undefined && Date.now() - heldSince > LOCK_STALE_MS) {
        const aside = `${lock}.stale-${token}`
        if (await files.rename(lock, aside)) {
          await files.remove(aside)
          continue
        }
      }
      if (waited > LOCK_STALE_MS + 2_000) throw new Error(`не удалось занять ${lock}: его держит другая сессия или папка недоступна для записи`)
      await files.sleep(100)
    }
    await files.write(`${lock}/owner`, token)
    try {
      return await work()
    } finally {
      const owner = await files.read(`${lock}/owner`).catch(() => undefined)
      if (owner === token) await files.remove(lock)
    }
  }

  /** Меняет data.json под локом, на заново прочитанной копии. Больше никто этот файл не пишет */
  const mutate = (files: Files, change: (data: Data) => void): Promise<void> =>
    withLock(files, async () => {
      const path = `${files.dir}/data.json`
      cache = undefined
      const data = await load(files)
      change(data)
      cache = undefined
      await files.write(`${path}.tmp`, JSON.stringify(data))
      if (!(await files.rename(`${path}.tmp`, path))) throw new Error(`не удалось сохранить ${path}`)
    })

  const logs: Record<string, Review[]> = {}

  /** Журнал ответов: у каждой сессии свой файл на месяц, поэтому лок ему не нужен */
  const log = async (files: Files, review: Review) => {
    const path = `${files.dir}/log/${new Date(review.ts).toISOString().slice(0, 7)}/${session}.json`
    const reviews = (logs[path] ??= [])
    reviews.push(review)
    await files.write(path, JSON.stringify({ reviews }))
  }

  return { load, mutate, log }
}

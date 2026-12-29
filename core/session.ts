// Сессия плагина, общая для Claude Code (hooks/register.tsx) и pi (pi/index.ts): выбор вопроса,
// ответ, перевод, команда /dgt. Агент даёт ей Host и рисует то, что она решила.
import type { Question } from '../src/question'
import { shuffle } from '../src/shuffle'
import { newSchedule, scheduler } from './fsrs'
import { createStore, type Data, type Files } from './store'

export type Host = Files & {
  /** Корень репозитория: вопросы и картинки читаются из него */
  root: string
  readBase64(path: string): Promise<string>
  /** Рисует ли терминал картинки */
  hasImages(): Promise<boolean>
  /** Просит агента заново нарисовать полоску */
  redraw(): void | Promise<void>
}

export type Picture = { png: string; width: number; height: number; alt: string }
/** 1–3 — ответ, 4 — перевод, 5 — дальше */
export type Key = 1 | 2 | 3 | 4 | 5
/** У кнопок ответа подписи нет: варианты перечислены строками ниже */
export type Button = { key: Key; label?: string }
export type Row = { text: string; translation?: string; tone: 'question' | 'option' | 'right' | 'wrong' | 'note' }
export type View =
  | { kind: 'none' }
  | { kind: 'error'; error: string }
  | { kind: 'question'; picture?: Picture; buttons: Button[]; rows: Row[] }

type Shown = { question: Question; picture?: Picture; picked?: number; isRu: boolean; at: number }

const HELP = `1, 2, 3 — ответ, 4 — перевод, 5 — следующий вопрос
/dgt pause [30m|1h|2d] — скрыть вопросы на время, по умолчанию на час
/dgt on — показать снова`

/** `1h`, `30m`, `2d` → мс */
export const parseDuration = (text: string): number | undefined => {
  const [, count, unit] = /^(\d+)(m|h|d)$/.exec(text) ?? []
  return Number(count) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[unit as 'm' | 'h' | 'd'] || undefined
}

/** Размер PNG записан в его заголовке: байты 16–23 */
export const pngSize = (png: string) => {
  const byte = (i: number) => header.charCodeAt(i)
  const header = atob(png.slice(0, 32))
  const int = (i: number) => byte(i) * 2 ** 24 + byte(i + 1) * 2 ** 16 + byte(i + 2) * 2 ** 8 + byte(i + 3)
  return { width: int(16), height: int(20) }
}

/** Сколько клеток терминала займёт картинка: клетка примерно вдвое выше своей ширины */
export const fitPicture = ({ width, height }: Picture, maxColumns: number, maxRows: number) => {
  const rows = Math.max(1, Math.min(maxRows, Math.floor((maxColumns * height) / width / 2)))
  return { rows, columns: Math.max(1, Math.min(maxColumns, Math.round((rows * 2 * width) / height))) }
}

/** Как в ebb и Anki */
const NEW_PER_DAY = 20

const startedToday = ({ newToday }: Data, now: number) =>
  newToday?.day === new Date(now).toDateString() ? newToday.count : 0

/**
 * Следующий вопрос, очерёдность как в ebb. Новые в пределах дневного лимита чередуются с повторениями
 * (isNewTurn). Когда по расписанию ничего нет, полоска не пустеет: идут новые сверх лимита,
 * потом ближайшее повторение.
 */
export const pickQuestion = (questions: Question[], data: Data, now: number, isNewTurn: boolean): Question | undefined => {
  const due = (q: Question) => data.cards[q.id]!.due
  const fresh = questions.find((q) => !data.cards[q.id])
  const freshToday = startedToday(data, now) < NEW_PER_DAY ? fresh : undefined
  const soonest = questions.filter((q) => data.cards[q.id]).sort((a, b) => due(a) - due(b))[0]
  const repeat = soonest && due(soonest) <= now ? soonest : undefined
  return (isNewTurn ? freshToday : undefined) ?? repeat ?? fresh ?? soonest
}

export const createSession = () => {
  const store = createStore()
  const { review } = scheduler({ random: Math.random })

  let questions: Question[] = []
  /** id вопроса → описание схемы */
  let scenes: Record<string, string> = {}
  let hasImages = false
  let shown: Shown | undefined
  let error: string | undefined
  /** Пропущенные вопросы вернутся, когда кончатся остальные */
  const skipped = new Set<number>()
  /** Чья очередь была при выборе вопроса и новый ли он: следующий выбор берёт другую */
  let wasNewTurn = false
  let wasNew = false
  let isBusy = false

  const hasPicture = (q: Question) => Boolean(q.img || scenes[q.id])
  const available = () => questions.filter((q) => hasImages || !hasPicture(q))

  const loadPicture = async (host: Host, q: Question): Promise<Picture | undefined> => {
    if (!hasPicture(q)) return
    const png = await host.readBase64(`${host.root}/${q.img ? `public/signs/${q.img}` : `core/scenes/${q.id}.png`}`)
    return { png, ...pngSize(png), alt: scenes[q.id] ?? 'Дорожный знак' }
  }

  /** Терминал мог ещё не ответить, умеет ли он картинки, поэтому «нет» перепроверяется */
  const checkImages = async (host: Host) => {
    hasImages ||= await host.hasImages()
  }

  /** isRepick — выбрать заново в ту же очередь: вопрос сменится, только если созрело повторение */
  const showNext = async (host: Host, isRepick = false) => {
    await checkImages(host)
    const data = await store.load(host)
    const canStay = isRepick && shown && !isAnsweredElsewhere(data.cards, shown)
    const previous = canStay ? undefined : shown?.question
    const others = available().filter((q) => q !== previous)
    let pool = others.filter((q) => !skipped.has(q.id))
    if (!pool.length) {
      skipped.clear()
      pool = others
    }
    // Текущий вопрос первый: терминал мог только что подтвердить картинки, и список вырос
    if (canStay) pool = [shown!.question, ...pool]
    const isNewTurn = isRepick ? wasNewTurn : !wasNew
    const question = pickQuestion(pool, data, Date.now(), isNewTurn)!
    wasNewTurn = isNewTurn
    wasNew = !data.cards[question.id]
    if (canStay && question === shown?.question) return host.redraw()
    const picture = await loadPicture(host, question)
    shown = { question, picture, isRu: false, at: Date.now() }
    error = undefined
    await host.redraw()
  }

  const start = async (host: Host) => {
    try {
      const all = JSON.parse(await host.read(`${host.root}/src/data/questions.json`)) as Question[]
      scenes = JSON.parse(await host.read(`${host.root}/src/data/scenes.json`)) as Record<string, string>
      // Новые идут в случайном порядке, но сначала вопросы экзамена: каталог знаков в него не входит
      const isExam = (q: Question) => q.topic !== 'catalogo'
      questions = [...shuffle(all.filter(isExam)), ...shuffle(all.filter((q) => !isExam(q)))]
      await showNext(host)
    } catch (e) {
      error = String(e)
      await host.redraw()
    }
  }

  /** На этот вопрос уже ответили в другой сессии, пока он висел здесь */
  const isAnsweredElsewhere = (cards: Data['cards'], { question, at }: Shown) => (cards[question.id]?.lastReview ?? 0) >= at

  const answer = async (host: Host, current: Shown, picked: number) => {
    const { question } = current
    const now = Date.now()
    const isRight = picked === question.a
    let isCounted = false
    await store.mutate(host, (data) => {
      const { cards } = data
      if (isAnsweredElsewhere(cards, current)) return
      isCounted = true
      if (!cards[question.id]) data.newToday = { day: new Date(now).toDateString(), count: startedToday(data, now) + 1 }
      cards[question.id] = review(cards[question.id] ?? newSchedule(now), isRight ? 3 : 1, now)
    })
    skipped.delete(question.id)
    shown = { ...current, picked, isRu: true }
    await host.redraw()
    if (isCounted) await store.log(host, { ts: now, question: question.id, picked, isRight, durationMs: now - current.at })
  }

  /** Второе нажатие, пока первое не закончилось, пропадает */
  const exclusive = async (work: () => Promise<void>) => {
    if (isBusy) return
    isBusy = true
    try {
      await work()
    } finally {
      isBusy = false
    }
  }

  /** Кнопка полоски. Бросает, если запись на диск не удалась; несохранённый ответ можно повторить */
  const press = (host: Host, key: Key) =>
    exclusive(async () => {
      if (!shown || (await isHidden(host))) return
      if (key === 5) {
        if (shown.picked === undefined) skipped.add(shown.question.id)
        await showNext(host)
      } else if (key === 4) {
        shown = { ...shown, isRu: !shown.isRu }
        await host.redraw()
      } else if (shown.picked === undefined) await answer(host, shown, key - 1)
    })

  /** После хода агента: могло созреть повторение, кончиться пауза, данные починили. Открытый ответ остаётся */
  const refresh = (host: Host) =>
    exclusive(async () => {
      if (!shown) return start(host)
      if (shown.picked !== undefined) return host.redraw()
      // Нечитаемые данные покажет сама полоска, см. view
      await showNext(host, true).catch(() => host.redraw())
    })

  const isHidden = async (host: Host) => ((await store.load(host)).hiddenUntil ?? 0) > Date.now()

  const hideUntil = async (host: Host, until: number | undefined) => {
    await store.mutate(host, (data) => {
      data.hiddenUntil = until
    })
    await refresh(host)
  }

  /** Прячет полоску, пока её не вернут, или показывает снова, в том числе раньше конца паузы */
  const toggle = async (host: Host) => hideUntil(host, (await isHidden(host)) ? undefined : Number.MAX_SAFE_INTEGER)

  /** Что рисовать. Зовётся на каждую отрисовку и не бросает */
  const view = async (host: Host): Promise<View> => {
    try {
      if (await isHidden(host)) return { kind: 'none' }
    } catch (e) {
      return { kind: 'error', error: String(e) }
    }
    if (error) return { kind: 'error', error }
    if (!shown) return { kind: 'none' }
    const { question: q, picture, picked, isRu } = shown
    const isDone = picked !== undefined
    const ask: Row = { text: q.q, translation: isRu ? q.ru.q : undefined, tone: 'question' }
    const option = (i: number, mark: string, tone: Row['tone']): Row => ({
      text: `${mark} ${q.o[i]}`,
      translation: isRu ? q.ru.o[i] : undefined,
      tone,
    })
    // После ответа итог идёт первым: в низком окне конец полоски не виден
    const rows: Row[] = isDone
      ? [
          ...(picked === q.a ? [] : [option(picked, '✗', 'wrong')]),
          option(q.a, '✓', 'right'),
          ...(q.exp ? [{ text: isRu ? q.exp.ru : q.exp.es, tone: 'note' as const }] : []),
          ask,
        ]
      : [ask, ...q.o.map((_, i) => option(i, `${i + 1}`, 'option'))]
    const buttons: Button[] = [
      ...(isDone ? [] : ([1, 2, 3] as const).map((key) => ({ key }))),
      { key: 4, label: isRu ? 'ES' : 'RU' },
      { key: 5, label: isDone ? 'Next' : 'Skip' },
    ]
    return { kind: 'question', picture, buttons, rows }
  }

  const stats = async (host: Host) => {
    await checkImages(host)
    const data = await store.load(host)
    const { cards } = data
    const now = Date.now()
    const pool = available()
    const seen = pool.filter((q) => cards[q.id])
    const due = seen.filter((q) => cards[q.id]!.due <= now)
    const missing = questions.length - pool.length
    return [
      `Вопросов: ${pool.length} · отвечено: ${seen.length} · пора повторить: ${due.length} · новых сегодня: ${startedToday(data, now)} из ${NEW_PER_DAY}`,
      ...(missing ? [`Ещё ${missing} с картинками не показываются: этот терминал их не рисует`] : []),
    ].join('\n')
  }

  /** `/dgt <args>` → текст ответа */
  const runCommand = async (host: Host, args: string): Promise<string> => {
    const [name = '', length = '1h'] = args.trim().split(/\s+/)
    if (name === 'on') {
      await hideUntil(host, undefined)
      return 'Вопросы снова над промптом.'
    }
    if (name === 'pause') {
      const ms = parseDuration(length)
      if (!ms) return 'Например: /dgt pause 30m, 1h или 2d'
      await hideUntil(host, Date.now() + ms)
      return `Вопросы вернутся через ${length}. Раньше: /dgt on`
    }
    return `${await stats(host)}\n\n${HELP}`
  }

  return { start, refresh, press, toggle, view, runCommand }
}

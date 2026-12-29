import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const DIR = '/home/u/.local/share/easy-dgt'
const DATA = `${DIR}/data.json`

const question = (id: number, more = {}) => ({
  id,
  topic: 'luces',
  q: `¿Pregunta ${id}?`,
  o: ['uno', 'dos', 'tres'],
  a: 1,
  ru: { q: `Вопрос ${id}`, o: ['один', 'два', 'три'] },
  exp: { es: 'porque sí', ru: 'потому что', ref: 'rgc:a1' },
  ...more,
})
/** Прозрачный PNG 1×1 */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII='

/** Движок с диском в памяти. hasImages — рисует ли терминал картинки */
const engine = (on: On, { hasImages = false, questions = [question(1), question(2)] } = {}) => {
  const files = new Map<string, string>()
  const dirs = new Set<string>()
  const ok = (value?: unknown) => ({ value }) as never
  const state = { files, dirs, isDiskFull: false, hasImages }
  mock.env(on, { HOME: '/home/u' })
  on('fs.exists', (_, e) => ok(files.has(e.path)))
  on('fs.stat', (_, e) => {
    if (!files.has(e.path) && !dirs.has(e.path)) throw new Error(`ENOENT ${e.path}`)
    return ok({ kind: 'file', size: 1, mtimeMs: Date.now(), isLink: false })
  })
  on('fs.read', (_, e) => {
    if (e.path.endsWith('/questions.json')) return ok(JSON.stringify(questions))
    if (e.path.endsWith('/scenes.json')) return ok(JSON.stringify({ 7: 'Перекрёсток' }))
    if (e.path.endsWith('.png')) return ok({ base64: PNG })
    if (!files.has(e.path)) throw new Error(`ENOENT ${e.path}`)
    return ok(files.get(e.path))
  })
  on('fs.write', (_, e) => {
    if (state.isDiskFull && e.path.includes('data.json')) throw new Error('ENOSPC')
    files.set(e.path, e.text!)
    return ok()
  })
  on('process.run', (_, e) => {
    const [command, a = '', b = ''] = e.argv
    const exit = (exitCode: number) => ok({ exitCode, stdout: '', stderr: '' })
    if (command === '/bin/mkdir' && a !== '-p') {
      if (dirs.has(a)) return exit(1)
      dirs.add(a)
    }
    if (command === '/bin/mv') {
      files.set(b, files.get(a)!)
      files.delete(a)
    }
    if (command === '/bin/rm') dirs.delete(b)
    return exit(0)
  })
  on('ui.blit', () => ok(state.hasImages ? {} : { deny: 'the Image draws its alt here' }))
  on('ui.toast', () => ok())
  on('command.register', () => ok({ command: 'dgt' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  return state
}

const BAND = {
  plugin: 'easy-dgt',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

/** Новые вопросы идут в случайном порядке, поэтому тесты читают номер с экрана */
const idOf = (text: string) => /Pregunta (\d+)/.exec(text)![1]!

const start = ($: any) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
const dgt = ($: any, args: string) =>
  $.command.run({ command: 'dgt', args, origin: { kind: 'human' }, presentation: 'normal' }).then((r: any) => r.text)
const band = async ($: any) => {
  const ui = await $.ui.mount(BAND)
  return {
    text: async () => JSON.stringify(await ui.drawn()),
    press: (key: number) => ui.press({ key: `b${key}` }),
  }
}

test('верный ответ отодвигает вопрос, неверный возвращает его через минуту', async ($, on) => {
  const { files, dirs } = engine(on)
  await start($)
  const ui = await band($)
  const first = idOf(await ui.text())
  await ui.press(2)
  expect(await ui.text()).toMatch(/✓ dos/)
  expect(await ui.text()).toMatch(/потому что/)
  await ui.press(5)
  const second = idOf(await ui.text())
  expect(second).not.toBe(first)
  await ui.press(1)
  expect(await ui.text()).toMatch(/✗ uno/)

  const { cards } = JSON.parse(files.get(DATA)!)
  expect(cards[first].due - cards[first].lastReview).toBe(600_000)
  expect(cards[second].due - cards[second].lastReview).toBe(60_000)
  expect(dirs.has(`${DIR}/lock`)).toBe(false)
  const log = [...files].find(([path]) => path.includes('/log/'))![1]
  expect(JSON.parse(log).reviews.map((r: any) => [r.question, r.picked, r.isRight])).toEqual([
    [Number(first), 1, true],
    [Number(second), 0, false],
  ])
})

test('перевод и пропуск не меняют расписание', async ($, on) => {
  const { files } = engine(on)
  await start($)
  const ui = await band($)
  const first = idOf(await ui.text())
  expect(await ui.text()).not.toMatch(/Вопрос/)
  await ui.press(4)
  expect(await ui.text()).toMatch(/Вопрос/)
  await ui.press(4)
  expect(await ui.text()).not.toMatch(/Вопрос/)
  await ui.press(5)
  expect(idOf(await ui.text())).not.toBe(first)
  await ui.press(5)
  expect(idOf(await ui.text())).toBe(first)
  expect(files.has(DATA)).toBe(false)
})

test('несохранённый ответ не засчитывается, его можно повторить', async ($, on) => {
  const state = engine(on)
  await start($)
  const ui = await band($)
  state.isDiskFull = true
  await ui.press(2)
  expect(await ui.text()).not.toMatch(/✓/)
  state.isDiskFull = false
  await ui.press(2)
  expect(await ui.text()).toMatch(/✓ dos/)
})

const PICTURES = [question(7), question(8, { img: 'r-1.png' }), question(9), question(10)]

test('без картинок в терминале вопросы с ними не задаются', async ($, on) => {
  engine(on, { questions: PICTURES })
  await start($)
  const ui = await band($)
  const asked: string[] = []
  for (let i = 0; i < 4; i++) {
    asked.push(idOf(await ui.text()))
    await ui.press(5)
  }
  expect([...new Set(asked)].sort()).toEqual(['10', '9'])
  expect(await dgt($, '')).toMatch(/Вопросов: 2 .*\nЕщё 2 с картинками/)
})

test('с картинками задаются и схемы, и знаки', async ($, on) => {
  engine(on, { questions: PICTURES.slice(0, 2), hasImages: true })
  await start($)
  const ui = await band($)
  expect(await dgt($, '')).not.toMatch(/с картинками/)
  const first = await ui.text()
  await ui.press(5)
  const both = first + (await ui.text())
  expect(both).toMatch(/Перекрёсток/)
  expect(both).toMatch(/Дорожный знак/)
})

test('каталог знаков идёт после вопросов экзамена', async ($, on) => {
  engine(on, { questions: [question(1, { topic: 'catalogo' }), question(2)] })
  await start($)
  expect(await (await band($)).text()).toMatch(/Pregunta 2/)
})

test('пауза прячет полоску, /dgt on возвращает', async ($, on) => {
  engine(on)
  await start($)
  const ui = await band($)
  await dgt($, 'pause 30m')
  expect(await ui.text()).toMatch(/engine/)
  await dgt($, 'on')
  expect(await ui.text()).toMatch(/Pregunta/)
  expect(await dgt($, 'pause завтра')).toMatch(/Например/)
})

test('нечитаемые данные видны в полоске и не затираются', async ($, on) => {
  const { files } = engine(on)
  files.set(DATA, '{')
  await start($)
  expect(await (await band($)).text()).toMatch(/DGT: .*JSON/)
  expect(files.get(DATA)).toBe('{')
})

test('терминал позже подтвердил картинки: вопрос на экране остаётся', async ($, on) => {
  const pictures = Array.from({ length: 50 }, (_, i) => question(i + 2, { img: 'R-1.png' }))
  const state = engine(on, { questions: [question(1), ...pictures] })
  await start($)
  const ui = await band($)
  expect(idOf(await ui.text())).toBe('1')
  state.hasImages = true
  await dgt($, 'on')
  expect(idOf(await ui.text())).toBe('1')
  await ui.press(5)
  expect(idOf(await ui.text())).not.toBe('1')
})

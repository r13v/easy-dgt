import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { type Component, setCapabilities } from '@earendil-works/pi-tui'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import easyDgt from './index'

type Handler = (...args: unknown[]) => Promise<void>
const theme = { fg: (_: string, s: string) => s, bold: (s: string) => s }
let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dgt-'))
  vi.stubEnv('XDG_DATA_HOME', dir)
  // С таким random перемешивание оставляет вопросы в порядке списка
  vi.spyOn(Math, 'random').mockReturnValue(0.9999)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

/** Настоящие вопросы и диск, подставлен только экран */
const open = async (images: 'kitty' | null) => {
  setCapabilities({ images, trueColor: true, hyperlinks: true })
  const handlers: Record<string, Handler> = {}
  let widget: Component | undefined
  const notes: string[] = []
  const ctx = {
    hasUI: true,
    ui: {
      theme,
      notify: (text: string) => void notes.push(text),
      setWidget: (_: string, make?: string[] | ((tui: unknown, t: typeof theme) => Component)) =>
        void (widget = Array.isArray(make) ? ({ render: () => make } as unknown as Component) : make?.({}, theme)),
    },
  }
  easyDgt({
    on: (name: string, handler: Handler) => void (handlers[name] = handler),
    registerCommand: (name: string, { handler }: { handler: Handler }) => void (handlers[name] = handler),
    registerShortcut: (key: string, { handler }: { handler: Handler }) => void (handlers[key] = handler),
  } as unknown as ExtensionAPI)
  await handlers.session_start!({}, ctx)
  return {
    lines: (width = 100) => widget?.render(width) ?? [],
    click: (x: number) => widget?.handleMouse?.({ type: 'click', button: 'left', x, y: 0 } as never),
    key: (key: string) => handlers[key]!(ctx),
    endTurn: () => handlers.agent_end!({}, ctx),
    dgt: async (args: string) => {
      await handlers.dgt!(args, ctx)
      return notes.at(-1)
    },
  }
}

test('клавиши: перевод, ответ, следующий вопрос', async () => {
  const pi = await open(null)
  expect(pi.lines()[0]).toContain('4 RU  5 Skip')
  const first = pi.lines()[1]
  await pi.key('ctrl+4')
  expect(pi.lines().join('\n')).toMatch(/ — .*[а-я]/)
  await pi.key('ctrl+1')
  expect(pi.lines().join('\n')).toContain('✓')
  const { cards } = JSON.parse(await readFile(join(dir, 'easy-dgt/data.json'), 'utf8'))
  expect(Object.keys(cards)).toHaveLength(1)
  await pi.key('ctrl+5')
  expect(pi.lines()[1]).not.toBe(first)
})

test('клик нажимает кнопку под курсором', async () => {
  const pi = await open(null)
  pi.click(pi.lines()[0]!.indexOf('4 RU'))
  await vi.waitFor(() => expect(pi.lines()[0]).toContain('4 ES'))
})

test('без картинок доступны 592 вопроса, с картинками все', async () => {
  expect(await (await open(null)).dgt('')).toMatch(/Вопросов: 592 .*\nЕщё 446/)
  expect(await (await open('kitty')).dgt('')).toMatch(/Вопросов: 1038 /)
})

test('рядом с картинкой текст не теряется', async () => {
  const pi = await open('kitty')
  for (let i = 0; i < 300 && !pi.lines().some((l) => l.includes('\x1b_G')); i++) await pi.key('ctrl+5')
  const lines = pi.lines()
  const at = lines.findIndex((l) => l.includes('\x1b_G'))
  expect(at).toBe(1)
  expect(lines.slice(2).join('\n')).toMatch(/1 .*\n[^]*2 .*\n[^]*3 /)
})

test('ctrl+9 прячет полоску, и в новой сессии она скрыта', async () => {
  const pi = await open(null)
  await pi.key('ctrl+9')
  expect(pi.lines()).toEqual([])
  const again = await open(null)
  expect(again.lines()).toEqual([])
  await again.key('ctrl+9')
  expect(again.lines().length).toBeGreaterThan(3)
})

const cards = async () => JSON.parse(await readFile(join(dir, 'easy-dgt/data.json'), 'utf8')).cards

test('два быстрых нажатия засчитывают один ответ, первый', async () => {
  const pi = await open(null)
  await Promise.all([pi.key('ctrl+1'), pi.key('ctrl+2')])
  const [card] = Object.values(await cards()) as { due: number; lastReview: number }[]
  // В первом вопросе верен вариант 1
  expect(card!.due - card!.lastReview).toBe(600_000)
})

test('вопрос, на который ответили в другой сессии, второй раз не засчитывается', async () => {
  const [a, b, c] = [await open(null), await open(null), await open(null)]
  const first = b.lines()[1]
  await a.key('ctrl+1')
  const before = await cards()
  await b.key('ctrl+1')
  expect(b.lines().join('\n')).toContain('✓')
  expect(await cards()).toEqual(before)
  await c.endTurn()
  expect(c.lines()[1]).not.toBe(first)
})

test('после починки данных вопросы возвращаются без перезапуска', async () => {
  const path = join(dir, 'easy-dgt/data.json')
  await mkdir(join(dir, 'easy-dgt'))
  await writeFile(path, '{}')
  const pi = await open(null)
  expect(pi.lines().join()).toContain('data.json')
  await writeFile(path, '{"version":1,"cards":{}}')
  await pi.dgt('on')
  expect(pi.lines()[0]).toContain('5 Skip')
})

test('в конце хода созревшее повторение занимает место вопроса, перевод без него не сбивается', async () => {
  const pi = await open(null)
  await pi.key('ctrl+2')
  await pi.key('ctrl+5')
  await pi.key('ctrl+4')
  const translated = pi.lines()
  await pi.endTurn()
  expect(pi.lines()).toEqual(translated)

  const path = join(dir, 'easy-dgt/data.json')
  const data = JSON.parse(await readFile(path, 'utf8'))
  expect(data.newToday.count).toBe(1)
  const [id] = Object.keys(data.cards)
  // Ответ был два дня назад, срок вышел
  Object.assign(data.cards[id!], { due: 1, lastReview: 1 })
  await writeFile(path, JSON.stringify(data))
  await pi.endTurn()
  expect(pi.lines()[1]).toContain('El conductor de un turismo')
})

test('новые вопросы идут в случайном порядке', async () => {
  const listed = (await open(null)).lines()[1]
  vi.mocked(Math.random).mockReturnValue(0)
  expect((await open(null)).lines()[1]).not.toBe(listed)
})

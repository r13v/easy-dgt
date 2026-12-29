// Расширение pi: вопрос над редактором. Вся логика общая с Claude Code, она в core/session.ts
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ExtensionAPI, ExtensionContext, Theme } from '@earendil-works/pi-coding-agent'
import {
  type Component,
  getCapabilities,
  Image,
  MouseRegion,
  truncateToWidth,
  visibleWidth,
  wrapTextWithAnsi,
} from '@earendil-works/pi-tui'

import { createSession, fitPicture, type Host, type Key, type Picture, type Row, type View } from '../core/session'
import { dataDir } from '../core/store'

const KEYS = [1, 2, 3, 4, 5] as const
const PICTURE_ROWS = 9
const GAP = '  '

const isOk = (work: Promise<unknown>) =>
  work.then(
    () => true,
    () => false,
  )

const colorRow = (theme: Theme, { text, translation, tone }: Row) => {
  const colored = {
    question: () => theme.bold(text),
    option: () => text,
    right: () => theme.fg('success', text),
    wrong: () => theme.fg('error', text),
    note: () => theme.fg('dim', text),
  }[tone]()
  return translation ? `${colored}${theme.fg('dim', ` — ${translation}`)}` : colored
}

/** Кнопки сверху, под ними картинка и справа от неё текст */
const questionWidget = (
  view: Extract<View, { kind: 'question' }>,
  image: Image | undefined,
  theme: Theme,
  press: (key: Key) => void,
): Component => {
  let column = 1 + visibleWidth(`ctrl +${GAP}`)
  const buttons = view.buttons.map(({ key, label }) => {
    const from = column
    const to = from + visibleWidth(label ? `${key} ${label}` : `${key}`)
    column = to + GAP.length
    return { key, from, to, text: theme.fg('accent', `${key}`) + (label ? ` ${label}` : '') }
  })
  const buttonRow = ` ${theme.fg('dim', 'ctrl +')}${GAP}${buttons.map((b) => b.text).join(GAP)}`

  const body = {
    invalidate: () => image?.invalidate(),
    render: (width: number) => {
      const { picture } = view
      const columns = picture ? fitPicture(picture, Math.floor(width / 3), PICTURE_ROWS).columns : 0
      const indent = picture ? columns + 2 : 1
      const texts = view.rows.flatMap((row) => wrapTextWithAnsi(colorRow(theme, row), Math.max(1, width - indent)))
      const lines: string[] = []
      // Строку с самой картинкой pi выводит как есть, текст в неё не добавить
      for (const line of image?.render(columns + 2) ?? []) {
        lines.push(line || ' '.repeat(indent) + (texts.shift() ?? ''))
      }
      return [truncateToWidth(buttonRow, width), ...lines, ...texts.map((text) => ' '.repeat(indent) + text)]
    },
  }
  return new MouseRegion(body, (event) => {
    const hit = event.y === 0 && buttons.find((b) => event.x >= b.from && event.x < b.to)
    if (event.type !== 'click' || event.button !== 'left' || !hit) return undefined
    press(hit.key)
    return { handled: true }
  })
}

export default function easyDgt(pi: ExtensionAPI) {
  const session = createSession()
  let ctx: ExtensionContext | undefined
  // Одна картинка на вопрос: перерисовка не должна передавать её терминалу заново
  let drawn: { picture: Picture; image: Image } | undefined

  const imageOf = (picture: Picture, theme: Theme) => {
    if (drawn?.picture !== picture) {
      const options = { maxHeightCells: PICTURE_ROWS }
      drawn = { picture, image: new Image(picture.png, 'image/png', { fallbackColor: (s) => theme.fg('dim', s) }, options) }
    }
    return drawn.image
  }

  const redraw = async () => {
    if (!ctx?.hasUI) return
    const view = await session.view(host)
    if (view.kind === 'none') return ctx.ui.setWidget('dgt', undefined)
    if (view.kind === 'error') return ctx.ui.setWidget('dgt', [ctx.ui.theme.fg('error', `DGT: ${view.error}`)])
    ctx.ui.setWidget('dgt', (_tui, theme) =>
      questionWidget(view, view.picture && imageOf(view.picture, theme), theme, (key) => void act(() => session.press(host, key))),
    )
  }

  const host: Host = {
    root: fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, ''),
    dir: dataDir(homedir(), process.env.XDG_DATA_HOME),
    exists: (path) => isOk(stat(path)),
    read: (path) => readFile(path, 'utf8'),
    readBase64: (path) => readFile(path, 'base64'),
    write: async (path, text) => {
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, text)
    },
    mtimeMs: async (path) => (await stat(path)).mtimeMs,
    mkdir: (path) => isOk(mkdir(path)),
    mkdirp: async (path) => void (await mkdir(path, { recursive: true })),
    rename: (from, to) => isOk(rename(from, to)),
    remove: (path) => rm(path, { recursive: true, force: true }),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    hasImages: async () => getCapabilities().images !== null,
    redraw,
  }

  const act = async (work: () => Promise<void>) => {
    try {
      await work()
    } catch (e) {
      ctx?.ui.notify(`DGT: ${String(e)}`, 'error')
    }
  }

  pi.on('session_start', async (_event, startCtx) => {
    ctx = startCtx
    if (ctx.hasUI) await session.start(host)
  })

  pi.on('agent_end', async (_event, endCtx) => {
    ctx = endCtx
    if (ctx.hasUI) await act(() => session.refresh(host))
  })

  pi.registerCommand('dgt', {
    description: 'Вопросы DGT над редактором: счётчики, pause, on',
    handler: async (args, commandCtx) => {
      ctx = commandCtx
      await act(async () => commandCtx.ui.notify(await session.runCommand(host, args), 'info'))
    },
  })

  for (const key of KEYS) {
    pi.registerShortcut(`ctrl+${key}`, {
      description: key < 4 ? `DGT: ответ ${key}` : key === 4 ? 'DGT: перевод' : 'DGT: следующий вопрос',
      handler: () => act(() => session.press(host, key)),
    })
  }
  pi.registerShortcut('ctrl+9', {
    description: 'DGT: скрыть или показать вопрос',
    handler: () => act(() => session.toggle(host)),
  })
}

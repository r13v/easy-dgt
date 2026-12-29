import type { EngineInterface, Register } from 'claude-code'

import { createSession, fitPicture, type Host, type Row } from '../core/session'
import { dataDir } from '../core/store'

type $ = EngineInterface

const PICTURE_ROWS = 9
const PROBE = 'probe'
/** Прозрачная картинка 1×1: по ней видно, рисует ли терминал картинки */
const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII='
const COLORS: Partial<Record<Row['tone'], string>> = { right: 'green', wrong: 'red' }

const session = createSession()

let paths: { root: string; dir: string } | undefined

const hostOf = async ($: $): Promise<Host> => {
  if (!paths) {
    const home = await $.env.get('HOME')
    if (!home) throw new Error('HOME не задан')
    paths = { root: $.plugin.root, dir: dataDir(home, await $.env.get('XDG_DATA_HOME')) }
  }
  const run = async (...argv: string[]) => (await $.process.run(argv)).exitCode === 0
  return {
    ...paths,
    exists: (path) => $.fs.exists(path),
    read: (path) => $.fs.read(path),
    readBase64: async (path) => (await $.fs.read(path, { as: 'bytes' })).base64,
    write: (path, text) => $.fs.write(path, text),
    mtimeMs: async (path) => (await $.fs.stat(path)).mtimeMs,
    mkdir: (path) => run('/bin/mkdir', path),
    mkdirp: async (path) => void (await run('/bin/mkdir', '-p', path)),
    rename: (from, to) => run('/bin/mv', from, to),
    remove: async (path) => void (await run('/bin/rm', '-rf', path)),
    sleep: (ms) => $.clock.sleep(ms),
    // Движок не говорит прямо, рисует ли терминал картинки, но отказывается менять ту, вместо которой показал alt
    hasImages: async () =>
      !('deny' in (await $.ui.blit({ requestId: 'above-prompt', key: PROBE, source: { png: PIXEL } }))),
    redraw: () => $.ui.invalidate('ui.render'),
  }
}

/** Действие по кнопке: ошибку видно в тосте */
const act = ($: $, work: (host: Host) => Promise<void>) => async () => {
  try {
    await work(await hostOf($))
  } catch (e) {
    $.ui.toast(`DGT: ${String(e)}`)
  }
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: 'dgt',
      description: 'Вопросы DGT над промптом: счётчики, pause, on',
      argumentHint: '[pause 1h | on]',
    })
    await session.start(await hostOf($))
    return started
  })

  on('command.run', { command: 'dgt' }, async ($, e) => ({
    text: await session.runCommand(await hostOf($), e.args).catch((error) => `DGT: ${String(error)}`),
  }))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await session.refresh(await hostOf($))
    return next(e)
  })

  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    const rest = await next(e)
    const { Box, Button } = $.ui.resolve(e)
    return (
      <Box gap={1}>
        {rest}
        <Button key="dgt-toggle" label="🚗 DGT" plain onPress={act($, session.toggle)} />
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const view = await session.view(await hostOf($))
    if (view.kind === 'none') return next(e)
    const { Box, Text, Button, Image } = $.ui.resolve(e)
    if (view.kind === 'error') return <Text color="red">DGT: {view.error}</Text>

    const { picture } = view
    const size = picture && fitPicture(picture, Math.floor(e.props.bodyColumns / 3), Math.min(PICTURE_ROWS, e.props.maxRows))
    return (
      <Box gap={2}>
        {picture && size && <Image key="picture" source={{ png: picture.png }} {...size} alt={picture.alt} />}
        <Box flexDirection="column" flexShrink={1}>
          {/* Кнопки сверху: движок не нажимает те, что ушли за край полоски */}
          <Box gap={2}>
            {view.buttons.map(({ key, label }) => (
              <Button
                key={`b${key}`}
                hotkey={String(key)}
                plain
                label={label ?? '·'}
                onPress={act($, (host) => session.press(host, key))}
              />
            ))}
            {!picture && <Image key={PROBE} source={{ png: PIXEL }} columns={1} rows={1} alt=" " />}
          </Box>
          {view.rows.map(({ text, translation, tone }) => (
            <Text>
              <Text bold={tone === 'question'} dimColor={tone === 'note'} color={COLORS[tone]}>
                {text}
              </Text>
              {translation && <Text dimColor> — {translation}</Text>}
            </Text>
          ))}
        </Box>
      </Box>
    )
  })
}

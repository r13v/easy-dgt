// Рисует схемы дорожных ситуаций в public/scenes/<id вопроса>.svg, а их описания кладёт в src/data/scenes.json.
// Запуск: node scripts/scenes.js
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const W = 480
const H = 320
const ROOT = new URL('../public/', import.meta.url)
const C = { road: '#565b61', white: '#fff', yellow: '#ffcc1a', blue: '#2f7fd1', grass: '#a9c98b', walk: '#d3d0c8', skin: '#e8b48c' }
const PAINT = { blue: '#3f7fd6', red: '#d64541', green: '#3f9b52', white: '#f4f4f4', yellow: '#f4c430', orange: '#ee7f2d', grey: '#9aa3ad' }

// --- Примитивы. Начало координат слева сверху, «вперёд» значит вверх
const rect = (x, y, w, h, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`
const circle = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`
const path = (d, stroke, w, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" ${more}/>`
const shape = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`
const at = (x, y, rot, body, scale = 1) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})">${body}</g>`
const text = (x, y, s, size, fill, more = '') =>
  `<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-weight="700" font-size="${size}" text-anchor="middle" fill="${fill}" ${more}>${s}</text>`

const DASH = '26 18'
/** Линия вдоль дороги (v) или поперёк (h). dash: строка stroke-dasharray, пусто для сплошной */
const v = (x, { from = 0, to = H, dash = '', color = C.white, w = 4 } = {}) => path(`M${x} ${from}V${to}`, color, w, dash && `stroke-dasharray="${dash}"`)
const h = (y, { from = 0, to = W, dash = '', color = C.white, w = 4 } = {}) => path(`M${from} ${y}H${to}`, color, w, dash && `stroke-dasharray="${dash}"`)

const grass = rect(0, 0, W, H, C.grass)
const city = rect(0, 0, W, H, C.walk)
const vroad = (x1, x2, fill = C.road) => rect(x1, 0, x2 - x1, H, fill)
const hroad = (y1, y2, fill = C.road) => rect(0, y1, W, y2 - y1, fill)
const tree = (x, y, r = 20) => circle(x, y, r, '#5d8f4b') + circle(x - r / 4, y - r / 4, r * 0.6, '#74a85f')
const trees = (...list) => list.map(([x, y, r]) => tree(x, y, r)).join('')

// --- Транспорт, вид сверху
const blinkers = (side, dx, dy) => {
  const x = side === 'l' ? -dx : dx
  return side ? circle(x, -dy, 5, '#ff9d00', 'stroke="#fff"') + circle(x, dy, 5, '#ff9d00', 'stroke="#fff"') : ''
}
const car = (x, y, rot = 0, color = 'blue', { blink, arm, tu } = {}) =>
  at(x, y, rot,
    rect(-17, -33, 34, 66, PAINT[color], 'rx="9" stroke="#22262b" stroke-width="1.5"') +
    shape('M-13 -14Q0 -21 13 -14L11 -4H-11Z', '#26323d') + shape('M-11 17H11L13 25Q0 29 -13 25Z', '#26323d') +
    rect(-14, -32, 7, 4, '#fff6c2') + rect(7, -32, 7, 4, '#fff6c2') + rect(-14, 28, 7, 4, '#a3140f') + rect(7, 28, 7, 4, '#a3140f') +
    (arm ? path('M-15 0H-36', C.skin, 7, 'stroke-linecap="round"') : '') + blinkers(blink, 15, 28)) +
  (tu ? at(x, y + 7, 0, rect(-13, -9, 26, 17, '#fff', 'rx="4"') + text(0, 4.5, 'TÚ', 13, '#1c1e21')) : '')
const truck = (x, y, rot = 0, color = 'grey') =>
  at(x, y, rot, rect(-20, -56, 40, 28, PAINT[color], 'rx="5" stroke="#22262b" stroke-width="1.5"') + rect(-16, -51, 32, 9, '#26323d', 'rx="2"') +
    rect(-22, -26, 44, 86, '#e6e6e2', 'rx="2" stroke="#22262b" stroke-width="1.5"') + path('M-22 0H22M-22 28H22', '#b9b9b4', 1.5))
const van = (x, y, rot = 0, extra = '') =>
  at(x, y, rot, rect(-19, -40, 38, 80, '#f4f4f4', 'rx="6" stroke="#22262b" stroke-width="1.5"') + rect(-15, -33, 30, 11, '#26323d', 'rx="3"') + path('M0 -8V40', '#b9b9b4', 1.5) + extra)
const moto = (x, y, rot = 0, color = 'red', { blink } = {}) =>
  at(x, y, rot, rect(-3.5, -26, 7, 52, '#22262b', 'rx="3.5"') + rect(-6, -10, 12, 28, PAINT[color], 'rx="5"') + path('M-14 -13H14', '#22262b', 4, 'stroke-linecap="round"') +
    path('M-11 5L-13 -11M11 5L13 -11', '#39424c', 5, 'stroke-linecap="round"') + shape('M-12 8Q0 -4 12 8L9 15H-9Z', '#39424c') + circle(0, 2, 8, '#f4f4f4', 'stroke="#22262b"') + blinkers(blink, 10, 17))
const bike = (x, y, rot = 0) =>
  at(x, y, rot, rect(-2, -25, 4, 50, '#22262b', 'rx="2"') + path('M-11 -13H11', '#22262b', 3) + path('M-8 4L-10 -11M8 4L10 -11', C.skin, 4) + shape('M-10 7Q0 -3 10 7L8 14H-8Z', '#d64541') + circle(0, 1, 7, '#f4c430', 'stroke="#22262b"'))
const walker = (x, y, rot = 0) => at(x, y, rot, `<ellipse rx="14" ry="7" fill="#7a4fa3" stroke="#22262b"/>` + circle(0, 0, 6.5, '#5b3a21'))
const cone = (x, y) => circle(x, y, 8, '#f26a1b', 'stroke="#fff" stroke-width="2"') + circle(x, y, 3, '#fff')
const cones = (x, step = 45) => Array.from({ length: Math.ceil(H / step) }, (_, i) => cone(x, 20 + i * step)).join('')

// --- Разметка
const ARROW = {
  up: 'M-4 40V-14H-13L0 -42L13 -14H4V40Z',
  right: 'M-9 40V-10Q-9 -20 1 -20H4V-32L26 -15L4 2V-9H-1V40Z',
  back: 'M-11 42Q-12 8 0 -6L-9 -13L22 -34L16 3L8 -2Q-1 10 -1 42Z',
}
const arrow = (kind, x, y, scale = 1) => {
  const left = kind === 'left'
  return `<g transform="translate(${x} ${y}) scale(${left ? -scale : scale} ${scale})">${shape(ARROW[left ? 'right' : kind], C.white)}</g>`
}
const zebra = (y, x1, x2, height = 46) => {
  let s = ''
  for (let x = x1 + 8; x + 14 <= x2; x += 28) s += rect(x, y, 14, height, C.white)
  return s
}
/** Полоса со штриховкой в контуре d */
const hatch = (d, id) =>
  shape(d, C.road) + `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${Array.from({ length: 30 }, (_, i) => path(`M0 ${i * 26 - 200}L${W} ${i * 26 + 80}`, C.white, 9)).join('')}</g>` + path(d, C.white, 4)
const zigzag = (x) => {
  let d = `M${x} 30`
  for (let y = 60, i = 0; y <= 290; y += 26, i++) d += `L${x + (i % 2 ? 0 : -40)} ${y}`
  return path(d, C.yellow, 5)
}
const checker = (x, y, cols, rows, s) => {
  let r = ''
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) r += rect(x + i * s, y + j * s, s, s, (i + j) % 2 ? '#fff' : '#d22d27')
  return r
}
const curved = (d, color, w = 3) => path(d, color, w, 'stroke-dasharray="9 7"')
const tip = (x, y, rot, color = '#ffe45c') => at(x, y, rot, shape('M-9 6L0 -10L9 6Z', color))
/** Двусторонняя стрелка со знаком вопроса: расстояние, которое спрашивают */
const gap = (x1, y1, x2, y2) => {
  const a = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI + 90
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2]
  return path(`M${x1} ${y1}L${x2} ${y2}`, '#ffe45c', 3) + tip(x1, y1, a + 180) + tip(x2, y2, a) + circle(mx, my, 12, '#ffe45c') + text(mx, my + 6, '?', 17, '#1c1e21')
}

// --- Знаки и светофоры: вид спереди, во врезке
const card = (x, y, w, h2, body) => at(x, y, 0, rect(-w / 2, -h2 / 2, w, h2, '#fff', 'rx="10" stroke="#22262b" stroke-width="1.5"') + body)
/** Официальный знак из каталога BOE */
const sign = (code, x, y, size) =>
  `<image x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" href="data:image/png;base64,${readFileSync(new URL(`signs/${code}.png`, ROOT)).toString('base64')}"/>`
const signCard = (code, x, y, size = 84) => card(x, y, size + 14, size + 14, sign(code, 0, 0, size))
const LAMP = { red: '#ff3b30', amber: '#ffb300', green: '#2ecc55' }
const lamp = (y, on, glyph = '') => circle(0, y, 15, on && !glyph ? LAMP[on] : '#15181b', 'stroke="#4a5057" stroke-width="1.5"') + glyph
const box = (x, y, n, body, scale = 1) => at(x, y, 0, rect(-22, -18 * n - 4, 44, 36 * n + 8, '#2b3036', 'rx="9" stroke="#fff" stroke-width="2"') + body, scale)
/** Круглый светофор; on: red | amber | green | undefined (не работает) */
const light = (x, y, on, scale = 1) => box(x, y, 3, ['red', 'amber', 'green'].map((c, i) => lamp(i * 36 - 36, c === on && c)).join(''), scale)
const greenArrow = (y) => lamp(y, 'green', at(0, y, 90, shape('M0 -11L9 0H3.5V10H-3.5V0H-9Z', LAMP.green)))
const lightArrow = (x, y, scale = 1) => light(x, y, 'red', scale) + at(x, y, 0, at(44, 36, 0, rect(-21, -20, 42, 40, '#2b3036', 'rx="9" stroke="#fff" stroke-width="2"') + greenArrow(0)), scale)
const laneLight = (x, y, open) =>
  at(x, y, 0, rect(-19, -19, 38, 38, '#15181b', 'rx="4" stroke="#fff" stroke-width="2"') +
    (open ? shape('M0 13L-12 0H-4V-13H4V0H12Z', LAMP.green) : path('M-10 -10L10 10M10 -10L-10 10', LAMP.red, 5)))
const cycle = (color, s = 1) =>
  at(0, 0, 0, circle(-13, 6, 9, 'none', `stroke="${color}" stroke-width="3"`) + circle(13, 6, 9, 'none', `stroke="${color}" stroke-width="3"`) + path('M-13 6L-5 -8H9L13 6M-5 -8L1 6H-13M1 6L9 -8M-9 -11H-2M9 -8L7 -14H13', color, 3, 'stroke-linejoin="round"'), s)

// --- Люди, вид спереди и сзади
const person = (x, y, { jacket, legs = '#2b3350', head, arms }) =>
  at(x, y, 0, rect(-20, 40, 17, 78, legs, 'rx="5"') + rect(3, 40, 17, 78, legs, 'rx="5"') + rect(-23, 112, 21, 10, '#15181b', 'rx="4"') + rect(2, 112, 21, 10, '#15181b', 'rx="4"') +
    arms + rect(-27, -36, 54, 84, jacket, 'rx="11"') + rect(-27, 6, 54, 9, '#e9f56a') + circle(0, -56, 18, C.skin) + head)
const rearMoto = (x, y, { arm, blink } = {}) =>
  at(x, y, 0, rect(-13, 40, 26, 84, '#15181b', 'rx="12"') + rect(-22, 20, 44, 48, PAINT.blue, 'rx="9"') + rect(-13, 60, 26, 18, '#f4f4f4', 'stroke="#22262b"') + rect(-10, 28, 20, 9, '#c4211b', 'rx="3"') +
    circle(-31, 42, 7, '#8a5a1a') + circle(31, 42, blink === 'r' ? 11 : 7, blink === 'r' ? '#ffa800' : '#8a5a1a', blink === 'r' ? 'stroke="#fff3c4" stroke-width="4"' : '') +
    path('M-52 -4H52', '#22262b', 6, 'stroke-linecap="round"') + path('M20 -40L38 -22L46 -6', '#d64541', 14, 'stroke-linejoin="round" stroke-linecap="round"') +
    (arm === 'side' ? path('M-20 -40H-78', '#d64541', 14, 'stroke-linecap="round"') + `<ellipse cx="-92" cy="-40" rx="12" ry="6" fill="${C.skin}"/>`
      : path('M-20 -40H-56V-78', '#d64541', 14, 'stroke-linejoin="round" stroke-linecap="round"') + `<ellipse cx="-56" cy="-94" rx="7" ry="12" fill="${C.skin}"/>`) +
    rect(-27, -52, 54, 78, '#d64541', 'rx="13"') + circle(0, -72, 21, '#f4f4f4', 'stroke="#22262b" stroke-width="1.5"') + path('M-20 -72H20', PAINT.blue, 7))

// --- Типовые дороги
/** Две полосы навстречу, обочины с обеих сторон. Центры полос: 200 и 280 */
const country = ({ mid = v(240, { dash: DASH }), edge = {}, shoulder = 30 } = {}) => grass + vroad(160 - shoulder, 320 + shoulder) + (shoulder ? v(160, edge) + v(320, edge) : '') + mid
/** Улица с тротуарами */
const street = (mid = v(240, { dash: DASH })) => city + vroad(150, 330) + mid
/** Половина автомагистрали: полосы по 80 вправо от x=130, слева разделитель */
const motorway = (lanes = 2) => {
  const end = 130 + lanes * 80
  return grass + vroad(110, end + 40) + rect(96, 0, 6, H, '#8b9299') + vroad(0, 86) + v(76) + v(20, { dash: DASH }) + v(130) + v(end) +
    Array.from({ length: lanes - 1 }, (_, i) => v(210 + i * 80, { dash: DASH })).join('')
}
/** Перекрёсток: вертикальная дорога 160–320, поперечная 70–210 */
const cross = ({ base = city, side = C.road, top = true, stop = '' } = {}) =>
  base + hroad(70, 210, side) + rect(160, top ? 0 : 70, 160, H - (top ? 0 : 70), C.road) +
  (side === C.road ? h(140, { to: 152, dash: DASH }) + h(140, { from: 328, dash: DASH }) : '') +
  v(240, { from: 222, dash: DASH }) + (top ? v(240, { to: 58, dash: DASH }) : '') + stop
const stopLine = h(222, { from: 244, to: 318, w: 10 })
const kerb = (dash) => street() + v(324, { color: C.yellow, w: 6, dash })
/** Дополнительная полоса между конусами: крайние машины едут по обочинам */
const extraLane = (middle) =>
  grass + vroad(110, 370) + v(150) + v(330) + v(240, { dash: DASH }) + cones(196) + car(152, 90, 180, 'grey') + car(152, 250, 180, 'white') + car(328, 210, 0, 'grey') + middle
/** Полоса встречной дороги, открытая для движения вверх */
const contraflow = (more = '') =>
  grass + vroad(70, 410) + v(85) + v(395) + v(162, { dash: DASH }) + v(236) + v(244) + v(318, { dash: DASH }) + cones(162) +
  car(123, 90, 180, 'grey') + car(200, 130, 0, 'green') + car(281, 230, 0, 'blue', { tu: true }) + car(357, 80, 0, 'white') + more
const doubleLine = v(236) + v(244)
const reversible = (x) => v(x - 4, { dash: '16 12' }) + v(x + 4, { dash: '16 12' })
const parked = (x) => [40, 120, 200, 280].map((y, i) => car(x, y, 0, ['grey', 'red', 'white', 'green'][i])).join('')
/** Сужение: две полосы сходятся в одну */
const narrow = grass + shape('M160 0H320V60Q320 100 282 105V215Q320 220 320 260V320H160V260Q160 220 198 215V105Q160 100 160 60Z', C.road) + v(240, { to: 50, dash: '20 14' }) + v(240, { from: 270, dash: '20 14' })

// --- Схемы: id вопроса → [рисунок, описание для скринридера]
const zig = [city + vroad(150, 330) + v(240, { dash: DASH }) + zigzag(322), 'Улица, у правого бордюра жёлтая зигзагообразная линия']
const yellow = [kerb(''), 'Улица, вдоль правого бордюра сплошная жёлтая линия']
const greenRight = [
  cross({ stop: stopLine }) + car(110, 175, 90, 'red') + car(280, 285, 0, 'blue', { blink: 'r', tu: true }) + lightArrow(395, 70, 0.95),
  'Перекрёсток. На светофоре красный и зелёная стрелка направо. Слева по поперечной дороге едет машина',
]
const armLeft = [cross() + car(280, 262, 0, 'blue', { arm: true, blink: 'r' }), 'Машина перед перекрёстком: водитель вытянул левую руку, а мигает правый поворотник']
const wide = [
  grass + vroad(140, 340) + v(155) + v(325) + v(240, { dash: '18 14', w: 13 }) + car(198, 210, 0, 'blue', { tu: true }),
  'Дорога, крайняя правая полоса отделена широкой прерывистой линией',
]
const shoulderRoad = [country({ shoulder: 46 }) + car(280, 240, 0, 'blue', { tu: true }), 'Загородная дорога с широкой обочиной']
const turnArrow = arrow('back', 240, 120)
const lights = (left, right) => light(90, 85, left, 0.9) + light(400, 85, right, 0.9)
const twoLaneCorner = city + hroad(60, 180) + vroad(160, 320) + h(120, { to: 152, dash: DASH }) + h(120, { from: 328, dash: DASH }) + v(240, { from: 192, w: 4 }) + h(192, { from: 162, to: 318, w: 9 })

const SCENES = {
  // Уже были в базе
  5: [cross() + [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
    const a = i * 32
    return path(`M${160 + Math.max(0, a - 140)} ${Math.min(210, 70 + a)}L${Math.min(320, 160 + a)} ${70 + Math.max(0, a - 160)}M${160 + Math.max(0, a - 140)} ${Math.max(70, 210 - a)}L${Math.min(320, 160 + a)} ${210 - Math.max(0, a - 160)}`, C.yellow, 4)
  }).join('') + path('M160 70H320V210H160Z', C.yellow, 4), 'Перекрёсток, расчерченный жёлтой сеткой'],
  33: [grass + shape('M130 0H290V320H130Z', C.road) + shape('M290 200L360 110V0H450V140L290 320Z', '#c9b98f') + checker(294, 150, 5, 4, 17) + v(145) + v(210, { dash: DASH }) + v(286, { to: 130 }) + v(286, { from: 250 }), 'Справа от дороги клетчатая бело-красная разметка, за ней полоса с гравием'],
  41: [cross({ stop: stopLine }) + car(280, 275, 0, 'blue', { tu: true }), 'Поперёк полосы перед перекрёстком сплошная белая линия'],
  47: [motorway(3) + `<g transform="translate(250 150) scale(1 2.1)">${text(0, 0, '60', 40, C.white)}</g>` + car(250, 265, 0, 'blue', { tu: true }) + car(330, 200, 0, 'white'), 'Три полосы, на средней нарисовано число 60'],
  53: [narrow + car(240, 122, 180, 'red') + car(240, 198, 0, 'blue'), 'Две машины встретились посередине узкого участка'],
  110: [country({ shoulder: 46 }) + moto(280, 270, 0, 'green'), 'Загородная дорога с обочиной, едет мопед'],
  113: [grass + shape('M110 0H270V320H110Z', C.road) + shape('M270 320H345V260L460 0H340L270 150Z', C.road) + hatch('M266 238V58H332Z', 'z') + v(120) + v(190, { dash: DASH }) + car(228, 270, 0, 'blue', { tu: true }), 'Развилка, между дорогами треугольник с косыми белыми полосами'],
  183: [cross({ stop: h(222, { from: 246, to: 318, w: 10, dash: '14 10' }) }) + car(280, 275, 0, 'blue', { tu: true }), 'Поперёк полосы перед перекрёстком прерывистая белая линия'],
  186: [contraflow(signCard('p-18', 440, 60, 60)), 'Ремонт дороги: одна полоса встречной стороны отделена конусами, по ней едут в нашу сторону'],
  191: [country({ mid: doubleLine }) + car(280, 230, 0, 'blue', { tu: true }), 'Посередине дороги двойная сплошная линия'],
  208: [motorway(3) + rect(120, 60, 270, 6, '#2b3036') + laneLight(170, 63, false) + laneLight(250, 63, true) + laneLight(330, 63, true) + car(250, 250, 0, 'blue', { tu: true }), 'Над полосами светофоры: красный крест и зелёные стрелки вниз'],
  210: [street(v(240, { to: 90, dash: DASH }) + v(240, { from: 180, dash: DASH })) + zebra(110, 150, 330) + walker(352, 133, 90) + car(285, 250, 0, 'blue', { tu: true }) + light(420, 85, undefined, 0.95), 'Пешеход у перехода, светофор не горит'],
  239: [street() + [20, 110, 200].map((y) => path(`M330 ${y}H285V${y + 90}H330`, C.blue, 5)).join('') + car(309, 65, 0, 'grey'), 'Места для стоянки у бордюра, обведённые синими линиями'],
  261: [country() + car(280, 170, 0, 'grey') + moto(205, 165, 0, 'red') + gap(218, 175, 262, 175), 'Мотоцикл обгоняет машину, между ними знак вопроса'],
  353: [country({ mid: v(240, { dash: '26 8' }) }) + car(280, 230, 0, 'blue', { tu: true }), 'Посередине дороги прерывистая линия с очень короткими промежутками'],
  391: [country({ mid: v(240) }) + truck(280, 90) + car(280, 250, 0, 'blue', { tu: true }), 'Перед машиной грузовик, посередине дороги сплошная линия'],
  401: [cross({ base: grass, stop: stopLine }) + car(280, 280, 0, 'blue', { tu: true }) + signCard('r-2', 400, 268), 'Перекрёсток со знаком STOP и поперечной линией'],
  429: [grass + vroad(160, 320) + v(240, { dash: DASH }) + trees([60, 60], [90, 220, 26], [440, 70], [430, 270, 24]) + car(280, 220, 0, 'blue', { tu: true }), 'Загородная дорога без обочины, справа трава'],
  437: [city + hroad(0, 110) + h(55, { dash: DASH }) + hroad(132, 172, '#b5493a') + h(134, { w: 3 }) + h(170, { w: 3 }) + vroad(0, 0) + rect(190, 110, 100, 22, C.road) + rect(190, 172, 100, 148, C.road) + bike(110, 152, 90) + car(240, 245, 0, 'blue', { tu: true }) + at(400, 152, 0, cycle('#fff', 0.8)), 'Машина выезжает на главную дорогу через велодорожку, по ней едет велосипедист'],
  447: [street('') + car(240, 230, 0, 'blue', { tu: true }) + signCard('s-11', 410, 80), 'Улица с односторонним движением без разметки'],
  472: [grass + vroad(110, 370) + v(125) + v(355) + v(202, { dash: DASH }) + v(278, { dash: DASH }) + rect(0, 60, 125, 70, C.road) + car(163, 220, 180, 'grey') + car(317, 250, 0, 'blue', { blink: 'l', tu: true }), 'Дорога в обе стороны с тремя полосами, слева примыкает другая дорога'],
  480: [grass + vroad(130, 350) + box(240, 150, 1, lamp(0, false) + rect(-11, -2.5, 22, 5, '#fff'), 3.4), 'Светофор: белая горизонтальная полоса на чёрном круге'],
  496: [cross({ base: grass, side: '#c4a26a' }) + car(200, 40, 180, 'white') + car(280, 275, 0, 'blue') + car(410, 105, -90, 'red'), 'Асфальтовая дорога пересекается с грунтовой'],
  508: [country({ mid: v(235) + v(245, { dash: DASH }) }) + car(200, 90, 180, 'red') + car(280, 230, 0, 'blue'), 'Посередине дороги рядом сплошная и прерывистая линии'],
  517: [grass + shape('M110 0H270V320H110Z', C.road) + shape('M270 0H345V60L460 320H340L270 170Z', C.road) + v(120) + v(190, { dash: DASH }) + v(266, { to: 78, dash: '16 12', w: 7 }) + hatch('M266 82L266 262L332 262Z', 'z') + car(376, 245, -24, 'blue', { blink: 'l', tu: true }) + car(228, 270, 0, 'grey'), 'Въезд на автомагистраль, между ней и полосой разгона заштрихованный треугольник'],
  529: wide,
  532: [street('') + parked(309) + van(262, 160), 'Фургон стоит вторым рядом рядом с припаркованными машинами'],
  560: [grass + vroad(160, 320) + rect(0, 60, 160, 80, C.road) + car(280, 255, 0, 'blue', { blink: 'l', tu: true }) + car(200, 40, 180, 'grey'), 'Дорога без разметки, слева примыкает другая дорога'],
  565: [extraLane(car(240, 130, 0, 'orange')), 'Дополнительная полоса по центру, отделённая конусами'],
  576: [narrow + moto(200, 28, 180, 'red') + car(280, 290, 0, 'blue'), 'К узкому участку с двух сторон подъезжают мотоцикл и машина'],
  616: zig,
  660: [cross({ base: grass }) + car(280, 285, 0, 'blue', { tu: true }) + signCard('r-2', 400, 268), 'Перекрёсток со знаком STOP, поперечной линии нет'],
  667: [motorway(2) + cones(210, 38) + car(250, 230, 0, 'blue', { tu: true }), 'По линии между полосами стоят конусы'],
  669: [motorway(2) + [30, 110, 190].map((y, i) => car(170, y, 0, ['red', 'white', 'grey'][i]) + car(250, y + 5, 0, ['grey', 'yellow', 'green'][i])).join('') + car(250, 277, 0, 'blue', { tu: true }) + car(170, 272, 0, 'orange'), 'Пробка в двух полосах, обочина справа свободна'],
  671: armLeft,
  673: [cross() + car(280, 265, 0, 'blue', { tu: true }) + car(400, 105, -90, 'red') + car(80, 175, 90, 'white') + light(400, 262, undefined, 0.85), 'Перекрёсток, светофор не горит, машины подъезжают справа и слева'],
  697: [grass + vroad(130, 350) + box(240, 160, 3, lamp(-36, 'red') + at(0, -36, 90, shape('M0 -12L9 0H3V11H-3V0H-9Z', '#15181b')) + lamp(0) + lamp(36), 2.2), 'Светофор: чёрная стрелка направо на красном сигнале'],
  700: yellow,
  713: armLeft,
  715: [country({ shoulder: 40 }) + rect(0, 60, 122, 80, C.road) + moto(280, 260, 0, 'green', { blink: 'l' }), 'Мопед на загородной дороге хочет повернуть налево'],
  728: shoulderRoad,
  729: yellow,
  481: [country({ shoulder: 46, edge: { dash: '14 12' } }) + car(280, 240, 0, 'blue', { tu: true }), 'Дорога с обочиной, линия края прерывистая'],
  598: shoulderRoad,
  755: [city + vroad(100, 380) + v(240) + car(135, 60, 180, 'grey') + car(275, 260, 0, 'blue', { tu: true }), 'Широкая улица, размечена только середина'],
  762: [grass + vroad(120, 360) + v(130) + v(350) + cone(150, 285) + cone(150, 235) + cone(150, 185) +
    person(270, 160, { jacket: '#f26a1b', arms: path('M-22 -24L-52 -10L-50 -48', '#4b86c6', 13, 'stroke-linejoin="round" stroke-linecap="round"') + path('M22 -24L38 20', '#4b86c6', 13, 'stroke-linecap="round"') + path('M-50 -40V-70', '#8b9299', 5), head: shape('M-19 -58A19 19 0 0 1 19 -58Z', '#f4c430') }) + '<clipPath id="o"><path d="M208 38H232L250 56V80L232 98H208L190 80V56Z"/></clipPath><g clip-path="url(#o)">' + sign('r-2', 220, 68, 62) + '</g>', 'Дорожный рабочий в жилете держит табличку STOP'],
  765: [kerb('20 14'), 'Улица, вдоль правого бордюра прерывистая жёлтая линия'],
  793: [country({ mid: doubleLine }) + car(200, 100, 180, 'grey') + car(280, 220, 0, 'blue'), 'Посередине дороги двойная сплошная линия'],
  799: greenRight,
  803: [street('') + parked(309) + car(264, 160, 0, 'orange'), 'Машина стоит вторым рядом рядом с припаркованными'],
  559: [cross({ stop: stopLine }) + car(280, 285, 0, 'blue', { tu: true }) + light(400, 80, 'amber', 0.95), 'Перекрёсток, на светофоре горит жёлтый'],

  // Возвращённые вопросы журнала
  592: yellow,
  924: [grass + path('M250 330C250 210 230 170 120 120S20 40 10 -20', C.road, 150) + path('M250 330C250 210 230 170 120 120S20 40 10 -20', C.white, 4, `stroke-dasharray="${DASH}"`) + trees([60, 230, 38], [110, 270, 34], [130, 215, 30], [30, 180, 30], [240, 60, 36], [300, 110, 34], [180, 30, 30], [370, 170, 34], [390, 260, 38]) + car(290, 265, 0, 'white') + curved('M290 222C290 165 215 190 215 268', '#ffe45c', 4) + tip(215, 276, 180), 'Поворот, закрытый деревьями. Машина хочет развернуться'],
  925: [city + vroad(90, 390) + reversible(190) + reversible(290) + rect(80, 50, 320, 6, '#2b3036') + laneLight(140, 53, false) + laneLight(240, 53, true) + laneLight(340, 53, true) + car(140, 130, 180, 'grey') + car(240, 240, 0, 'blue', { tu: true }) + car(340, 170, 0, 'white'), 'Средняя полоса с двух сторон отделена двойными прерывистыми линиями'],
  926: [country() + car(280, 65, 0, 'red') + car(280, 262, 0, 'blue', { tu: true }) + gap(280, 110, 280, 218), 'Две машины едут друг за другом, между ними знак вопроса'],
  927: greenRight,
  928: zig,
  929: [contraflow(), 'Одна полоса встречной стороны отделена конусами, по ней едут в нашу сторону'],
  930: yellow,
  931: [grass + vroad(160, 320) + rect(320, 40, 160, 80, C.road) + v(240, { dash: DASH }) + car(280, 270, 0, 'blue', { tu: true }) + rect(396, 260, 6, 60, '#8b9299') + card(400, 214, 100, 170, sign('p-1a', 0, -42, 78) + circle(0, 42, 32, '#fff', 'stroke="#d22d27" stroke-width="9"') + text(0, 53, '80', 30, '#15181b')), 'На одном столбе знак примыкания дороги справа и ограничение 80, впереди примыкание'],
  932: [motorway(2) + truck(250, 95, 0, 'red') + car(250, 235, 0, 'white') + car(170, 250, 0, 'green'), 'Автомагистраль: зелёная машина в левой полосе, в правой белая машина и грузовик'],
  933: [city + hroad(210, 320) + zebra(228, 0, W, 34) + rect(0, 204, W, 6, '#a9a69d') +
    person(240, 160, { jacket: '#27356b', legs: '#1d2747', arms: path('M-22 -25H-88M22 -25H88', '#27356b', 15, 'stroke-linecap="round"') + circle(-100, -25, 9, '#fff', 'stroke="#22262b"') + circle(100, -25, 9, '#fff', 'stroke="#22262b"'), head: shape('M-20 -62Q0 -86 20 -62Z', '#27356b') + rect(-22, -63, 44, 6, '#f4f4f4', 'rx="3"') }), 'Регулировщик лицом к нам, обе руки вытянуты в стороны'],
  934: [motorway(2) + car(250, 230, 0, 'blue', { tu: true }) + signCard('s-1', 420, 80), 'Автомагистраль, знак autopista'],
  935: [country({ mid: v(240, { to: 60, dash: DASH }) + v(240, { from: 180, dash: DASH }) }) + turnArrow, 'На оси дороги между штрихами стрелка, изогнутая вправо'],
  936: [country() + car(200, 235, 0, 'white') + car(280, 262, 0, 'green') + truck(200, 40, 180, 'red'), 'Белая машина обгоняет зелёную, навстречу едет грузовик'],
  937: [extraLane(car(240, 170, 0, 'blue')), 'Ряд конусов на дороге, машины едут в том числе по обочинам'],
  938: [rect(0, 0, W, H, '#cfe6f5') + shape('M0 290C120 285 170 150 290 150S420 285 480 290V320H0Z', C.grass) + path('M0 290C120 285 170 150 290 150S420 285 480 290', C.road, 14) + ['white', 'yellow'].map((c, i) => at([112, 196][i], [240, 164][i], [-42, -38][i], rect(-34, -15, 68, 16, PAINT[c], 'rx="6" stroke="#22262b" stroke-width="1.5"') + shape('M-20 -15L-12 -28H10L20 -15Z', PAINT[c], 'stroke="#22262b" stroke-width="1.5"') + shape('M-14 -16L-9 -25H8L14 -16Z', '#26323d') + circle(-19, 2, 8, '#15181b') + circle(19, 2, 8, '#15181b'))).join(''), 'Вид сбоку: белая машина едет за жёлтой на подъём, за вершиной ничего не видно'],
  939: [country({ mid: v(240, { to: 60, dash: DASH }) + v(240, { from: 180, dash: DASH }) }) + turnArrow + car(200, 260, 0, 'blue', { tu: true }), 'Машина в левой полосе, впереди на оси дороги стрелка, изогнутая вправо'],
  940: [city + hroad(0, 70) + h(35, { dash: DASH }) + vroad(150, 350) + v(155) + v(250) + h(84, { from: 157, to: 248, w: 9 }) + `<g transform="translate(203 128) scale(.8 1.4)">${text(0, 0, 'STOP', 30, C.white)}</g>` + arrow('left', 205, 172, 0.75) + car(203, 262, 0, 'green') + car(300, 250, 0, 'white'), 'На левой полосе написано STOP и стрелка налево. Белая машина в правой полосе'],
  941: [extraLane(car(240, 110, 0, 'orange') + moto(240, 250, 0, 'yellow')), 'Оранжевая машина в дополнительной полосе между конусами'],
  942: [grass + vroad(90, 390) + v(100) + v(380) + v(180, { dash: DASH }) + v(262) + v(304) + Array.from({ length: 7 }, (_, i) => shape(`M264 ${i * 50 + 6}L283 ${i * 50 - 8}L302 ${i * 50 + 6}V${i * 50 + 24}L283 ${i * 50 + 10}L264 ${i * 50 + 24}Z`, C.white)).join('') + car(221, 230, 0, 'orange', { tu: true }), 'Справа от машины полоса с белыми уголками между сплошными линиями'],
  943: [cross({ stop: stopLine }) + car(280, 285, 0, 'blue', { tu: true }) + light(385, 80, 'red', 0.95) + signCard('r-2', 435, 262, 66), 'Перекрёсток: на светофоре красный, рядом знак STOP'],
  944: [street(v(240, { to: 110, dash: DASH }) + v(240, { from: 215, dash: DASH })) + zebra(130, 150, 330, 62), 'Поперёк улицы ряд широких белых полос'],
  945: [motorway(2) + truck(250, 90) + car(170, 235, 0, 'blue', { tu: true }) + signCard('s-1', 420, 80), 'Автомагистраль: машина слева догоняет грузовик'],
  946: [twoLaneCorner + car(200, 245, 0, 'blue') + car(280, 245, 0, 'yellow', { blink: 'r' }) + lights('red', 'green'), 'Две полосы. Слева светофор красный, справа зелёный. Жёлтая машина в правой полосе'],
  947: [country() + rect(0, 50, 132, 80, C.road) + car(280, 240, 0, 'white', { blink: 'l' }), 'Белая машина хочет повернуть налево на двусторонней дороге'],
  948: [street(v(240, { to: 100, dash: DASH }) + v(240, { from: 225, dash: DASH })) + rect(150, 128, 180, 66, C.blue) + h(122, { from: 154, to: 330, w: 11, dash: '14 12' }) + h(200, { from: 154, to: 330, w: 11, dash: '14 12' }) + at(285, 160, 0, cycle('#fff', 1.1)), 'Поперёк улицы синяя полоса с рисунком велосипеда между двумя прерывистыми линиями'],
  949: [country() + trees([60, 60], [420, 70, 24], [440, 250]) + car(280, 240, 0, 'blue', { tu: true }), 'Загородная дорога с обочинами'],
  950: [extraLane(car(240, 120, 0, 'blue') + car(240, 270, 0, 'green')), 'Дополнительная полоса между конусами'],
  951: [city + hroad(170, 320) + h(245, { dash: DASH }) + rearMoto(250, 180, { arm: 'side', blink: 'r' }), 'Мотоциклист со спины: левая рука вытянута в сторону, а мигает правый поворотник'],
  952: [cross({ base: grass, top: false }) + car(280, 285, 0, 'blue', { tu: true }) + signCard('r-2', 400, 268), 'Т-образный перекрёсток со знаком STOP'],
  953: [city + box(240, 160, 2, lamp(-18, 'red', at(0, -18, 0, cycle(LAMP.red, 0.52))) + lamp(18), 3.3), 'Светофор с красным силуэтом велосипеда'],
  954: wide,
  955: [motorway(2) + truck(250, 90) + car(170, 105, 0, 'green') + car(250, 265, 0, 'white'), 'Автомагистраль: зелёная машина в левой полосе обгоняет грузовик'],
  956: [twoLaneCorner + arrow('up', 200, 285, 0.6) + arrow('right', 280, 285, 0.6) + car(200, 230, 0, 'blue') + car(280, 230, 0, 'yellow') + lights('red', 'green'), 'Две полосы, на правой стрелка направо, в ней жёлтая машина'],
  957: [country({ mid: doubleLine }) + bike(302, 90) + car(280, 235, 0, 'blue', { tu: true }), 'Впереди велосипедист, посередине дороги двойная сплошная линия'],
  958: [grass + hroad(170, 320) + h(245, { dash: DASH }) + rearMoto(250, 190, { arm: 'up' }), 'Мотоциклист со спины: левая рука согнута в локте и поднята вверх'],
}

const out = new URL('scenes/', ROOT)
rmSync(out, { recursive: true, force: true })
mkdirSync(out)
for (const [id, [body]] of Object.entries(SCENES)) {
  writeFileSync(new URL(`${id}.svg`, out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${body}</svg>\n`)
}
const alts = Object.fromEntries(Object.entries(SCENES).map(([id, [, alt]]) => [id, alt]))
writeFileSync(new URL('../src/data/scenes.json', import.meta.url), `${JSON.stringify(alts, null, 1)}\n`)

// Терминал не рисует SVG, поэтому плагину для агентов нужны PNG. Конвертирует sips, он есть только в macOS
const png = new URL('../core/scenes/', import.meta.url)
rmSync(png, { recursive: true, force: true })
mkdirSync(png)
const svgs = Object.keys(SCENES).map((id) => fileURLToPath(new URL(`${id}.svg`, out)))
execFileSync('sips', ['-s', 'format', 'png', ...svgs, '--out', fileURLToPath(png)], { stdio: 'ignore' })

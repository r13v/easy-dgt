// Озвучка голосом устройства. Во встроенных браузерах некоторых приложений speechSynthesis нет
const synth: SpeechSynthesis | undefined = window.speechSynthesis
// Первый вызов запускает загрузку списка голосов, без него он может быть пустым к первому нажатию
synth?.getVoices()

/** Механические голоса Apple: есть на каждом устройстве и стоят в списке раньше обычных */
const ROBOTIC = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/
/** Меньше значит лучше: живой голос важнее, затем локальный, он работает офлайн */
const rank = (v: SpeechSynthesisVoice) => (ROBOTIC.test(v.name) ? 2 : 0) + (v.localService ? 0 : 1)

/** Фраза, которую браузер сейчас читает. Ссылка ещё и не даёт удалить её во время чтения */
let current: SpeechSynthesisUtterance | undefined
/** Фраза, которая ждёт остановки текущей: speak() сразу после cancel() Chrome теряет */
let next: SpeechSynthesisUtterance | undefined

function start(utterance: SpeechSynthesisUtterance) {
  current = utterance
  utterance.onend = utterance.onerror = () => {
    if (current !== utterance) return
    current = undefined
    if (next) start(next)
  }
  next = undefined
  synth!.speak(utterance)
}

export function stopSpeech() {
  next = undefined
  synth?.cancel()
}

/** Читает текст на кастельяно, повторный вызов с тем же текстом останавливает. false: на устройстве нет голоса es-ES */
export function speak(text: string): boolean {
  // Android пишет код языка через подчёркивание: es_ES
  const [voice] = (synth?.getVoices() ?? []).filter((v) => v.lang.replace('_', '-') === 'es-ES').sort((a, b) => rank(a) - rank(b))
  if (!synth || !voice) return false
  // Система может оборвать речь без события: звонок, блокировка экрана
  if (!synth.speaking && !synth.pending) current = next = undefined
  const repeated = (next ?? current)?.text === text
  if (current) stopSpeech()
  if (repeated) return true
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.voice = voice
  utterance.lang = 'es-ES'
  utterance.rate = 0.85
  if (current) next = utterance
  else start(utterance)
  return true
}

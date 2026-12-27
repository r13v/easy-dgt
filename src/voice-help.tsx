type Help = { os: string; steps: string[]; note: string }

// Пути из справки Apple, Google и Microsoft. Второе название для устройств на английском
const IOS: Help = {
  os: 'iPhone и iPad',
  steps: [
    'Настройки (Settings)',
    'Универсальный доступ (Accessibility)',
    'Чтение вслух (Read & Speak), в старых версиях Устный контент (Spoken Content)',
    'Голоса (Voices)',
    'Испанский (Spanish): скачай голос для Испании (Spain) и выбери его',
  ],
  note: 'Голоса Siri сайтам недоступны.',
}
const ANDROID: Help = {
  os: 'Android',
  steps: [
    'Настройки (Settings)',
    'Специальные возможности (Accessibility)',
    'Синтез речи (Text-to-speech output)',
    'Шестерёнка у синтезатора Google',
    'Установка голосовых данных (Install voice data)',
    'Испанский, Испания (Spanish, Spain): скачай голос',
  ],
  note: 'Если пункта нет на месте, найди «Синтез речи» поиском по настройкам.',
}
const MAC: Help = {
  os: 'Mac',
  steps: [
    'Системные настройки (System Settings)',
    'Универсальный доступ (Accessibility)',
    'Чтение вслух (Read & Speak), в старых версиях Устный контент (Spoken Content)',
    'Кнопка ⓘ у «Голос системы» (System voice)',
    'Испанский, Испания (Spanish, Spain): скачай голос, например Mónica',
  ],
  note: 'Менять сам голос системы не нужно. Браузер закрывается через ⌘Q.',
}
const WINDOWS: Help = {
  os: 'Windows',
  steps: [
    'Параметры (Settings)',
    'Время и язык (Time & language)',
    'Голосовые функции (Speech)',
    'Управление голосами (Manage voices): Добавить голоса (Add voices)',
    'Испанский, Испания (Spanish, Spain)',
  ],
  note: '',
}

function detect(): Help | undefined {
  const ua = navigator.userAgent
  // iPad представляется как Mac, но у Mac нет сенсорного экрана
  if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return IOS
  if (/Android/.test(ua)) return ANDROID
  if (/Macintosh/.test(ua)) return MAC
  if (/Windows/.test(ua)) return WINDOWS
}
const help = detect()

/** Как установить испанский голос в системе, на которой открыт сайт */
export function VoiceHelp() {
  return help && (
    <details class="voice-help">
      <summary>Как установить испанский голос на {help.os}</summary>
      <ol>{help.steps.map((step) => <li key={step}>{step}</li>)}</ol>
      <p>Потом полностью закрой браузер и открой снова, иначе он может читать с английским акцентом. {help.note}</p>
    </details>
  )
}

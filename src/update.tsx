import { useEffect, useState } from 'preact/hooks'

type State = { done: number; total: number } | 'failed' | 'ready'

// Во встроенных браузерах некоторых приложений его нет
const sw: ServiceWorkerContainer | undefined = navigator.serviceWorker
/** Страницей уже управляет воркер, значит скачивается обновление, а не первая копия для офлайна */
let installed = Boolean(sw?.controller)

/** Ход скачивания сайта в кэш. Сообщения присылает sw.js */
export function Update() {
  const [state, setState] = useState<State>()
  useEffect(() => {
    if (!sw) return
    sw.onmessage = ({ data }) => setState(data)
    sw.oncontrollerchange = () => {
      setState(installed ? 'ready' : undefined)
      installed = true
    }
    // В dev-режиме sw.js нет, его создаёт сборка
    if (!import.meta.env.PROD) return
    sw.register('./sw.js').then((registration) => {
      // Приложение на телефоне может неделями не перезагружаться, поэтому новую версию ищем при каждом возвращении
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) registration.update()
      })
    })
  }, [])

  if (!state) return null
  return (
    <div class="update" role="status">
      {state === 'ready' ? (
        <>
          Новая версия готова
          <button class="primary" onClick={() => location.reload()}>Обновить</button>
        </>
      ) : state === 'failed' ? (
        'Не всё скачалось. Продолжу при следующем открытии.'
      ) : (
        <label>
          {installed ? 'Скачиваю новую версию' : 'Скачиваю для работы без интернета'}: {state.done} из {state.total}
          <progress value={state.done} max={state.total} />
        </label>
      )}
    </div>
  )
}

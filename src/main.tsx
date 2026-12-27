import { render } from 'preact'
import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { EXAM_QUESTIONS, QUESTIONS, SCENES, TOPICS, WORDS, source, type Question } from './data'
import { clearPlace, loadPlace, savePlace, type Exam as ExamPlace, type Place, type Study as StudyPlace } from './place'
import { isLearned, isMistake, record, shuffle, studyOrder } from './progress'
import { speak, stopSpeech } from './speech'
import { VoiceHelp } from './voice-help'
import './style.css'

const EXAM_SIZE = 30
const EXAM_MINUTES = 30
const EXAM_MAX_ERRORS = 3
const LETTERS = ['A', 'B', 'C']

type Screen = { name: 'home' } | Place

function App() {
  const [screen, setScreen] = useState<Screen>(() => loadPlace() ?? { name: 'home' })
  const show = (s: Screen) => {
    setScreen(s)
    scrollTo(0, 0)
  }
  // Запись в истории нужна, чтобы «Назад» в браузере вела на главную, а не с сайта
  const go = (s: Screen) => {
    history.pushState('screen', '')
    show(s)
  }
  const home = () => history.back()
  useEffect(() => {
    // Приложение открылось сразу на вопросе: «Назад» всё равно должно вести на главную
    if (screen.name !== 'home' && !history.state) history.pushState('screen', '')
    const onPop = () => {
      clearPlace()
      show({ name: 'home' })
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])
  if (screen.name === 'study') return <Study {...screen} onExit={home} />
  if (screen.name === 'exam') return <Exam {...screen} onExit={home} />
  return <Home go={go} />
}

function Home({ go }: { go: (s: Screen) => void }) {
  const mistakes = QUESTIONS.filter(isMistake)
  const study = (title: string, qs: Question[]) => go({ name: 'study', title, questions: studyOrder(qs), index: 0 })
  const exam = () =>
    go({
      name: 'exam',
      questions: shuffle(EXAM_QUESTIONS).slice(0, EXAM_SIZE),
      index: 0,
      answers: Array(EXAM_SIZE).fill(null),
      deadline: Date.now() + EXAM_MINUTES * 60_000,
      done: false,
    })
  return (
    <main>
      <h1>Easy DGT</h1>
      <p class="muted">
        Теория на права категории B. Выучено {QUESTIONS.filter(isLearned).length} из {QUESTIONS.length}.
      </p>
      <div class="modes">
        <button class="primary" onClick={() => study('Все темы', QUESTIONS)}>Учить всё</button>
        <button disabled={!mistakes.length} onClick={() => study('Ошибки', mistakes)}>
          Ошибки: {mistakes.length}
        </button>
        <button onClick={exam}>Экзамен</button>
      </div>
      <p class="muted">Ответ выбирается буквой. Тап по испанскому слову показывает перевод и произносит его, динамик читает фразу целиком. На экзамене этого нет.</p>
      <VoiceHelp />
      <h2>Темы</h2>
      <ul class="topics">
        {Object.entries(TOPICS).map(([id, [es, ru]]) => {
          const qs = QUESTIONS.filter((q) => q.topic === id)
          const learned = qs.filter(isLearned).length
          return (
            <li key={id}>
              <button onClick={() => study(ru, qs)}>
                <span>
                  <b lang="es">{es}</b>
                  <small>{ru}</small>
                </span>
                <span class="muted">{learned}/{qs.length}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <footer class="muted">
        <p>
          Вопросы и ответы: <span lang="es">revista «Tráfico y Seguridad Vial»</span> (DGT),{' '}
          <a href="https://revista.dgt.es/es/test/">revista.dgt.es</a>, №218–279. Подборка:{' '}
          <a href="https://github.com/Carlopin67/teorico-b">teorico-b</a>. Знаки: официальный каталог из{' '}
          <a href="https://www.boe.es/buscar/act.php?id=BOE-A-2003-23514#A5">BOE</a>. Тема «Каталог» собрана по нему
          автоматически и в экзамен не входит. Схемы нарисованы для этого сайта вместо фотографий журнала.
        </p>
        <p>
          Перевод, объяснения и словарь сделаны ИИ. У каждого объяснения есть цитата из закона или материалов DGT.
          Правила на 27.12.2026. Неофициальное приложение.
        </p>
      </footer>
    </main>
  )
}

function Study({ onExit, ...place }: StudyPlace & { onExit: () => void }) {
  const { title, questions } = place
  const [index, setIndex] = useState(place.index)
  const [picked, setPicked] = useState(place.picked)
  const [ru, setRu] = useState(false)
  const question = questions[index]
  useLayoutEffect(() => savePlace({ name: 'study', title, questions, index, picked }), [index, picked])

  const pick = (i: number) => {
    if (picked !== undefined) return
    setPicked(i)
    record(question, i === question.a)
  }
  const next = () => {
    if (index + 1 === questions.length) return onExit()
    setIndex(index + 1)
    setPicked(undefined)
    setRu(false)
    scrollTo(0, 0)
  }

  useKeys((key) => {
    const i = '123'.indexOf(key)
    if (i >= 0) pick(i)
    else if (key === 'r' || key === 'к') setRu(!ru)
    else if (key === 'ArrowRight' && picked !== undefined) next()
  })

  return (
    <main>
      <Header onExit={onExit} title={title} right={`${index + 1} / ${questions.length}`} />
      <Card key={question.id} question={question} picked={picked} revealed={picked !== undefined} ru={ru} words onPick={pick} />
      <div class="bar">
        <button aria-pressed={ru} onClick={() => setRu(!ru)}>{ru ? 'Скрыть русский' : 'По-русски'}</button>
        <button class="primary" disabled={picked === undefined} onClick={next}>
          {index + 1 === questions.length ? 'Готово' : 'Дальше'}
        </button>
      </div>
    </main>
  )
}

function Exam({ onExit, ...place }: ExamPlace & { onExit: () => void }) {
  const { questions, deadline } = place
  const secondsLeft = () => Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  const [index, setIndex] = useState(place.index)
  const [answers, setAnswers] = useState(place.answers)
  const [left, setLeft] = useState(secondsLeft)
  const [done, setDone] = useState(place.done)
  useLayoutEffect(() => savePlace({ name: 'exam', questions, index, answers, deadline, done }), [index, answers, done])

  const finish = () => {
    questions.forEach((q, i) => {
      if (answers[i] !== null) record(q, answers[i] === q.a)
    })
    setDone(true)
    scrollTo(0, 0)
  }

  useEffect(() => {
    if (done) return
    const timer = setInterval(() => setLeft(secondsLeft()), 500)
    return () => clearInterval(timer)
  }, [done])
  useEffect(() => {
    if (left === 0 && !done) finish()
  }, [left])

  const pick = (i: number) => setAnswers((prev) => prev.with(index, i))
  const move = (i: number) => {
    setIndex(i)
    scrollTo(0, 0)
  }
  useKeys((key) => {
    if (done) return
    const i = '123'.indexOf(key)
    if (i >= 0) pick(i)
    else if (key === 'ArrowRight' && index + 1 < questions.length) move(index + 1)
    else if (key === 'ArrowLeft' && index > 0) move(index - 1)
  })

  if (done) return <ExamResult questions={questions} answers={answers} onExit={onExit} />

  const unanswered = answers.filter((a) => a === null).length
  const last = index + 1 === questions.length
  return (
    <main>
      <Header
        onExit={onExit}
        title={`${index + 1} / ${questions.length}`}
        right={`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
      />
      <Card key={questions[index].id} question={questions[index]} picked={answers[index] ?? undefined} onPick={pick} />
      <div class="bar">
        <button disabled={index === 0} onClick={() => move(index - 1)}>Назад</button>
        {last ? (
          <button class="primary" onClick={finish}>
            {unanswered ? `Завершить, без ответа: ${unanswered}` : 'Завершить'}
          </button>
        ) : (
          <button class="primary" onClick={() => move(index + 1)}>Дальше</button>
        )}
      </div>
    </main>
  )
}

function ExamResult(props: { questions: Question[]; answers: ExamPlace['answers']; onExit: () => void }) {
  const [ru, setRu] = useState(false)
  const wrong = props.questions.map((q, i) => ({ q, a: props.answers[i] })).filter(({ q, a }) => a !== q.a)
  const passed = wrong.length <= EXAM_MAX_ERRORS
  return (
    <main>
      <Header onExit={props.onExit} title="Экзамен" />
      <h1 class={passed ? 'good' : 'bad'}>{passed ? 'Apto: сдано' : 'No apto: не сдано'}</h1>
      <p>Ошибок: {wrong.length}, допустимо {EXAM_MAX_ERRORS}.</p>
      {wrong.map(({ q, a }) => (
        <Card key={q.id} question={q} picked={a ?? undefined} revealed ru={ru} words />
      ))}
      <div class="bar">
        {wrong.length > 0 && (
          <button aria-pressed={ru} onClick={() => setRu(!ru)}>{ru ? 'Скрыть русский' : 'По-русски'}</button>
        )}
        <button class="primary" onClick={props.onExit}>На главную</button>
      </div>
    </main>
  )
}

function Header({ title, right, onExit }: { title: string; right?: string; onExit: () => void }) {
  return (
    <header>
      <button aria-label="На главную" onClick={onExit}>✕</button>
      <b>{title}</b>
      <span class="count">{right}</span>
    </header>
  )
}

type CardProps = {
  question: Question
  picked?: number
  revealed?: boolean
  ru?: boolean
  /** Слова кликабельны, а ответ выбирается буквой. Иначе (экзамен) ответ выбирается всей строкой */
  words?: boolean
  onPick?: (i: number) => void
}

function Card({ question, picked, revealed, ru, words, onPick }: CardProps) {
  const [word, setWord] = useState<string>()
  const [noVoice, setNoVoice] = useState(false)
  useEffect(() => stopSpeech, [])
  const { exp } = question
  const src = exp && source(exp.ref, question.issue)
  const link = src?.url ? <a href={src.url} target="_blank" rel="noreferrer">{src.label}</a> : src?.label
  const es = (text: string) => (words ? <Spanish text={text} active={word} onWord={onWord} /> : <span lang="es">{text}</span>)
  const onWord = (w: string) => {
    setNoVoice(false)
    setWord(w)
    speak(w)
  }
  const say = (text: string, what: string) =>
    words && (
      <button class="say" aria-label={`Прослушать ${what}`} onClick={() => setNoVoice(!speak(text))}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor" />
          <path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
    )
  const mark = (i: number) => {
    if (revealed) return i === question.a ? 'right' : i === picked ? 'wrong' : ''
    return i === picked ? 'picked' : ''
  }
  return (
    <article class="card">
      {question.img && <img class="sign" src={`./signs/${question.img}`} alt="Дорожный знак к вопросу" />}
      {question.id in SCENES && (
        <img class="scene" src={`./scenes/${question.id}.svg`} width="480" height="320" alt={`Схема: ${SCENES[question.id]}`} />
      )}
      <div class="spoken">
        <h2 class="question">{es(question.q)}</h2>
        {say(question.q, 'вопрос')}
      </div>
      {ru && <p class="ru">{question.ru.q}</p>}
      <ol class="options">
        {question.o.map((option, i) => {
          const text = (
            <span class="text">
              {es(option)}
              {ru && <span class="ru">{question.ru.o[i]}</span>}
            </span>
          )
          const label = `Ответ ${LETTERS[i]}: ${option}`
          return (
            <li key={i} class={mark(i)}>
              {words ? (
                <>
                  <button class="letter" aria-label={label} disabled={revealed} onClick={() => onPick?.(i)}>{LETTERS[i]}</button>
                  {text}
                  {say(option, `ответ ${LETTERS[i]}`)}
                </>
              ) : (
                <button class="row" aria-pressed={i === picked} onClick={() => onPick?.(i)}>
                  <span class="letter">{LETTERS[i]}</span>
                  {text}
                </button>
              )}
            </li>
          )
        })}
      </ol>
      <div role="status">
        {revealed && (
          <section class="exp">
            <b class={picked === question.a ? 'good' : 'bad'}>
              {picked === question.a ? 'Correcto' : `Respuesta correcta: ${LETTERS[question.a]}`}
            </b>
            {exp && src ? (
              <>
                <div class="spoken">
                  <p>{es(exp.es)}</p>
                  {say(exp.es, 'объяснение')}
                </div>
                {ru && <p class="ru">{exp.ru}</p>}
                {exp.quote ? (
                  <details>
                    <summary>Источник: {link}</summary>
                    <blockquote>{es(exp.quote)}</blockquote>
                  </details>
                ) : (
                  <p class="source">Дословно из источника: {link}</p>
                )}
              </>
            ) : (
              <p class="muted">Объяснения нет: ответ официальный, но подтверждающей цитаты в законе и мануале DGT не нашлось.</p>
            )}
          </section>
        )}
      </div>
      {noVoice ? (
        <div class="gloss" role="status">
          <div>
            На устройстве нет испанского голоса (es-ES).
            <VoiceHelp />
          </div>
          <button aria-label="Закрыть сообщение" onClick={() => setNoVoice(false)}>✕</button>
        </div>
      ) : word && (
        <div class="gloss" role="status">
          <span>
            <b lang="es">{word}</b>
            {WORDS[word][0] !== word && <i lang="es"> ← {WORDS[word][0]}</i>}
            <br />
            {WORDS[word][1]}
          </span>
          <button aria-label="Закрыть перевод слова" onClick={() => setWord(undefined)}>✕</button>
        </div>
      )}
    </article>
  )
}

/** Испанский текст, где тап по слову показывает перевод */
function Spanish({ text, active, onWord }: { text: string; active?: string; onWord: (w: string) => void }) {
  return (
    <span lang="es">
      {text.split(/(\p{L}+)/u).map((part, i) => {
        const key = part.toLowerCase()
        return i % 2 ? (
          <span key={i} class={key === active ? 'word active' : 'word'} onClick={() => onWord(key)}>{part}</span>
        ) : (
          part
        )
      })}
    </span>
  )
}

function useKeys(handler: (key: string) => void) {
  // Layout: обработчик обновляется до следующего нажатия
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey && !e.altKey) handler(e.key)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })
}

render(<App />, document.getElementById('app')!)
// В dev-режиме sw.js нет, его создаёт сборка
if (import.meta.env.PROD) navigator.serviceWorker.register('./sw.js')

import { useSyncExternalStore } from 'react'
import { fillKorean, myLesson, type Lesson } from './store'

// Chrome에 들어 있는 번역기. 문장은 이 컴퓨터 밖으로 나가지 않는다
interface ChromeTranslator {
  translate(text: string): Promise<string>
  destroy?(): void
}
interface TranslatorApi {
  availability(o: Languages): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>
  create(o: Languages & { monitor?: (m: EventTarget) => void }): Promise<ChromeTranslator>
}
interface Languages {
  sourceLanguage: string
  targetLanguage: string
}
const LANG: Languages = { sourceLanguage: 'en', targetLanguage: 'ko' }
const api = () => (globalThis as { Translator?: TranslatorApi }).Translator
export const canTranslate = () => !!api()

export interface Job {
  state: 'loading' | 'working' | 'error'
  done: number // loading이면 %, working이면 문장 수
  total: number
}
let jobs: Record<string, Job> = {}
const listeners = new Set<() => void>()
function report(id: string, job?: Job) {
  const { [id]: _, ...rest } = jobs
  jobs = job ? { ...rest, [id]: job } : rest
  listeners.forEach((l) => l())
}
export function useJob(lessonId: string): Job | undefined {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => jobs[lessonId],
  )
}

/** 여러 레슨을 차례로 번역한다. 하나가 실패하면 거기서 멈춘다 */
export async function translateAll(lessons: Lesson[]) {
  for (const l of lessons) {
    await translateLesson(l)
    if (jobs[l.id]?.state === 'error') return
  }
}
/** 직접 넣은 문장을 번역한다. 번역하는 동안 더 넣은 문장도 이어서 한다 */
export async function translateMine() {
  let seen = -1
  for (let l = myLesson(); l && l.sentences.length !== seen; l = myLesson()) {
    seen = l.sentences.length
    await translateLesson(l)
    if (jobs[l.id]?.state === 'error') return
  }
}
/** 클릭하자마자 불러서 번역 파일을 미리 받는다. 자막을 다 가져온 뒤에는 Chrome이 받기를 허락하지 않는다 */
export async function warmTranslator() {
  try {
    ;(await api()?.create(LANG))?.destroy?.()
  } catch (e) {
    console.error('[translate]', e) // 못 받으면 나중에 번역 버튼으로 다시 한다
  }
}

/** 번역이 없는 문장만 채운다. 번역 파일을 처음 받을 때는 Chrome이 클릭 직후에만 허락하므로, 클릭 처리 안에서 바로 불러야 한다 */
export async function translateLesson(lesson: Lesson) {
  const now = jobs[lesson.id]
  const todo = lesson.sentences.filter((s) => !s.ko)
  const Translator = api()
  if (!Translator || !todo.length || (now && now.state !== 'error')) return
  report(lesson.id, { state: 'loading', done: 0, total: todo.length })
  let t: ChromeTranslator | undefined
  try {
    t = await Translator.create({
      ...LANG,
      monitor: (m) =>
        m.addEventListener('downloadprogress', (e) =>
          report(lesson.id, { state: 'loading', done: Math.round((e as ProgressEvent).loaded * 100), total: todo.length }),
        ),
    })
    let batch: Record<string, string> = {}
    for (const [i, s] of todo.entries()) {
      const ko = (await t.translate(s.en)).trim()
      if (ko) batch[s.id] = ko
      if (i % 10 === 9 || i === todo.length - 1) {
        fillKorean(lesson.id, batch)
        batch = {}
        report(lesson.id, { state: 'working', done: i + 1, total: todo.length })
      }
    }
    report(lesson.id)
  } catch (e) {
    console.error('[translate]', e)
    report(lesson.id, { state: 'error', done: 0, total: todo.length })
  } finally {
    t?.destroy?.()
  }
}

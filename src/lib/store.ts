import { useSyncExternalStore } from 'react'
import type { ClozeAmount, ClozeKind } from './cloze'
import { suggestLevel } from './level'
import builtinData from '../data/builtin.json'

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export type Level = (typeof LEVELS)[number]

export interface Sentence {
  id: string // 문장 내용으로 만든 id. 레슨을 고쳐도 기록이 따라간다
  en: string
  ko?: string
  note?: string
  start?: number // 초
  end?: number // 뒤에 건너뛴 부분이 있을 때만: 여기서 멈춘다(초)
}

export interface Lesson {
  id: string
  title: string
  topic: string
  level: Level
  youtubeId: string // 없으면 컴퓨터 음성
  channel?: string // 영상 채널 이름
  part?: number // 긴 영상을 나눈 레슨이면 몇 번째 파트인지 (1부터)
  end?: number // 파트가 끝나는 시간(초). 마지막 문장이 다음 파트로 넘어가지 않게 한다
  sentences: Sentence[]
  builtin?: boolean
  updated: number
}

export interface Rec {
  shadowed?: number // 따라 말한 횟수
  dict?: number // 받아쓰기 최고 점수(%)
  cloze?: number // 빈칸 채우기 최고 점수(%)
  miss?: string[] // 받아쓰기에서 틀린 단어. 다음 빈칸으로 먼저 낸다
  say?: number // 마지막 말하기 점수(%)
  mark?: 'again' | 'ok'
  saved?: boolean
  updated: number
}

export interface Settings {
  pause: 3 | 5 | 'manual' // 문장 길이에 더할 초
  rate: number
  record: boolean
  quiet: 0 | 1 | 1.5 | 2.5 // 말이 끝나고 이만큼 조용하면 녹음을 끝낸다(초). 0이면 끔
  check: boolean // Whisper로 말하기 채점
  showKo: boolean
  hideText: boolean
  voice: string
  dictation: 'full' | 'cloze' // 받아쓰기: 그대로 쓰기 / 빈칸 채우기
  repeat: 1 | 2 | 3 | 5 | 0 // 받아쓰기에서 한 문장을 이어서 들려주는 횟수. 0이면 멈출 때까지
  cover: boolean // 받아쓰기에서 영상 아래쪽 자막 가리기
  clozeKind: ClozeKind
  clozeAmount: ClozeAmount
}

export interface SavedWord {
  word: string // 기본형
  ko: string[]
  en: string // 이 단어를 만난 문장
  sentenceKo?: string
  from: string // `${lessonId}/${sentenceId}`
  known?: boolean
  added: number
  updated: number
}

interface State {
  lessons: Lesson[] // 직접 만든 것
  recs: Record<string, Rec> // `${lessonId}/${sentenceId}`
  words: Record<string, SavedWord> // 단어장
  days: Record<string, number> // 날짜 → 연습한 문장 수
  settings: Settings
}

const KEY = 'echo.v1'
const DEFAULT: State = {
  lessons: [],
  recs: {},
  words: {},
  days: {},
  settings: { pause: 3, rate: 1, record: true, quiet: 1.5, check: false, showKo: true, hideText: false, voice: '', dictation: 'full', repeat: 3, cover: true, clozeKind: 'mix', clozeAmount: 'some' },
}

export function withIds(items: Omit<Sentence, 'id'>[]): Sentence[] {
  const seen: Record<string, number> = {}
  return items.map((s) => {
    let h = 5381
    for (const ch of s.en.toLowerCase()) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0
    const base = h.toString(36)
    const n = (seen[base] = (seen[base] ?? 0) + 1)
    return { ...s, id: n > 1 ? `${base}-${n}` : base }
  })
}

type BuiltinItem = Omit<Lesson, 'sentences' | 'builtin' | 'updated'> & { items: Omit<Sentence, 'id'>[] }
export const BUILTIN: Lesson[] = (builtinData as BuiltinItem[]).map((l) => ({
  id: l.id,
  title: l.title,
  topic: l.topic,
  level: l.level,
  youtubeId: l.youtubeId,
  channel: l.channel,
  part: l.part,
  end: l.end,
  sentences: withIds(l.items),
  builtin: true,
  updated: 0,
}))

function read(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return DEFAULT
    const s = JSON.parse(raw) as Partial<State>
    return { ...DEFAULT, ...s, settings: { ...DEFAULT.settings, ...s.settings } }
  } catch {
    return DEFAULT
  }
}

let state = read()
const listeners = new Set<() => void>()

function set(next: State) {
  state = next
  let saved = true
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    saved = false // 저장 공간이 없으면 이번 화면에서만 유지
  }
  listeners.forEach((l) => l())
  return saved
}

export function useStore() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  )
}

export const allLessons = (s: State) => [...s.lessons, ...BUILTIN]
export const recKey = (lessonId: string, sentenceId: string) => `${lessonId}/${sentenceId}`

export function setSettings(patch: Partial<Settings>) {
  set({ ...state, settings: { ...state.settings, ...patch } })
}

export function upsertLesson(lesson: Lesson) {
  set({ ...state, lessons: [lesson, ...state.lessons.filter((l) => l.id !== lesson.id)] })
}

/** 여러 레슨을 한 번에 넣는다. 저장 공간이 모자라면 되돌리고 false */
export function addLessons(list: Lesson[]) {
  const before = state
  const ids = new Set(list.map((l) => l.id))
  if (set({ ...state, lessons: [...list, ...state.lessons.filter((l) => !ids.has(l.id))] })) return true
  set(before)
  return false
}

/** 번역이 비어 있는 문장만 채운다. 직접 쓴 번역은 건드리지 않는다 */
export function fillKorean(lessonId: string, ko: Record<string, string>) {
  set({
    ...state,
    lessons: state.lessons.map((l) =>
      l.id === lessonId ? { ...l, sentences: l.sentences.map((s) => (!s.ko && ko[s.id] ? { ...s, ko: ko[s.id] } : s)), updated: Date.now() } : l,
    ),
  })
}

// 문장 보관함에서 직접 넣은 문장은 이 레슨에 모은다
export const MINE = 'my-sentences'
export const myLesson = () => state.lessons.find((l) => l.id === MINE)

/** 맨 앞에 넣는다. 같은 문장이 있으면 'exists', 저장 공간이 없으면 넣지 않고 'full' */
export function addSentence(en: string, ko: string): 'added' | 'exists' | 'full' {
  const [s] = withIds([{ en, ...(ko ? { ko } : {}) }])
  const old = myLesson()
  if (old?.sentences.some((x) => x.id === s.id)) return 'exists'
  const sentences = [s, ...(old?.sentences ?? [])]
  const lesson: Lesson = {
    ...(old ?? { id: MINE, title: '내 문장', topic: '내 문장', youtubeId: '' }),
    level: suggestLevel(sentences) ?? old?.level ?? 'B1',
    sentences,
    updated: Date.now(),
  }
  const before = state
  const recs = { ...state.recs, [recKey(MINE, s.id)]: { saved: true, updated: Date.now() } }
  if (set({ ...state, recs, lessons: [lesson, ...state.lessons.filter((l) => l.id !== MINE)] })) return 'added'
  set(before)
  return 'full'
}

/** 직접 넣은 문장을 고친다. 뜻만 고치면 기록은 그대로, 영어를 고치면 새 문장으로 친다 */
export function editSentence(id: string, en: string, ko: string): 'added' | 'exists' | 'full' {
  const old = myLesson()
  if (!old) return addSentence(en, ko)
  const [s] = withIds([{ en, ...(ko ? { ko } : {}) }])
  if (s.id !== id && old.sentences.some((x) => x.id === s.id)) return 'exists'
  const before = state
  const recs = { ...state.recs, [recKey(MINE, s.id)]: s.id === id ? { saved: true, ...state.recs[recKey(MINE, id)], updated: Date.now() } : { saved: true, updated: Date.now() } }
  if (s.id !== id) delete recs[recKey(MINE, id)]
  const sentences = old.sentences.map((x) => (x.id === id ? s : x))
  if (set({ ...state, recs, lessons: state.lessons.map((l) => (l === old ? { ...l, sentences, updated: Date.now() } : l)) })) return 'added'
  set(before)
  return 'full'
}

export function removeSentence(id: string) {
  const old = myLesson()
  if (!old) return
  const sentences = old.sentences.filter((s) => s.id !== id)
  if (!sentences.length) return removeLesson(MINE)
  const recs = Object.fromEntries(Object.entries(state.recs).filter(([k]) => k !== recKey(MINE, id)))
  set({ ...state, recs, lessons: state.lessons.map((l) => (l === old ? { ...l, sentences, updated: Date.now() } : l)) })
}

export function removeLesson(id: string) {
  const recs = Object.fromEntries(Object.entries(state.recs).filter(([k]) => !k.startsWith(`${id}/`)))
  set({ ...state, lessons: state.lessons.filter((l) => l.id !== id), recs })
}

export function patchRec(key: string, fn: (r: Rec) => Partial<Rec>) {
  const cur = state.recs[key] ?? { updated: 0 }
  set({ ...state, recs: { ...state.recs, [key]: { ...cur, ...fn(cur), updated: Date.now() } } })
}

export function addWord(w: Omit<SavedWord, 'added' | 'updated'>) {
  const now = Date.now()
  set({ ...state, words: { ...state.words, [w.word]: { ...w, added: now, updated: now } } })
}

export function patchWord(word: string, patch: Partial<SavedWord>) {
  set({ ...state, words: { ...state.words, [word]: { ...state.words[word], ...patch, updated: Date.now() } } })
}

export function removeWord(word: string) {
  set({ ...state, words: Object.fromEntries(Object.entries(state.words).filter(([k]) => k !== word)) })
}

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function countPractice() {
  const k = dayKey()
  set({ ...state, days: { ...state.days, [k]: (state.days[k] ?? 0) + 1 } })
}

export function exportBackup() {
  const { lessons, recs, words, days } = state
  const blob = new Blob([JSON.stringify({ app: 'echo-room', version: 1, lessons, recs, words, days }, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `listen-and-say-${dayKey()}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// 같은 기록은 더 최근 것을 남긴다
export async function importBackup(file: File) {
  const d = JSON.parse(await file.text())
  if (d?.app !== 'echo-room' || !Array.isArray(d.lessons)) throw new Error('Listen & Say 백업 파일이 아니에요.')
  const lessons = new Map(state.lessons.map((l) => [l.id, l]))
  for (const l of d.lessons as Lesson[]) if ((lessons.get(l.id)?.updated ?? -1) < l.updated) lessons.set(l.id, l)
  const recs = { ...state.recs }
  for (const [k, r] of Object.entries((d.recs ?? {}) as Record<string, Rec>)) if ((recs[k]?.updated ?? -1) < r.updated) recs[k] = r
  const words = { ...state.words }
  for (const [k, w] of Object.entries((d.words ?? {}) as Record<string, SavedWord>)) if ((words[k]?.updated ?? -1) < w.updated) words[k] = w
  const days = { ...state.days }
  for (const [k, n] of Object.entries((d.days ?? {}) as Record<string, number>)) days[k] = Math.max(days[k] ?? 0, n)
  set({ ...state, lessons: [...lessons.values()], recs, words, days })
  return d.lessons.length as number
}

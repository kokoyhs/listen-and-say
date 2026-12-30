import { decode, findSpeech, RATE } from './audio'
import type { Reply, Word } from './whisper.worker'

export const MODEL_MB = 80

let worker: Worker | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (w: Word[]) => void; reject: (e: Error) => void }>()
let onProgress: (pct: number) => void = () => {}

function ask(audio?: Float32Array) {
  if (!worker) {
    worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const m = e.data
      if (m.type === 'progress') return onProgress(Math.min(100, Math.round((m.loaded / Math.max(m.total, MODEL_MB * 1e6)) * 100)))
      const w = waiting.get(m.id)
      waiting.delete(m.id)
      if (m.type === 'done') w?.resolve(m.words)
      else w?.reject(new Error(m.message))
    }
    worker.onerror = (e) => {
      waiting.forEach((w) => w.reject(new Error(e.message)))
      waiting.clear()
      worker?.terminate()
      worker = null
    }
  }
  const id = nextId++
  return new Promise<Word[]>((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ id, audio })
  })
}

export function prepare(progress: (pct: number) => void) {
  onProgress = progress
  return ask()
}

export interface Heard {
  text: string
  wpm: number // 말한 시간 기준, 분당 단어
  pauses: { after: string; sec: number }[] // 말하는 중간의 긴 멈춤
}

export async function hear(blob: Blob): Promise<Heard> {
  const audio = await decode(blob)
  const speech = findSpeech(audio)
  if (!speech) return { text: '', wpm: 0, pauses: [] } // Whisper는 조용한 소리에 없는 말을 지어낸다
  const from = Math.max(0, speech.from - 0.2)
  const words = await ask(audio.slice(Math.round(from * RATE), Math.round((speech.to + 0.3) * RATE)))
  const pauses = speech.gaps.flatMap((g) => {
    const mid = (g.from + g.to) / 2 - from
    const after = words.findLast((w) => w.start < mid)?.text
    return after ? [{ after, sec: g.to - g.from }] : []
  })
  const count = words.filter((w) => /\w/.test(w.text)).length
  return { text: words.map((w) => w.text).join(' '), wpm: Math.round((count / Math.max(0.5, speech.to - speech.from)) * 60), pauses }
}

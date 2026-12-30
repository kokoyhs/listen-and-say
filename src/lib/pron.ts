import { decode, findSpeech, RATE } from './audio'
import type { PronAsk, PronReply } from './pron.worker'

export const PRON_MB = 355
export const SURE = 3 // 이보다 작으면 애매한 것으로 본다. 컴퓨터 음성 시험에서 정한 값

let worker: Worker | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (r: { score: number; ms: number }) => void; reject: (e: Error) => void }>()
let onProgress: (pct: number) => void = () => {}

function ask(q: Omit<PronAsk, 'id'> = {}) {
  if (!worker) {
    worker = new Worker(new URL('./pron.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<PronReply>) => {
      const m = e.data
      if (m.type === 'progress') return onProgress(m.pct)
      const w = waiting.get(m.id)
      waiting.delete(m.id)
      if (m.type === 'done') w?.resolve(m)
      else w?.reject(new Error(m.message))
    }
    worker.onerror = (e) => {
      waiting.forEach((w) => w.reject(new Error(e.message)))
      waiting.clear()
      release()
    }
  }
  const id = nextId++
  return new Promise<{ score: number; ms: number }>((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ id, ...q })
  })
}

export function preparePron(progress: (pct: number) => void) {
  onProgress = progress
  return ask()
}
/** 모델이 커서 화면을 떠나면 메모리에서 내린다 */
export function release() {
  worker?.terminate()
  worker = null
}

/** 말소리가 없으면 null */
export async function judge(blob: Blob, said: string, other: string) {
  const audio = await decode(blob)
  const speech = findSpeech(audio)
  if (!speech) return null
  const cut = audio.slice(Math.max(0, Math.round((speech.from - 0.2) * RATE)), Math.round((speech.to + 0.3) * RATE))
  return ask({ audio: cut, said, other })
}

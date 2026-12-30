import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

// 모델은 Hugging Face에서 한 번 받아 브라우저에 저장한다. 목소리는 어디로도 보내지 않는다
env.allowLocalModels = false
const MODEL = 'onnx-community/whisper-base.en_timestamped'

export interface Word {
  text: string
  start: number
}
export type Reply =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'done'; id: number; words: Word[] }
  | { type: 'error'; id: number; message: string }

const post = (r: Reply) => self.postMessage(r)
const files = new Map<string, { loaded: number; total: number }>()
let model: Promise<AutomaticSpeechRecognitionPipeline> | null = null

function load() {
  model ??= pipeline('automatic-speech-recognition', MODEL, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p) => {
      if (p.status !== 'progress') return
      files.set(p.file, { loaded: p.loaded, total: p.total })
      const all = [...files.values()]
      post({ type: 'progress', loaded: all.reduce((n, f) => n + f.loaded, 0), total: all.reduce((n, f) => n + f.total, 0) })
    },
  }).catch((e) => {
    model = null // 다음에 다시 받아 본다
    throw e
  })
  return model
}

// 한 번에 하나씩 처리한다. audio가 없으면 모델만 준비한다
let queue = Promise.resolve()
self.onmessage = (e: MessageEvent<{ id: number; audio?: Float32Array }>) => {
  const { id, audio } = e.data
  queue = queue.then(async () => {
    try {
      const asr = await load()
      let words: Word[] = []
      if (audio) {
        const out = await asr(audio, { return_timestamps: 'word' })
        const one = Array.isArray(out) ? out[0] : out
        words = ((one.chunks ?? []) as { text: string; timestamp: [number, number] }[]).map((c) => ({ text: c.text.trim(), start: c.timestamp[0] }))
      }
      post({ type: 'done', id, words })
    } catch (err) {
      post({ type: 'error', id, message: err instanceof Error ? err.message : String(err) })
    }
  })
}

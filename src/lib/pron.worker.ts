import { AutoFeatureExtractor, AutoModelForCTC, env, type Tensor } from '@huggingface/transformers'
import { compareSounds } from './ctc'

// 모델은 Hugging Face에서 한 번 받아 브라우저에 저장한다. 목소리는 어디로도 보내지 않는다
env.allowLocalModels = false
const MODEL = 'robg/speako-phoneme-recognizer'

export type PronReply =
  | { type: 'progress'; pct: number }
  | { type: 'done'; id: number; score: number; ms: number }
  | { type: 'error'; id: number; message: string }
export interface PronAsk {
  id: number
  audio?: Float32Array
  said?: string // 읽어야 하는 발음
  other?: string // 헷갈리는 발음
}

const post = (r: PronReply) => self.postMessage(r)
const load = async () => {
  const [extract, model] = await Promise.all([
    AutoFeatureExtractor.from_pretrained(MODEL),
    AutoModelForCTC.from_pretrained(MODEL, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (p) => {
        if (p.status === 'progress' && p.file.endsWith('.onnx')) post({ type: 'progress', pct: Math.round(p.progress) })
      },
    }),
  ])
  return { extract, model }
}
let ready: ReturnType<typeof load> | null = null

let queue = Promise.resolve()
self.onmessage = (e: MessageEvent<PronAsk>) => {
  const { id, audio, said, other } = e.data
  queue = queue.then(async () => {
    try {
      const { extract, model } = await (ready ??= load().catch((err) => {
        ready = null // 다음에 다시 받아 본다
        throw err
      }))
      const t0 = performance.now()
      let score = 0
      if (audio && said && other) {
        const { logits } = (await model(await extract(audio))) as { logits: Tensor }
        const [, frames, size] = logits.dims
        score = compareSounds(logits.data as Float32Array, frames, size, said, other)
      }
      post({ type: 'done', id, score, ms: Math.round(performance.now() - t0) })
    } catch (err) {
      post({ type: 'error', id, message: err instanceof Error ? err.message : String(err) })
    }
  })
}

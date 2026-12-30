import type { Sentence } from './store'

type Raw = Omit<Sentence, 'id'>

const toSec = (ts: string) => ts.split(':').reduce((acc, p) => acc * 60 + Number(p.replace(',', '.')), 0)
const TS = String.raw`\d{1,2}(?::\d{2}){1,2}(?:[.,]\d+)?`
const TS_ONLY = new RegExp(`^${TS}$`)
const TS_BRACKET = new RegExp(`^\\[(${TS})\\]\\s*(.+)$`)
const TS_PLAIN = new RegExp(`^(${TS})\\s+(.+)$`)
const DURATION = /^\d+ (?:seconds?|minutes?|hours?)(?:, \d+ (?:seconds?|minutes?))*$|^\d+(?:시간|분|초)(?: \d+(?:분|초))*$/

export function parseYouTubeId(input: string) {
  const s = input.trim()
  if (/^[\w-]{11}$/.test(s)) return s
  return s.match(/(?:[?&]v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/)?.[1] ?? ''
}

export function formatTime(sec: number) {
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${(sec % 60).toFixed(2).padStart(5, '0')}`
}

// 문장 끝에서 나눈다. Mr. 같은 줄임말과 3.5 같은 숫자는 건너뛴다
function splitSentences(text: string): string[] {
  const out: string[] = []
  let from = 0
  for (const m of text.matchAll(/[.!?]+["')\]”’]*\s+/g)) {
    if (/\b(?:Mr|Mrs|Ms|Dr|St|vs|Prof|e\.g|i\.e)$/i.test(text.slice(from, m.index))) continue
    const end = m.index + m[0].length
    if (/\b[ap]\.m\.\s+$/i.test(text.slice(from, end)) && /[a-z]/.test(text[end] ?? '')) continue // from 8 a.m. until
    out.push(text.slice(from, end))
    from = end
  }
  if (from < text.length) out.push(text.slice(from))
  // 너무 긴 문장은 가운데 가까운 쉼표에서 한 번 더 나눈다
  return out.flatMap((s) => splitLong(s))
}
function splitLong(s: string): string[] {
  if (s.trim().split(/\s+/).length <= 16) return [s]
  const commas = [...s.matchAll(/[,;:]\s+/g)].map((m) => m.index + m[0].length)
  const best = commas
    .filter((i) => s.slice(0, i).trim().split(/\s+/).length >= 4 && s.slice(i).trim().split(/\s+/).length >= 4)
    .sort((a, b) => Math.abs(a - s.length / 2) - Math.abs(b - s.length / 2))[0]
  return best == null ? [s] : [...splitLong(s.slice(0, best)), ...splitLong(s.slice(best))]
}

// 자막 조각을 이어 붙여 문장으로 다시 나눈다. 시작 시간은 조각 안의 글자 위치로 어림한다
interface Chunk {
  t: number
  text: string
  end?: number
}
function mergeChunks(chunks: Chunk[]): Raw[] {
  const enders = chunks.filter((c) => /[.!?]/.test(c.text)).length
  if (enders < chunks.length / 8) return chunks.map((c) => ({ en: c.text, start: c.t })) // 문장부호 없는 자동 자막
  let text = ''
  const marks: { at: number; t: number; end?: number }[] = []
  for (const c of chunks) {
    marks.push({ at: text.length, t: c.t, end: c.end })
    text += c.text + ' '
  }
  const timeAt = (pos: number) => {
    let i = marks.findLastIndex((m) => m.at <= pos)
    if (i < 0) i = 0
    const a = marks[i]
    const len = (marks[i + 1]?.at ?? text.length) - a.at
    const until = Math.min(marks[i + 1]?.t ?? Infinity, a.end ?? Infinity, a.t + len / 10 + 1) // 긴 침묵은 뺀다
    const span = until - a.t
    return a.t + ((pos - a.at) / Math.max(1, len)) * span
  }
  let pos = 0
  const out = splitSentences(text).flatMap((s) => {
    const start = timeAt(pos)
    pos += s.length
    return s.trim() ? [{ en: s.trim(), start: Math.round(start * 100) / 100 }] : []
  })
  return joinShort(out)
}

// "Really?" "Oh, wow."처럼 바로 붙어 나오는 짧은 말은 한 번에 따라 하게 합친다
function joinShort(list: { en: string; start: number }[]) {
  const words = (x: string) => x.split(/\s+/).length
  const out: { en: string; start: number; last: number }[] = []
  for (const s of list) {
    const p = out.at(-1)
    if (p && (words(p.en) < 4 || words(s.en) < 3) && words(p.en) + words(s.en) <= 10 && s.start - p.last < 2.6) {
      p.en += ' ' + s.en
      p.last = s.start
    } else out.push({ ...s, last: s.start })
  }
  return out.map(({ en, start }) => ({ en, start }))
}

const withKo = (line: string): Raw => {
  const [en, ko, note] = line.split(/\s*\|\s*/)
  return { en: en.trim(), ...(ko ? { ko: ko.trim() } : {}), ...(note ? { note: note.trim() } : {}) }
}

/**
 * 지원 형식: YouTube "스크립트 표시" 복사, SRT/VTT, "[00:12.34] 문장 | 번역 | 메모", 일반 글
 * 대괄호 시간은 이미 나뉜 문장으로 보고 그대로 둔다(편집 화면이 이 형식을 쓴다).
 */
export function parseScript(raw: string): Raw[] {
  const rows = raw.replace(/\r/g, '').replace(/^\uFEFF/, '').split('\n').map((r) => r.trim())

  if (rows.some((r) => r.includes('-->'))) {
    const chunks: { t: number; text: string }[] = []
    let prev: string[] = []
    let cue: { t: number; lines: string[] } | null = null
    const flush = () => {
      if (!cue) return
      const lines = cue.lines
      const fresh = lines.filter((l) => !prev.includes(l)) // 자동 자막은 앞줄을 반복한다
      if (fresh.length) chunks.push({ t: cue.t, text: fresh.join(' ') })
      prev = lines
      cue = null
    }
    for (const r of rows) {
      if (r.includes('-->')) (flush(), (cue = { t: toSec(r.split('-->')[0].trim()), lines: [] }))
      else if (!r) flush()
      else if (cue) (cue as { lines: string[] }).lines.push(r.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim())
    }
    flush()
    return mergeChunks(chunks)
  }

  const lines = rows.filter(Boolean)
  if (lines.some((r) => TS_BRACKET.test(r))) {
    return lines.map((r) => {
      const m = r.match(TS_BRACKET)
      return m ? { ...withKo(m[2]), start: toSec(m[1]) } : withKo(r)
    })
  }

  if (lines.some((r) => TS_ONLY.test(r)) || lines.filter((r) => TS_PLAIN.test(r)).length > lines.length / 2) {
    const chunks: { t: number; text: string }[] = []
    let t: number | null = null
    let buf: string[] = []
    const flush = () => {
      if (t != null && buf.length) chunks.push({ t, text: buf.join(' ') })
      buf = []
    }
    for (const r of lines) {
      const m = r.match(TS_PLAIN)
      if (TS_ONLY.test(r)) (flush(), (t = toSec(r)))
      else if (m) (flush(), (t = toSec(m[1])), buf.push(m[2]))
      else if (!DURATION.test(r)) buf.push(r)
    }
    flush()
    return mergeChunks(chunks)
  }

  return lines.flatMap((r) => (r.includes('|') ? [withKo(r)] : splitSentences(r).map((s) => ({ en: s.trim() })))).filter((s) => s.en)
}

export function toScript(sentences: Raw[]) {
  return sentences
    .map((s) => {
      const text = [s.en, s.ko ?? (s.note ? '' : undefined), s.note].filter((x) => x != null).join(' | ')
      return s.start != null ? `[${formatTime(s.start)}] ${text}` : text
    })
    .join('\n')
}

export interface Json3 {
  events?: { tStartMs?: number; dDurationMs?: number; segs?: { utf8?: string }[] }[]
}

/** YouTube 자막(json3)을 문장으로 나눈다. [Music] 같은 소리 표시와 화자 표시는 뺀다 */
export function parseCaptions(data: Json3): Raw[] {
  const chunks: Chunk[] = []
  for (const e of data.events ?? []) {
    const text = (e.segs ?? [])
      .map((s) => s.utf8 ?? '')
      .join('')
      .replace(/\[[^\]]*\]|\((?:[A-Z ]+|music|applause|laughter)\)|♪|>>/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^- /, '')
      .trim()
    if (!text || e.tStartMs == null) continue
    chunks.push({ t: e.tStartMs / 1000, text, end: e.dDurationMs ? (e.tStartMs + e.dDurationMs) / 1000 : undefined })
  }
  return mergeChunks(chunks)
}

import { compare } from './compare'

export type ClozeKind = 'mix' | 'key' | 'hear'
export type ClozeAmount = 'few' | 'some' | 'many'
export const RATIO: Record<ClozeAmount, number> = { few: 0.2, some: 0.35, many: 0.55 }

export interface Part {
  text: string
  word: boolean
}
/** 문장을 단어와 그 사이(빈칸, 문장부호)로 나눈다 */
export function split(en: string): Part[] {
  const out: Part[] = []
  let at = 0
  for (const m of en.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)) {
    if (m.index > at) out.push({ text: en.slice(at, m.index), word: false })
    out.push({ text: m[0], word: true })
    at = m.index + m[0].length
  }
  if (at < en.length) out.push({ text: en.slice(at), word: false })
  return out
}
export const norm = (w: string) => w.toLowerCase().replace(/[’‘]/g, "'").trim()

const set = (s: string) => new Set(s.split(' '))
// 빠르게 말하면 약하게 줄어드는 말
const WEAK = set('of to for and can have has had them him her his at from are was were than as or been would could should your our their there will do does did some but us that what must with into you he she we they')
// 너무 흔하고 짧아서 빈칸으로는 맨 나중에 고른다
const TINY = set("a an the i is am be in on it so if by my me this no not oh um uh hi ok okay yes well now up out here when how who which where why just very too all its yay wow whoa hey mmm mr mrs ms dr")

/** 안 들리기 쉬운 정도: 줄임말, 약하게 말하는 말, 어미, 뒤 단어와 이어지는 소리 */
function hearing(w: string, next: string) {
  if (/['’]/.test(w)) return 5
  if (WEAK.has(w)) return 3.5 + (/^(?:h|of$|to$|and$|them$|than$|can$)/.test(w) ? 0.5 : 0)
  if (TINY.has(w)) return 0.6
  let n = 0.8
  if (/[^aeiou]ed$/.test(w) && w.length > 3) n += 2
  if (/[^aeious]s$/.test(w)) n += 1
  if (/[^aeiou]$/.test(w) && /^[aeiou]/.test(next)) n += 1.2
  if (/[aeiou]tt?(?:er|ing|y|le|ed)$/.test(w)) n += 0.8 // water, getting의 약한 t
  return n
}
/** 뜻을 나르는 단어일수록, 길수록 크다 */
function meaning(w: string, name: boolean) {
  if (WEAK.has(w) || TINY.has(w) || /['’]/.test(w)) return 0.3
  return name ? 0.6 : 2 + Math.min(3, w.length / 3)
}

/** 빈칸으로 만들 단어의 위치(split 결과 기준). missed에 있는 단어를 먼저 고른다 */
export function pickBlanks(parts: Part[], kind: ClozeKind, amount: ClozeAmount, missed: string[] = []): number[] {
  const words = parts.flatMap((p, at) => (p.word ? [{ at, w: norm(p.text), raw: p.text }] : []))
  const list = words.map((x, i) => {
    const name = i > 0 && /^\p{Lu}/u.test(x.raw) && !/[.?!]["”’]?\s*$/.test(parts[x.at - 1]?.text ?? '')
    return { ...x, i, hear: hearing(x.w, words[i + 1]?.w ?? ''), mean: meaning(x.w, name) }
  })
  const total = Math.min(words.length, Math.max(1, Math.round(words.length * RATIO[amount])))
  const chosen = new Set<number>()
  const take = (score: (x: (typeof list)[number]) => number, n: number) => {
    const order = [...list].sort((a, b) => score(b) - score(a) || a.i - b.i)
    // 빈칸이 나란히 붙지 않게 고르고, 모자라면 붙여서라도 채운다
    for (const loose of [false, true])
      for (const x of order) {
        if (n <= 0) return
        if (chosen.has(x.i) || (!loose && (chosen.has(x.i - 1) || chosen.has(x.i + 1)))) continue
        chosen.add(x.i)
        n--
      }
  }
  for (const x of list) if (chosen.size < total && missed.includes(x.w)) chosen.add(x.i)
  const left = total - chosen.size
  if (kind === 'key') take((x) => x.mean, left)
  else if (kind === 'hear') take((x) => x.hear, left)
  else {
    const half = Math.ceil(left / 2)
    take((x) => x.mean, half)
    take((x) => x.hear, left - half)
  }
  return [...chosen].sort((a, b) => a - b).map((i) => list[i].at)
}

/** 대소문자와 '는 보지 않고, 줄임말을 풀어 쓴 것도 맞는 것으로 본다 */
export function matches(answer: string, typed: string) {
  const bare = (s: string) => norm(s).replace(/[^\p{L}\p{N}]/gu, '')
  if (!bare(typed)) return false
  if (bare(answer) === bare(typed)) return true
  const c = compare(answer, typed)
  return c.pct === 100 && !c.extra.length
}

import type { Level, Sentence } from './store'

const syllables = (w: string) =>
  Math.max(1, (w.replace(/(?:[^laeiouy]es|[^td]ed|[^l]e)$/, (m) => m[0]).match(/[aeiouy]+/g) ?? []).length)

/**
 * 레벨 추천. 읽기 난이도(Flesch-Kincaid: 문장 길이 + 단어 음절 수)에 말 속도를 더한 어림값.
 * 경계값은 기본 레슨 14개에 맞춰 정했다. 글이 너무 짧으면 추천하지 않는다.
 */
export function suggestLevel(sentences: Pick<Sentence, 'en' | 'start'>[]): Level | null {
  const text = sentences.map((s) => s.en).join(' ')
  const words = text.toLowerCase().match(/[a-z]+(?:['’][a-z]+)*/g) ?? []
  if (words.length < 40) return null

  let perSentence = words.length / text.split(/[.!?]+["”’)]*\s+/).filter((x) => /[a-z]/i.test(x)).length
  if (perSentence > 35) perSentence = 14 // 문장부호 없는 자동 자막: 보통 길이로 친다
  const perWord = words.reduce((sum, w) => sum + syllables(w), 0) / words.length

  // 말 속도: 다음 문장까지 침묵이 긴 곳은 뺀다
  let sec = 0
  let spoken = 0
  sentences.forEach((s, i) => {
    const gap = (sentences[i + 1]?.start ?? NaN) - (s.start ?? NaN)
    const n = s.en.split(/\s+/).length
    if (gap > 0 && gap < n * 1.2 + 1) {
      sec += gap
      spoken += n
    }
  })
  const speed = sec > 10 ? Math.min(240, Math.max(90, (spoken / sec) * 60)) : 130

  const score = 0.39 * perSentence + 11.8 * perWord - 15.59 + (speed - 130) / 18
  return score < 1.5 ? 'A1' : score < 5 ? 'A2' : score < 10 ? 'B1' : score < 14 ? 'B2' : score < 18 ? 'C1' : 'C2'
}

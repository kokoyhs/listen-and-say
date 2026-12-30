// speako-phoneme-recognizer의 vocab.json
const VOCAB: Record<string, number> = {
  ' ': 16, '|': 0, 'aɪ': 5, 'aʊ': 4, b: 6, d: 8, 'eɪ': 13, f: 14, g: 15, h: 17, i: 19, j: 38, k: 21, l: 22, m: 23, n: 24, 'oʊ': 26, p: 28,
  s: 30, t: 32, u: 35, v: 36, w: 37, z: 39, æ: 2, ð: 9, ŋ: 25, ɑ: 1, 'ɔɪ': 27, ə: 3, ɛ: 11, ɝ: 12, ɪ: 18, ɹ: 29, ɾ: 10, ʃ: 31, ʊ: 34, ʤ: 20, ʧ: 7, θ: 33,
}
const BLANK = 41

const logAdd = (a: number, b: number) => {
  if (a === -Infinity) return b
  if (b === -Infinity) return a
  const m = Math.max(a, b)
  return m + Math.log1p(Math.exp(-Math.abs(a - b)))
}

/** 소리가 이 발음 순서일 로그 확률 (CTC forward) */
function likelihood(lp: Float64Array, frames: number, size: number, phones: string) {
  const s = [BLANK]
  for (const p of phones.split(' ')) {
    if (!(p in VOCAB)) throw new Error(`모르는 발음기호: ${p}`)
    s.push(VOCAB[p], BLANK)
  }
  let a = new Array<number>(s.length).fill(-Infinity)
  a[0] = lp[BLANK]
  a[1] = lp[s[1]]
  for (let t = 1; t < frames; t++) {
    a = a.map((_, j) => {
      let x = a[j]
      if (j > 0) x = logAdd(x, a[j - 1])
      if (j > 2 && j % 2 && s[j] !== s[j - 2]) x = logAdd(x, a[j - 2])
      return x + lp[t * size + s[j]]
    })
  }
  return logAdd(a[a.length - 1], a[a.length - 2])
}

/** 양수면 said, 음수면 other에 가깝게 들린 것. 0에 가까우면 애매하다 */
export function compareSounds(logits: Float32Array, frames: number, size: number, said: string, other: string) {
  const lp = new Float64Array(logits.length)
  for (let t = 0; t < frames; t++) {
    let sum = -Infinity
    for (let v = 0; v < size; v++) sum = logAdd(sum, logits[t * size + v])
    for (let v = 0; v < size; v++) lp[t * size + v] = logits[t * size + v] - sum
    // 단어 사이 기호는 빈칸으로 합친다
    lp[t * size + BLANK] = [' ', '|'].reduce((x, k) => logAdd(x, lp[t * size + VOCAB[k]]), lp[t * size + BLANK])
  }
  return likelihood(lp, frames, size, said) - likelihood(lp, frames, size, other)
}

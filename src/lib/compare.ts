const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are', "it's": 'it is', "that's": 'that is',
  "what's": 'what is', "there's": 'there is', "let's": 'let us', "can't": 'can not', cannot: 'can not', "won't": 'will not',
  gonna: 'going to', wanna: 'want to', gotta: 'got to', kinda: 'kind of',
}
// Whisper는 숫자를 1, 2, $10처럼 적는다
const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')
'thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((w, i) => (NUMBERS[(i + 3) * 10] = w))
const spell = (s: string) => s.replace(/\$(\d+)/g, '$1 dollars').replace(/(\d)%/g, '$1 percent')
const clean = (w: string) => w.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '')
const expand = (w: string) => {
  const c = CONTRACTIONS[w] ?? (/^\d{1,2}$/.test(w) ? NUMBERS[Number(w)] : undefined) ?? w.replace(/n't$/, ' not').replace(/'(ll)$/, ' will').replace(/'(ve)$/, ' have').replace(/'(re)$/, ' are')
  return c.split(' ')
}

export interface Compared {
  words: { text: string; ok: boolean }[]
  extra: string[]
  pct: number
}

// 원문 단어마다 맞았는지 표시한다. 줄임말(I'm / I am)은 같은 것으로 본다
export function compare(target: string, said: string): Compared {
  const shown = target.replace(/[—–]|(?<=\w)-(?=\w)/g, ' ').split(/\s+/).filter((w) => clean(w))
  const T = shown.flatMap((w, wi) => expand(clean(w)).map((p) => ({ p, wi })))
  const Y = spell(said).replace(/[—–-]/g, ' ').split(/\s+/).map(clean).filter(Boolean).flatMap(expand)
  const dp = Array.from({ length: T.length + 1 }, () => new Array<number>(Y.length + 1).fill(0))
  for (let i = T.length - 1; i >= 0; i--)
    for (let j = Y.length - 1; j >= 0; j--) dp[i][j] = T[i].p === Y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const missed = new Set<number>()
  const extra: string[] = []
  let i = 0
  let j = 0
  while (i < T.length || j < Y.length) {
    if (i < T.length && j < Y.length && T[i].p === Y[j]) (i++, j++)
    else if (j < Y.length && (i >= T.length || dp[i][j + 1] >= dp[i + 1][j])) extra.push(Y[j++])
    else missed.add(T[i++].wi)
  }
  const words = shown.map((text, wi) => ({ text, ok: !missed.has(wi) }))
  return { words, extra, pct: words.length ? Math.round((words.filter((w) => w.ok).length / words.length) * 100) : 0 }
}

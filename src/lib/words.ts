import glossary from '../data/words.json'

const GLOSS = glossary as Record<string, string>

// 규칙대로 바뀌지 않는 말
const IRREGULAR: Record<string, string> = Object.fromEntries(
  `be:am is are was were been being|have:has having|do:does did done|go:goes went gone|get:got gotten getting|give:gave|take:took taken|make:made|come:came|become:became|see:saw seen|know:knew known|think:thought|say:said|tell:told|find:found|feel:felt|keep:kept|sleep:slept|leave:left|bring:brought|buy:bought|build:built|begin:began begun|break:broke broken|speak:spoke spoken|write:wrote written writing|ride:rode ridden|drive:drove driven|eat:ate eaten|fall:fell fallen|fly:flew flown flies|grow:grew grown|throw:threw thrown|draw:drew drawn|show:shown|hear:heard|hold:held|stand:stood|understand:understood|run:ran|sit:sat|swim:swam swum|sing:sang sung|drink:drank drunk|ring:rang rung|win:won|lose:lost|meet:met|send:sent|spend:spent|lend:lent|pay:paid|sell:sold|teach:taught|catch:caught|fight:fought|seek:sought|shoot:shot|stick:stuck|wake:woke woken|wear:wore worn|choose:chose chosen|forget:forgot forgotten|freeze:froze frozen|lie:lay lain lying|lead:led|feed:fed|read:read|shake:shook shaken|hide:hid hidden|bite:bit bitten|blow:blew blown|rise:rose risen|steal:stole stolen|wind:wound|will:'ll|child:children|person:persons|man:men|woman:women|foot:feet|tooth:teeth|mouse:mice|life:lives|leaf:leaves|half:halves|knife:knives|nucleus:nuclei|diagnosis:diagnoses|good:better best|bad:worse worst|far:farther further|crisis:crises|phenomenon:phenomena`
    .split('|')
    .flatMap((row) => {
      const [base, forms] = row.split(':')
      return forms.split(' ').map((f) => [f, base])
    }),
)

const clean = (w: string) => w.toLowerCase().replace(/[’‘]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

/** 사전에서 찾아볼 꼴. 앞에 있을수록 먼저 찾는다 */
export function forms(word: string): string[] {
  const w = clean(word)
  const out = [w]
  const add = (...xs: string[]) => out.push(...xs)
  const bare = w.replace(/'s$/, '')
  if (bare !== w) add(bare)
  if (IRREGULAR[bare]) add(IRREGULAR[bare])
  const stem = (end: string) => {
    if (!bare.endsWith(end) || bare.length - end.length < 2) return
    const s = bare.slice(0, -end.length)
    if (/([^aeiouls])\1$/.test(s)) add(s.slice(0, -1))
    else if (/(ll|ss)$/.test(s)) add(s, s.slice(0, -1))
    // using → use를 us보다 먼저
    add(s + 'e', s)
  }
  if (/[^aeiou]ies$/.test(bare)) add(bare.slice(0, -3) + 'y')
  if (/[^aeiou]ied$/.test(bare)) add(bare.slice(0, -3) + 'y')
  if (/[^aeiou]ie(r|st)$/.test(bare)) add(bare.replace(/ie(r|st)$/, 'y'))
  if (/[^su]s$/.test(bare)) add(bare.slice(0, -1))
  if (/(s|x|z|ch|sh|o)es$/.test(bare)) add(bare.slice(0, -2))
  for (const end of ['ing', 'ed', 'er', 'est']) stem(end)
  return [...new Set(out)]
}

const PARTS: Record<string, string> = { "'m": 'am', "'re": 'are', "'ve": 'have', "'ll": 'will', "'d": 'would / had', "n't": 'not' }
/** I've → I have. 's는 is, has, 소유 중 하나라서 셋 다 알려 준다 */
export function contraction(word: string) {
  const w = clean(word)
  if (w === "won't") return 'will not'
  if (w === "can't") return 'cannot'
  if (w === "let's") return 'let us'
  const m = /^(.+?)(n't|'(?:m|re|ve|ll|d))$/.exec(w)
  if (m) return `${m[1] === 'i' ? 'I' : m[1]} ${PARTS[m[2]]}`
  const s = /^(it|he|she|that|there|here|what|who|where|how|when)'s$/.exec(w)
  return s ? `${s[1]} is / has` : ''
}

export interface Meaning {
  base: string // 뜻을 찾은 꼴 (flying이면 fly)
  ko: string[]
  en?: string[]
  source: 'lesson' | 'wiktionary' | 'dictionaryapi'
  busy?: boolean // 한국어 사전이 응답하지 않아 영어 뜻으로 대신했다
}

/** 레슨에 나오는 단어는 바로 찾는다 */
export function lookupLocal(word: string): Meaning | null {
  for (const f of forms(word)) if (Object.hasOwn(GLOSS, f)) return { base: f, ko: GLOSS[f].split('; '), source: 'lesson' }
  return null
}

const online = new Map<string, Promise<Meaning | null>>()

const plain = (t: string) =>
  t
    .replace(/<ref[^>]*>.*?<\/ref>|<[^>]+>/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'{2,}/g, '')
    .replace(/\([^()가-힣]*\)/g, '') // 영어로만 된 괄호 설명
    .replace(/^\d+[.)]\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s.;]+$/, '')
    .trim()

/** 위키낱말사전 원문의 영어 항목에서 뜻만 골라낸다. 뜻은 '# 뜻' 또는 '* 1. 뜻'(번호는 굵게) 꼴이다 */
export function parseKo(source: string): { ko: string[]; pos: string } {
  const section = source.split(/^(?===[^=])/m).find((x) => /^==\s*영어\s*==/.test(x)) ?? ''
  const ko = [...section.matchAll(/^(?:#(?![:*#])|\*\s*'{3}\d+\.'{3})(.*)$/gm)].map((m) => plain(m[1].trim())).filter((x) => /[가-힣]/.test(x))
  return { ko: [...new Set(ko)].slice(0, 5), pos: (section.match(/^={3,}.*$/gm) ?? []).join(' ') }
}

async function getJson(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

async function fetchMeaning(word: string, koOnly: boolean): Promise<Meaning | null> {
  const list = forms(word).slice(0, 8)
  let busy = false
  try {
    const q = new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: list.join('|'), format: 'json', formatversion: '2', origin: '*' })
    const d = await getJson(`https://ko.wiktionary.org/w/api.php?${q}`)
    const pages = (d?.query?.pages ?? []) as { title: string; revisions?: { slots: { main: { content: string } } }[] }[]
    for (const f of list) {
      const { ko, pos } = parseKo(pages.find((p) => p.title === f)?.revisions?.[0].slots.main.content ?? '')
      // tower를 tow의 비교급으로 잘못 보지 않게, -er와 -est는 형용사와 부사에서만 찾는다
      if (f !== word && /(er|est)$/.test(word) && !/(er|est)$/.test(f) && !/형용사|부사/.test(pos)) continue
      if (ko.length) return { base: f, ko, source: 'wiktionary' }
    }
  } catch (e) {
    if (koOnly) throw e
    console.error('[words]', e)
    busy = true
  }
  if (koOnly) return null
  for (const f of list.slice(0, 3)) {
    const d = (await getJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(f)}`)) as { meanings?: { definitions?: { definition: string }[] }[] }[] | null
    const en = (d ?? []).flatMap((x) => x.meanings ?? []).flatMap((m) => (m.definitions ?? []).slice(0, 1).map((x) => x.definition))
    if (en.length) return { base: f, ko: [], en: en.slice(0, 3), source: 'dictionaryapi', busy }
  }
  if (busy) throw new Error('ko.wiktionary')
  return null
}

/** 위키낱말사전에서 찾는다. koOnly가 아니면 한국어 뜻이 없을 때 영어 뜻이라도 찾는다 */
export function lookupOnline(word: string, koOnly = false) {
  const w = clean(word)
  const k = `${w}|${koOnly}`
  let p = online.get(k)
  if (!p) {
    p = fetchMeaning(w, koOnly)
    online.set(k, p)
    // 실패는 기억하지 않는다. 다시 누르면 다시 찾는다
    p.then((m) => m?.busy && online.delete(k), () => online.delete(k))
  }
  return p
}

const IPA: Record<string, string> = { AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', EH: 'ɛ', ER: 'ɝ', EY: 'eɪ', F: 'f', G: 'ɡ', HH: 'h', IH: 'ɪ', IY: 'i', JH: 'dʒ', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', OW: 'oʊ', OY: 'ɔɪ', P: 'p', R: 'r', S: 's', SH: 'ʃ', T: 't', TH: 'θ', UH: 'ʊ', UW: 'u', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ' }
const ONSETS = new Set('P R|P L|P Y|B R|B L|B Y|T R|T W|D R|D W|K R|K L|K W|K Y|G R|G L|G W|F R|F L|F Y|V Y|TH R|SH R|HH Y|M Y|S P|S T|S K|S M|S N|S L|S W|S F|S P R|S P L|S T R|S K R|S K W|S K Y|S P Y'.split('|'))

/** ARPAbet(K AE1 T) → IPA. 강세 표시는 음절이 시작하는 곳에 둔다 */
export function toIpa(arpa: string): string {
  const ps = arpa.split(' ')
  const vowels = ps.flatMap((p, i) => (/\d$/.test(p) ? [i] : []))
  const marks: Record<number, string> = {}
  if (vowels.length > 1)
    vowels.forEach((v, n) => {
      const stress = ps[v].at(-1)
      if (stress === '0') return
      let start = n ? v : 0
      if (n)
        while (start - 1 > vowels[n - 1]) {
          const cluster = ps.slice(start - 1, v)
          if (cluster.length === 1 ? cluster[0] === 'NG' : !ONSETS.has(cluster.join(' '))) break
          start--
        }
      marks[start] = stress === '1' ? 'ˈ' : 'ˌ'
    })
  return ps
    .map((p, i) => {
      const weak = p === 'AH0' ? 'ə' : p === 'ER0' ? 'ɚ' : ''
      return (marks[i] ?? '') + (weak || IPA[p.replace(/\d$/, '')])
    })
    .join('')
}

/** 미국식 발음. 없으면 빈 목록 */
export async function pronounce(word: string): Promise<string[]> {
  const { dictionary } = await import('cmu-pronouncing-dictionary')
  const w = clean(word)
  const find = (x: string) => [x, `${x}(1)`, `${x}(2)`].flatMap((k) => (Object.hasOwn(dictionary, k) ? [dictionary[k]] : []))
  let arpa = find(w)
  if (!arpa.length && /s$/.test(w))
    // hexagons처럼 사전에 없는 복수형은 단수에 s 소리를 붙인다
    arpa = forms(w).slice(1).flatMap(find).map((a) => a + (/(?:S|Z|SH|ZH|CH|JH)$/.test(a) ? ' IH0 Z' : /(?:P|T|K|F|TH)$/.test(a) ? ' S' : ' Z'))
  const all = arpa.map(toIpa)
  return [...new Set(all)].slice(0, 2)
}

import { Fragment, useEffect, useRef, useState } from 'react'
import { Mic } from '../lib/mic'
import { judge, preparePron, PRON_MB, release, SURE } from '../lib/pron'

// 읽을 단어, 헷갈리는 단어, 문장. 발음은 모델의 기호로 적는다
const PAIRS: { pair: [string, string]; ipa: [string, string]; text: string; around: [string, string] }[] = [
  { pair: ['think', 'sink'], ipa: ['θ ɪ ŋ k', 's ɪ ŋ k'], text: 'I * about it.', around: ['aɪ', 'ə b aʊ t ɪ t'] },
  { pair: ['mouth', 'mouse'], ipa: ['m aʊ θ', 'm aʊ s'], text: 'Look at my * now.', around: ['l ʊ k æ t m aɪ', 'n aʊ'] },
  { pair: ['right', 'light'], ipa: ['ɹ aɪ t', 'l aɪ t'], text: 'It is * here.', around: ['ɪ t ɪ z', 'h ɪ ɹ'] },
  { pair: ['pray', 'play'], ipa: ['p ɹ eɪ', 'p l eɪ'], text: 'We * every day.', around: ['w i', 'ɛ v ɹ i d eɪ'] },
  { pair: ['glass', 'grass'], ipa: ['g l æ s', 'g ɹ æ s'], text: 'The * is green.', around: ['ð ə', 'ɪ z g ɹ i n'] },
  { pair: ['fan', 'pan'], ipa: ['f æ n', 'p æ n'], text: 'The * is new.', around: ['ð ə', 'ɪ z n u'] },
  { pair: ['coffee', 'copy'], ipa: ['k ɑ f i', 'k ɑ p i'], text: 'I want a * please.', around: ['aɪ w ɑ n t ə', 'p l i z'] },
  { pair: ['vest', 'best'], ipa: ['v ɛ s t', 'b ɛ s t'], text: 'This is my * one.', around: ['ð ɪ s ɪ z m aɪ', 'w ə n'] },
  { pair: ['very', 'berry'], ipa: ['v ɛ ɹ i', 'b ɛ ɹ i'], text: 'It is a * nice day.', around: ['ɪ t ɪ z ə', 'n aɪ s d eɪ'] },
  { pair: ['zealous', 'jealous'], ipa: ['z ɛ l ə s', 'ʤ ɛ l ə s'], text: 'He is so * today.', around: ['h i ɪ z s oʊ', 't ə d eɪ'] },
  { pair: ['they', 'day'], ipa: ['ð eɪ', 'd eɪ'], text: 'I know * will come.', around: ['aɪ n oʊ', 'w ɪ l k ə m'] },
  { pair: ['then', 'den'], ipa: ['ð ɛ n', 'd ɛ n'], text: 'I saw it * again.', around: ['aɪ s ɑ ɪ t', 'ə g ɛ n'] },
  { pair: ['ship', 'sheep'], ipa: ['ʃ ɪ p', 'ʃ i p'], text: 'The * is big.', around: ['ð ə', 'ɪ z b ɪ g'] },
  { pair: ['bad', 'bed'], ipa: ['b æ d', 'b ɛ d'], text: 'It is a * one.', around: ['ɪ t ɪ z ə', 'w ə n'] },
  { pair: ['she', 'sea'], ipa: ['ʃ i', 's i'], text: 'I know * is nice.', around: ['aɪ n oʊ', 'ɪ z n aɪ s'] },
]
// 앞 절반은 쌍마다 한 단어씩, 뒤 절반은 나머지. 같은 쌍을 바로 이어 읽지 않게 한다
const ITEMS = [0, 1].flatMap((half) => PAIRS.map((p, i) => ({ ...p, which: ((i + half) % 2) as 0 | 1 })))

interface Result {
  score: number // 양수: 읽은 단어대로 들림
  ms: number
  slip?: boolean // 내가 잘못 읽음
}
const KEY = 'echo.pron'
const READY = 'echo.pron.model'
const load = (): Record<string, Result> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}
const verdict = (r: Result) => (r.score >= SURE ? 'ok' : r.score <= -SURE ? 'other' : 'unsure')

export function PronPractice() {
  const [state, setState] = useState<'off' | 'loading' | 'ready'>('off')
  const [pct, setPct] = useState(0)
  const [error, setError] = useState('')
  const [results, setResults] = useState(load)
  const [at, setAt] = useState(() => Math.max(0, ITEMS.findIndex((x) => !load()[x.pair[x.which]])))
  const [phase, setPhase] = useState<'idle' | 'rec' | 'judging'>('idle')
  const [clips, setClips] = useState<Record<string, Blob>>({})
  const [copied, setCopied] = useState(false)
  const [mic] = useState(() => new Mic())

  const item = ITEMS[at]
  const word = item.pair[item.which]
  const other = item.pair[1 - item.which]
  const [before, after] = item.text.split('*')
  const result = results[word]

  const save = (next: Record<string, Result>) => {
    setResults(next)
    setCopied(false)
    localStorage.setItem(KEY, JSON.stringify(next))
  }

  const begin = async () => {
    if (!localStorage.getItem(READY) && !confirm(`발음 모델(약 ${PRON_MB}MB)을 Hugging Face에서 받을까요? 처음 한 번만 받아요.`)) return
    setError('')
    setState('loading')
    try {
      await mic.open()
    } catch {
      setState('off')
      return setError('마이크를 쓸 수 없어요. 주소창 옆에서 마이크를 허용해 주세요.')
    }
    try {
      await preparePron(setPct)
      localStorage.setItem(READY, '1')
      setState('ready')
    } catch (e) {
      console.error('[pron]', e)
      mic.close()
      setState('off')
      setError('발음 모델을 준비하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.')
    }
  }

  const record = async () => {
    if (phase === 'judging') return
    if (phase === 'idle') {
      setError('')
      if (mic.start()) {
        setPhase('rec')
        mic.watch(1.2, { quiet: () => void live.current.record() })
      } else setError('녹음을 시작하지 못했어요. 페이지를 새로고침해 주세요.')
      return
    }
    setPhase('judging')
    try {
      const blob = await mic.stop()
      const seq = (i: 0 | 1) => `${item.around[0]} ${item.ipa[i]} ${item.around[1]}`
      const r = blob && (await judge(blob, seq(item.which), seq((1 - item.which) as 0 | 1)))
      if (!blob || !r) setError('말소리가 들리지 않았어요. 다시 녹음해 주세요.')
      else {
        setClips((c) => ({ ...c, [word]: blob }))
        save({ ...results, [word]: { score: Math.round(r.score * 10) / 10, ms: r.ms } })
      }
    } catch (e) {
      console.error('[pron]', e)
      setError('이 녹음을 확인하지 못했어요. 다시 녹음해 주세요.')
    }
    setPhase('idle')
  }
  const move = (i: number) => phase === 'idle' && i >= 0 && i < ITEMS.length && (setError(''), setAt(i))

  const onKey = (e: KeyboardEvent) => {
    if (state !== 'ready' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.code === 'Space') (e.preventDefault(), void record())
    else if (e.code === 'ArrowRight') move(at + 1)
    else if (e.code === 'ArrowLeft') move(at - 1)
  }
  const live = useRef({ onKey, record })
  useEffect(() => {
    live.current = { onKey, record }
  })
  useEffect(() => {
    const key = (e: KeyboardEvent) => live.current.onKey(e)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      mic.close()
      release()
    }
  }, [mic])

  const used = Object.values(results).filter((r) => !r.slip)
  const count = (v: string) => used.filter((r) => verdict(r) === v).length
  const speed = used.length ? used.reduce((n, r) => n + r.ms, 0) / used.length / 1000 : 0
  const cell = (w: string) => {
    const r = results[w]
    if (!r) return '-'
    if (r.slip) return '뺌'
    return { ok: '맞게 들음', other: '다르게 들음', unsure: '애매함' }[verdict(r)] + ` (${r.score})`
  }
  const copy = async () => {
    const lines = PAIRS.map((p) => `${p.pair[0]}: ${cell(p.pair[0])} | ${p.pair[1]}: ${cell(p.pair[1])}`)
    await navigator.clipboard.writeText(
      [`발음 연습: 맞게 들음 ${count('ok')}, 다르게 들음 ${count('other')}, 애매함 ${count('unsure')}, 평균 ${speed.toFixed(2)}초`, ...lines].join('\n'),
    )
    setCopied(true)
  }

  return (
    <div className="pron">
      <h1>발음 연습</h1>
      <p className="hint">헷갈리기 쉬운 단어를 읽고, 어떤 단어로 들리는지 봐요. 다 읽으면 자동으로 확인해요. 목소리는 이 컴퓨터 밖으로 나가지 않아요. 녹음은 저장하지 않고, 결과만 이 브라우저에 남아요.</p>
      {state !== 'ready' ? (
        <button className="primary" disabled={state === 'loading'} onClick={() => void begin()}>
          {state === 'loading' ? (pct && pct < 100 ? `모델 받는 중 ${pct}%` : '모델 준비 중') : '연습 시작'}
        </button>
      ) : (
        <section className={`booth ${phase === 'rec' ? 'speak' : ''}`}>
          <div className="booth-top">
            <span>{at + 1} / {ITEMS.length}</span>
            <b role="status">{phase === 'rec' ? '읽어 주세요' : phase === 'judging' ? '듣는 중' : result ? '결과' : '녹음을 누르고 읽으세요'}</b>
            <span />
          </div>
          <p className="line" lang="en">{before}<b>{word}</b>{after}</p>
          <p className="ko"><span lang="en">{word}</span> /{item.ipa[item.which].replaceAll(' ', '')}/ · <span lang="en">{other}</span> /{item.ipa[1 - item.which].replaceAll(' ', '')}/ 아님</p>
          {phase === 'idle' && result && (
            <p className="said">
              {result.slip ? '결과에서 뺐어요.'
              : verdict(result) === 'ok' ? <><b lang="en">{word}</b>로 들었어요.</>
              : verdict(result) === 'other' ? <><b lang="en">{other}</b>에 가깝게 들었어요.</>
              : '둘 중 어느 쪽인지 애매하게 들었어요.'}
            </p>
          )}
          <div className="row center">
            <button disabled={at === 0 || phase !== 'idle'} onClick={() => move(at - 1)}>이전</button>
            <button className="primary big" disabled={phase === 'judging'} onClick={() => void record()}>{phase === 'rec' ? '다 읽었어요' : result ? '다시 녹음' : '녹음'}</button>
            <button disabled={at === ITEMS.length - 1 || phase !== 'idle'} onClick={() => move(at + 1)}>다음</button>
          </div>
          <div className="row center">
            <button
              disabled={!clips[word] || phase !== 'idle'}
              onClick={() => {
                const url = URL.createObjectURL(clips[word])
                const a = new Audio(url)
                a.onended = a.onerror = () => URL.revokeObjectURL(url)
                void a.play()
              }}
            >
              내 녹음 듣기
            </button>
            <button disabled={!result || phase !== 'idle'} aria-pressed={!!result?.slip} onClick={() => save({ ...results, [word]: { ...result, slip: !result.slip } })}>내가 잘못 읽었어요</button>
          </div>
          <p className="hint keys">Space 녹음/끝 · ←/→ 이동</p>
        </section>
      )}
      {error && <p className="error">{error}</p>}

      {(state === 'ready' || Object.keys(results).length > 0) && (
        <>
          <h2>단어 고르기</h2>
          <p>맞게 들음 {count('ok')} · 다르게 들음 {count('other')} · 애매함 {count('unsure')} · 한 문장에 평균 {speed.toFixed(2)}초</p>
          <table>
            <thead><tr><th>단어</th><th>결과</th><th>헷갈리는 단어</th><th>결과</th></tr></thead>
            <tbody>
              {PAIRS.map((p) => (
                <tr key={p.pair[0]}>
                  {p.pair.map((w) => (
                    <Fragment key={w}>
                      <td><button lang="en" aria-pressed={w === word} disabled={state !== 'ready' || phase !== 'idle'} onClick={() => move(ITEMS.findIndex((x) => x.pair[x.which] === w))}>{w}</button></td>
                      <td>{cell(w)}</td>
                    </Fragment>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">단어를 누르면 그 단어를 연습해요. 괄호 안 숫자가 클수록 읽은 단어대로 들은 것이고, 마이너스면 다른 단어에 가깝게 들은 거예요.</p>
          <div className="row">
            <button onClick={() => void copy()}>{copied ? '복사했어요' : '결과 복사'}</button>
            <button className="danger" disabled={phase !== 'idle'} onClick={() => confirm('연습 결과를 모두 지우고 처음부터 할까요?') && (save({}), setClips({}), setAt(0))}>처음부터</button>
          </div>
        </>
      )}
    </div>
  )
}

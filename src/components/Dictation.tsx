import { useCallback, useEffect, useRef, useState } from 'react'
import { norm } from '../lib/cloze'
import { compare, type Compared } from '../lib/compare'
import { countPractice, patchRec, recKey, setSettings, useStore, type Settings } from '../lib/store'
import { Cloze } from './Cloze'
import { Korean } from './Korean'
import { Note } from './Note'
import type { ModeProps } from './Studio'
import { useWordCard, Words } from './WordCard'

const REPEATS: { v: Settings['repeat']; label: string }[] = [
  { v: 1, label: '1번' },
  { v: 2, label: '2번' },
  { v: 3, label: '3번' },
  { v: 5, label: '5번' },
  { v: 0, label: '계속' },
]
const GAP = 1000 // 다시 들려주기 전에 쉬는 시간(ms)

export interface DictationProps extends Omit<ModeProps, 'play'> {
  /** 설정한 횟수만큼 이어서 들려준다. once면 한 번만 */
  play: (i: number, once?: boolean) => Promise<void>
  round: number // 지금 몇 번째 듣는 중인지. 0이면 멈춰 있음
}

/** 문장을 여러 번 이어서 들려준다. 도중에 바꾼 횟수, 속도, 목소리는 다음 번부터 쓴다 */
function useRepeat({ play, stop }: ModeProps, repeat: Settings['repeat']) {
  const [round, setRound] = useState(0)
  const turn = useRef(0)
  const live = useRef({ play, repeat })
  useEffect(() => {
    live.current = { play, repeat }
  })
  const halt = useCallback(() => {
    turn.current++
    setRound(0)
    stop()
  }, [stop])
  const start = async (i: number, once = false) => {
    const my = ++turn.current
    for (let n = 1; ; n++) {
      setRound(n)
      const ended = await live.current.play(i)
      if (my !== turn.current) return
      const max = once ? 1 : live.current.repeat
      if (!ended || (max && n >= max)) break
      await new Promise((r) => setTimeout(r, GAP))
      if (my !== turn.current) return
    }
    setRound(0)
  }
  return { round, play: start, stop: halt }
}

export function Dictation(props: ModeProps) {
  const { settings } = useStore()
  const repeat = useRepeat(props, settings.repeat)
  const options = (
    <>
      <div>
        <span>반복 듣기</span>
        <div className="seg" role="group" aria-label="반복 듣기">
          {REPEATS.map((r) => <button key={r.v} aria-pressed={settings.repeat === r.v} onClick={() => setSettings({ repeat: r.v })}>{r.label}</button>)}
        </div>
      </div>
      {props.options}
    </>
  )
  const Mode = settings.dictation === 'cloze' ? Cloze : FullDictation
  return (
    <>
      <div className="row center dictation-mode">
        <div className="seg" role="group" aria-label="받아쓰기 방식">
          <button aria-pressed={settings.dictation === 'full'} onClick={() => setSettings({ dictation: 'full' })}>그대로 쓰기</button>
          <button aria-pressed={settings.dictation === 'cloze'} onClick={() => setSettings({ dictation: 'cloze' })}>빈칸 채우기</button>
        </div>
      </div>
      <Mode {...props} {...repeat} options={options} />
    </>
  )
}

/** 여러 번 들려줄 때 지금 몇 번째인지 */
export const Round = ({ round, repeat }: { round: number; repeat: Settings['repeat'] }) => (
  <span className="round">{round > 0 && repeat !== 1 && (repeat ? `듣기 ${Math.min(round, repeat)}/${repeat}` : `듣기 ${round}번째`)}</span>
)

function FullDictation({ lesson, idx, setIdx, play, stop, round, jump, options }: DictationProps) {
  const { recs, settings } = useStore()
  const [text, setText] = useState('')
  const [result, setResult] = useState<Compared | null>(null)
  const [hint, setHint] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const s = lesson.sentences[idx]
  const key = recKey(lesson.id, s.id)
  const last = idx === lesson.sentences.length - 1
  const { pick, card } = useWordCard(key, s, stop)

  const open = (i: number) => {
    setIdx(i)
    setText('')
    setResult(null)
    setHint(false)
    input.current?.focus()
    void play(i)
  }
  const check = () => {
    if (!text.trim()) return void play(idx)
    stop()
    const c = compare(s.en, text)
    setResult(c)
    patchRec(key, (x) => ({ dict: Math.max(x.dict ?? 0, c.pct), miss: [...new Set(c.words.filter((w) => !w.ok).map((w) => norm(w.text).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')))] }))
    countPractice()
  }

  const live = useRef(open)
  useEffect(() => {
    live.current = open
  })
  const seen = useRef(jump.n)
  useEffect(() => {
    if (jump.n === seen.current) return
    seen.current = jump.n
    live.current(jump.i)
  }, [jump])
  useEffect(() => stop, [stop])

  const saved = !!recs[key]?.saved
  return (
    <>
    <section className="booth">
      <div className="booth-top">
        <span>{idx + 1} / {lesson.sentences.length}</span>
        <b role="status">{result ? `${result.pct}% 맞았어요` : '듣고 그대로 쓰세요'}</b>
        <Round round={round} repeat={result ? 1 : settings.repeat} />
      </div>
      {result ? (
        <>
          <p className="line" lang="en">{result.words.map((w, i) => <span key={i} className={w.ok ? 'ok' : 'miss'}><Words text={w.text} onPick={pick} /> </span>)}</p>
          {card}
          <Korean lesson={lesson} s={s} />
          <Note s={s} />
        </>
      ) : (
        hint && <p className="line skeleton" lang="en">{s.en.replace(/([A-Za-z0-9])([A-Za-z0-9']*)/g, (_, a: string, b: string) => a + '_'.repeat(b.length))}</p>
      )}
      <input
        ref={input}
        className="answer"
        aria-label="들은 문장"
        value={text}
        readOnly={!!result}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          if (e.shiftKey) void play(idx, !!result)
          else if (!result) check()
          else if (!last) open(idx + 1)
        }}
        placeholder="들리는 대로 쓰고 Enter"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <div className="row center">
        <button disabled={idx === 0} onClick={() => open(idx - 1)}>이전</button>
        {round ? <button onClick={stop}>멈추기</button> : <button onClick={() => void play(idx, !!result)}>듣기</button>}
        {result ? (
          <>
            <button onClick={() => open(idx)}>다시 쓰기</button>
            <button className="primary big" disabled={last} onClick={() => open(idx + 1)}>다음 문장</button>
            <button aria-pressed={saved} onClick={() => patchRec(key, (x) => ({ saved: !x.saved }))}>{saved ? '저장됨' : '저장'}</button>
          </>
        ) : (
          <>
            <button aria-pressed={hint} onClick={() => setHint(!hint)}>첫 글자 힌트</button>
            <button className="primary big" disabled={!text.trim()} onClick={check}>확인</button>
            <button disabled={last} onClick={() => open(idx + 1)}>건너뛰기</button>
          </>
        )}
      </div>
    </section>
    <div className="opts">{options}</div>
    <p className="hint keys">Enter 확인/다음 · Shift+Enter 다시 듣기 · 확인한 뒤 단어를 누르면 뜻과 발음</p>
    </>
  )
}

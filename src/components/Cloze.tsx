import { useEffect, useRef, useState } from 'react'
import { matches, norm, pickBlanks, split, type ClozeAmount, type ClozeKind } from '../lib/cloze'
import { countPractice, patchRec, recKey, setSettings, useStore } from '../lib/store'
import { Korean } from './Korean'
import { Note } from './Note'
import { Round, type DictationProps } from './Dictation'
import { useWordCard, Words } from './WordCard'

const KINDS: { v: ClozeKind; label: string }[] = [
  { v: 'mix', label: '섞어서' },
  { v: 'key', label: '핵심 단어' },
  { v: 'hear', label: '잘 안 들리는 단어' },
]
const AMOUNTS: { v: ClozeAmount; label: string }[] = [
  { v: 'few', label: '적게' },
  { v: 'some', label: '보통' },
  { v: 'many', label: '많이' },
]

export function Cloze({ lesson, idx, setIdx, play, stop, round, jump, options }: DictationProps) {
  const { recs, settings } = useStore()
  const make = (i: number, kind = settings.clozeKind, amount = settings.clozeAmount) => {
    const s = lesson.sentences[i]
    const parts = split(s.en)
    return { parts, blanks: pickBlanks(parts, kind, amount, recs[recKey(lesson.id, s.id)]?.miss) }
  }
  const [quiz, setQuiz] = useState(() => make(idx))
  const [typed, setTyped] = useState<Record<number, string>>({})
  const [done, setDone] = useState(false)
  const [hint, setHint] = useState(false)
  const inputs = useRef<Record<number, HTMLInputElement | null>>({})
  const nextButton = useRef<HTMLButtonElement>(null)

  const s = lesson.sentences[idx]
  const key = recKey(lesson.id, s.id)
  const last = idx === lesson.sentences.length - 1
  const { pick, card } = useWordCard(key, s, stop)
  const right = (at: number) => matches(quiz.parts[at].text, typed[at] ?? '')
  const pct = Math.round((quiz.blanks.filter(right).length / quiz.blanks.length) * 100)

  const reset = (next: typeof quiz) => {
    setQuiz(next)
    setTyped({})
    setDone(false)
    setHint(false)
  }
  const open = (i: number) => {
    setIdx(i)
    reset(make(i))
    void play(i)
  }
  const check = () => {
    stop()
    setDone(true)
    const word = (at: number) => norm(quiz.parts[at].text)
    const wrong = quiz.blanks.filter((at) => !right(at)).map(word)
    const asked = new Set(quiz.blanks.map(word))
    // 틀린 단어는 다음에 먼저 빈칸으로 낸다. 맞히면 뺀다
    patchRec(key, (x) => ({ cloze: Math.max(x.cloze ?? 0, pct), miss: [...new Set([...(x.miss ?? []).filter((w) => !asked.has(w)), ...wrong])] }))
    countPractice()
  }
  /** 다음 빈칸으로. 더 없으면 확인한다 */
  const advance = (from: number, submit: boolean) => {
    const order = [...quiz.blanks.filter((b) => b > from), ...quiz.blanks.filter((b) => b < from)]
    const empty = order.find((b) => !typed[b]?.trim())
    if (empty != null) inputs.current[empty]?.focus()
    else if (submit) check()
  }

  // 새 문장이면 첫 빈칸, 채점하면 다음 문장 단추로
  useEffect(() => {
    if (done) nextButton.current?.focus()
    else inputs.current[quiz.blanks[0]]?.focus()
  }, [done, quiz])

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
      <section
        className="booth"
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !e.shiftKey) return
          e.preventDefault()
          void play(idx, done)
        }}
      >
        <div className="booth-top">
          <span>{idx + 1} / {lesson.sentences.length}</span>
          <b role="status">{done ? `빈칸 ${quiz.blanks.length}개 중 ${quiz.blanks.filter(right).length}개 맞았어요` : '듣고 빈칸을 채우세요'}</b>
          <Round round={round} repeat={done ? 1 : settings.repeat} />
        </div>
        <p className="line cloze" lang="en">
          {quiz.parts.map((p, at) => {
            // 빈칸 바로 뒤의 쉼표나 마침표는 빈칸과 한 줄에 둔다
            const tail = /^\S*/.exec(quiz.parts[at + 1]?.text ?? '')![0]
            if (!quiz.blanks.includes(at)) return <span key={at}>{!p.word && quiz.blanks.includes(at - 1) ? p.text.replace(/^\S+/, '') : <Words text={p.text} onPick={pick} tab={done} />}</span>
            const ok = right(at)
            if (done)
              return (
                <span key={at}>
                  <span className={ok ? 'ok' : 'miss'}><Words text={p.text} onPick={pick} /></span>
                  {!ok && typed[at]?.trim() && <del>{typed[at].trim()}</del>}
                  {quiz.parts[at + 1]?.word === false && tail}
                </span>
              )
            return (
              <span key={at} className="blank">
              <input
                ref={(el) => {
                  inputs.current[at] = el
                }}
                className={ok ? 'right' : undefined}
                style={{ width: `${Math.max(3, p.text.length) + 2.2}ch` }}
                aria-label={`빈칸 ${quiz.blanks.indexOf(at) + 1}`}
                placeholder={hint ? p.text[0] : ''}
                value={typed[at] ?? ''}
                onChange={(e) => {
                  const v = e.target.value
                  setTyped({ ...typed, [at]: v })
                  // 맞게 쓰고 Space를 누르면 다음 빈칸으로. 'it is'처럼 두 단어로 쓸 수도 있어서 틀렸을 때는 그대로 둔다
                  if (v.endsWith(' ') && matches(p.text, v)) advance(at, false)
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.shiftKey) return
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  if (typed[at]?.trim()) advance(at, true)
                  else void play(idx)
                }}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              {quiz.parts[at + 1]?.word === false && tail}
              </span>
            )
          })}
        </p>
        {card}
        {done && <Korean lesson={lesson} s={s} />}
        {done && <Note s={s} />}
        <div className="row center">
          <button disabled={idx === 0} onClick={() => open(idx - 1)}>이전</button>
          {round ? <button onClick={stop}>멈추기</button> : <button onClick={() => void play(idx, done)}>듣기</button>}
          {done ? (
            <>
              <button onClick={() => open(idx)}>다시 풀기</button>
              <button ref={nextButton} className="primary big" onClick={() => open(last ? 0 : idx + 1)}>{last ? '처음부터' : '다음 문장'}</button>
              <button aria-pressed={saved} onClick={() => patchRec(key, (x) => ({ saved: !x.saved }))}>{saved ? '저장됨' : '저장'}</button>
            </>
          ) : (
            <>
              <button aria-pressed={hint} onClick={() => setHint(!hint)}>첫 글자 힌트</button>
              <button className="primary big" onClick={check}>확인</button>
              <button disabled={last} onClick={() => open(idx + 1)}>건너뛰기</button>
            </>
          )}
        </div>
      </section>
      <div className="opts">
        <div>
          <span>빈칸으로 할 단어</span>
          <div className="seg" role="group" aria-label="빈칸으로 할 단어">
            {KINDS.map((k) => (
              <button key={k.v} aria-pressed={settings.clozeKind === k.v} onClick={() => (setSettings({ clozeKind: k.v }), reset(make(idx, k.v)))}>{k.label}</button>
            ))}
          </div>
        </div>
        <div>
          <span>빈칸 수</span>
          <div className="seg" role="group" aria-label="빈칸 수">
            {AMOUNTS.map((a) => (
              <button key={a.v} aria-pressed={settings.clozeAmount === a.v} onClick={() => (setSettings({ clozeAmount: a.v }), reset(make(idx, undefined, a.v)))}>{a.label}</button>
            ))}
          </div>
        </div>
        {options}
      </div>
      <p className="hint keys">Enter 다음 빈칸/확인 · Shift+Enter 다시 듣기 · 단어를 누르면 뜻과 발음</p>
    </>
  )
}

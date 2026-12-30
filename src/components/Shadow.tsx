import { useEffect, useRef, useState } from 'react'
import { compare, type Compared } from '../lib/compare'
import { Mic } from '../lib/mic'
import { getRecording, putRecording } from '../lib/recordings'
import { countPractice, patchRec, recKey, setSettings, useStore, type Settings } from '../lib/store'
import { hear, MODEL_MB, prepare, type Heard } from '../lib/whisper'
import { Korean } from './Korean'
import { Note } from './Note'
import type { ModeProps } from './Studio'
import { useWordCard, Words } from './WordCard'

type Phase = 'idle' | 'listen' | 'speak' | 'result' | 'original' | 'mine'
type Finish = 'auto' | 'next' | 'stay' | 'compare' | 'cancel'

const STATUS: Record<Phase, string> = {
  idle: '시작을 누르세요',
  listen: '들어 보세요',
  speak: '따라 말하세요',
  result: '비교해 보거나 다음으로',
  original: '원본',
  mine: '내 녹음',
}
const PAUSES: { v: Settings['pause']; label: string }[] = [
  { v: 3, label: '자동 +3초' },
  { v: 5, label: '자동 +5초' },
  { v: 'manual', label: '수동으로 넘기기' },
]

const QUIETS: { v: Settings['quiet']; label: string }[] = [
  { v: 0, label: '끔' },
  { v: 1, label: '1초' },
  { v: 1.5, label: '1.5초' },
  { v: 2.5, label: '2.5초' },
]
const LONGEST = 30_000 // 말이 끝난 걸 못 알아채도 여기서 끝낸다

export function Shadow({ lesson, idx, setIdx, play, stop, jump, options }: ModeProps) {
  const { settings, recs } = useStore()
  const [phase, setPhase] = useState<Phase>('idle')
  const [turn, setTurn] = useState({ ms: 0, n: 0 }) // 내 차례 막대
  const [clip, setClip] = useState<{ key: string; blob: Blob } | null>(null)
  const [result, setResult] = useState<{ key: string; heard: Heard; c: Compared } | null>(null)
  const [scoring, setScoring] = useState('') // 채점 중인 문장
  const [loading, setLoading] = useState<number | null>(null) // 모델 받는 중(%)
  const [peek, setPeek] = useState(-1)
  const [error, setError] = useState('')
  const [recording, setRecording] = useState(false)
  const [retake, setRetake] = useState(false) // 원본을 다시 듣지 않고 녹음만 다시 하는 중

  const [mic] = useState(() => new Mic())
  const token = useRef(0)
  const takes = useRef<Record<string, number>>({}) // 문장마다 몇 번째 녹음인지. 늦게 끝난 지난 채점은 버린다
  const manualNow = useRef(false) // 말하는 도중에 바꾼 설정도 따른다
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const endTurn = useRef<(how: Finish) => void>(() => {})
  const audio = useRef<{ stop: () => void } | null>(null)

  const s = lesson.sentences[idx]
  const key = recKey(lesson.id, s.id)
  const rec = recs[key]
  const last = idx === lesson.sentences.length - 1
  const myClip = clip?.key === key ? clip.blob : null
  const shownResult = result?.key === key ? result : null

  // 저장해 둔 녹음 불러오기
  useEffect(() => {
    let live = true
    void getRecording(key).then((blob) => live && blob && setClip((c) => (c?.key === key ? c : { key, blob })))
    return () => {
      live = false
    }
  }, [key])

  // 하던 일을 모두 멈추고 새 순번을 받는다. 순번이 바뀌면 이전 흐름은 스스로 끝난다
  const begin = () => {
    token.current++
    stop()
    audio.current?.stop()
    endTurn.current('cancel')
    void mic.stop()
    setRecording(false)
    return token.current
  }

  const playClip = (blob: Blob) =>
    new Promise<void>((resolve) => {
      const url = URL.createObjectURL(blob)
      const a = new Audio(url)
      const done = () => {
        a.pause()
        URL.revokeObjectURL(url)
        audio.current = null
        resolve()
      }
      audio.current = { stop: done }
      a.onended = a.onerror = done
      a.play().catch(done)
    })

  const listenBoth = async (i: number, blob: Blob, withOriginal: boolean) => {
    const my = begin()
    if (withOriginal) {
      setPhase('original')
      if (!(await play(i)) || my !== token.current) return
    }
    setPhase('mine')
    await playClip(blob)
    if (my === token.current) setPhase('result')
  }

  const score = async (k: string, en: string, blob: Blob) => {
    const take = takes.current[k]
    const stale = () => takes.current[k] !== take
    setScoring(k)
    try {
      const heard = await hear(blob)
      if (stale()) return
      const c = compare(en, heard.text)
      // 쉼표나 문장 끝에서 쉰 것은 멈춤으로 세지 않는다
      const natural = new Set((en.match(/[\w'’]+(?=[.,;:?!])/g) ?? []).map((w) => w.toLowerCase()))
      const pauses = heard.pauses.filter((p) => !natural.has(p.after.toLowerCase().replace(/[^\w'’]/g, '')))
      setResult({ key: k, heard: { ...heard, pauses }, c })
      if (heard.text) patchRec(k, () => ({ say: c.pct }))
    } catch (e) {
      console.error('[whisper]', e)
      setError('채점하지 못했어요. 처음이면 인터넷 연결을 확인하고 채점을 껐다 켜 주세요.')
    } finally {
      if (!stale()) setScoring((x) => (x === k ? '' : x))
    }
  }

  const toggleCheck = async () => {
    if (settings.check) return setSettings({ check: false })
    if (loading != null) return
    if (!localStorage.getItem('echo.whisper') && !confirm(`채점에 쓸 Whisper 모델(약 ${MODEL_MB}MB)을 Hugging Face에서 받을까요? 처음 한 번만 받아요.`)) return
    setLoading(0)
    setError('')
    try {
      await prepare(setLoading)
      localStorage.setItem('echo.whisper', '1')
      setSettings({ check: true, record: true })
    } catch (e) {
      console.error('[whisper]', e)
      setError('Whisper 모델을 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.')
    } finally {
      setLoading(null)
    }
  }

  /** listen이 false면 원본을 틀지 않고 바로 녹음한다. 이때는 끝나도 그 문장에 머문다 */
  const run = async (i: number, listen = true) => {
    const my = begin()
    const target = lesson.sentences[i]
    const k = recKey(lesson.id, target.id)
    takes.current[k] = (takes.current[k] ?? 0) + 1
    setScoring((x) => (x === k ? '' : x))
    setRetake(!listen)
    setIdx(i)
    if (listen) setPeek(-1)
    setResult(null)
    setPhase(listen ? 'listen' : 'idle')
    if (settings.record) {
      try {
        await mic.open()
        setError('')
      } catch {
        setError(listen ? '마이크를 쓸 수 없어서 녹음 없이 진행해요. 주소창 옆에서 마이크를 허용해 주세요.' : '마이크를 쓸 수 없어요. 주소창 옆에서 마이크를 허용해 주세요.')
        if (!listen) return
      }
      if (my !== token.current) return
    }
    const t0 = performance.now()
    if (listen && (!(await play(i)) || my !== token.current)) return

    // 내 차례: 들은 길이만큼에 여유 시간을 더한다
    const words = target.en.split(/\s+/).length
    const heard = Math.min(performance.now() - t0, ((words * 0.6) / settings.rate + 1.5) * 1000)
    const ms = !listen || settings.pause === 'manual' ? 0 : heard + settings.pause * 1000
    setPhase('speak')
    setTurn((t) => ({ ms, n: t.n + 1 }))
    const taping = settings.record && mic.start()
    setRecording(taping)
    const how = await new Promise<Finish>((resolve) => {
      timer.current = ms ? setTimeout(() => resolve('auto'), ms) : undefined
      endTurn.current = (h) => (clearTimeout(timer.current), resolve(h))
      if (taping && settings.quiet)
        mic.watch(settings.quiet, {
          // 말하기 시작하면 정해진 시간에 끊지 않고 끝날 때까지 기다린다
          speech: () => {
            clearTimeout(timer.current)
            timer.current = setTimeout(() => endTurn.current(manualNow.current ? 'stay' : 'auto'), LONGEST)
            setTurn((t) => ({ ...t, ms: 0 }))
          },
          quiet: () => endTurn.current(manualNow.current ? 'stay' : 'auto'),
        })
    })
    endTurn.current = () => {}
    if (how === 'cancel' || my !== token.current) return

    setRecording(false)
    const blob = await mic.stop()
    patchRec(k, (x) => ({ shadowed: (x.shadowed ?? 0) + 1 }))
    countPractice()
    if (blob) void putRecording(k, blob)
    // 다음 문장으로 바로 넘어가도 채점은 뒤에서 끝내고 점수를 남긴다
    const scored = blob && settings.check ? score(k, target.en, blob) : null
    if (my !== token.current) return
    if (blob) setClip({ key: k, blob })

    if (how === 'compare' && blob) return void listenBoth(i, blob, true)
    const more = i + 1 < lesson.sentences.length
    if (more && (how === 'next' || how === 'auto')) {
      if (scored && how === 'auto') {
        setPhase('result') // 결과를 볼 틈을 준다
        await scored
        if (my !== token.current) return
        await new Promise((ok) => setTimeout(ok, 3000))
        if (my !== token.current) return
      }
      return void run(i + 1)
    }
    setPhase('result')
  }

  const halt = () => {
    begin()
    setPhase('idle')
  }

  // 단어를 누르면 재생과 녹음을 멈춘다. 채점 결과는 그대로 둔다
  const { pick, card } = useWordCard(key, s, () => {
    begin()
    setPhase((p) => (p === 'result' ? p : 'idle'))
  })

  const manual = settings.pause === 'manual' || retake
  const setPause = (pause: Settings['pause']) => {
    setSettings({ pause })
    // 말하는 도중에 수동으로 바꾸면 이번 문장부터 기다린다
    if (pause === 'manual' && phase === 'speak') {
      clearTimeout(timer.current)
      setTurn((t) => ({ ...t, ms: 0 }))
    }
  }
  const main = () => {
    if (phase === 'speak') endTurn.current(manual && settings.record ? 'stay' : 'next')
    else if (phase === 'idle') void run(idx)
    else if (phase === 'result') void run(last ? 0 : idx + 1)
    else halt()
  }
  const mainLabel =
    phase === 'speak' ? (manual && settings.record ? '말하기 끝' : last ? '마치기' : '다음 문장')
    : phase === 'idle' ? '시작'
    : phase === 'result' ? (last ? '처음부터' : '다음 문장')
    : '멈춤'
  const next = () => {
    if (last) return
    if (phase === 'speak') endTurn.current('next')
    else void run(idx + 1)
  }
  const both = () => {
    if (phase === 'speak' && recording) endTurn.current('compare')
    else if (myClip) void listenBoth(idx, myClip, true)
  }
  const mark = (m: 'again' | 'ok') => patchRec(key, (x) => ({ mark: x.mark === m ? undefined : m }))
  const save = () => patchRec(key, (x) => ({ saved: !x.saved }))

  const onKey = (e: KeyboardEvent) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input, select, textarea')) return
    const action: (() => void) | undefined = {
      Space: main,
      Escape: halt,
      ArrowRight: next,
      ArrowLeft: () => idx > 0 && void run(idx - 1),
      KeyR: () => void run(idx),
      KeyT: () => settings.record && void run(idx, false),
      KeyC: both,
      KeyS: save,
      Digit1: () => mark('again'),
      Digit2: () => mark('ok'),
    }[e.code]
    if (action) (e.preventDefault(), action())
  }

  const live = useRef({ onKey, begin, run })
  useEffect(() => {
    manualNow.current = manual
    live.current = { onKey, begin, run }
  })
  useEffect(() => {
    const key = (e: KeyboardEvent) => live.current.onKey(e)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      live.current.begin()
      mic.close()
    }
  }, [mic])

  const seenJump = useRef(jump.n)
  useEffect(() => {
    if (jump.n === seenJump.current) return
    seenJump.current = jump.n
    void live.current.run(jump.i)
  }, [jump])

  const hidden = settings.hideText && peek !== idx

  return (
    <>
      <section className={`booth ${phase}`}>
        <div className="booth-top">
          <span>{idx + 1} / {lesson.sentences.length}</span>
          <b role="status">{STATUS[phase]}</b>
          <span className="live">{recording && '녹음 중'}</span>
        </div>
        <div className="turn" aria-hidden="true">
          {phase === 'speak' && turn.ms > 0 && <i key={turn.n} style={{ animationDuration: `${turn.ms}ms` }} />}
        </div>
        {hidden ? (
          <button className="veil" onClick={() => setPeek(idx)}>문장 보기</button>
        ) : (
          <p className="line" lang="en">
            {shownResult ? shownResult.c.words.map((w, i) => <span key={i} className={w.ok ? 'ok' : 'miss'}><Words text={w.text} onPick={pick} /> </span>) : <Words text={s.en} onPick={pick} />}
          </p>
        )}
        {!hidden && card}
        {settings.showKo && <Korean lesson={lesson} s={s} />}
        {!hidden && <Note s={s} />}
        {shownResult && (
          <p className="said">
            {shownResult.heard.text ? (
              <>
                <b>{shownResult.c.pct}%</b> 이렇게 들렸어요: <span lang="en">{shownResult.heard.text}</span>
                <br />
                분당 {shownResult.heard.wpm}단어
                {shownResult.heard.pauses.length > 0
                  ? <> · 멈춘 곳: {shownResult.heard.pauses.map((p, i) => <span key={i}>{i > 0 && ', '}<span lang="en">{p.after.replace(/[.,!?]+$/, '')}</span> 뒤 {p.sec.toFixed(1)}초</span>)}</>
                  : ' · 중간에 멈추지 않았어요'}
              </>
            ) : '말소리가 들리지 않았어요. 다시 말해 보세요.'}
          </p>
        )}
        {scoring === key && <p className="said">채점하는 중이에요…</p>}
        <div className="row center">
          <button disabled={idx === 0} onClick={() => void run(idx - 1)}>이전</button>
          <button onClick={() => void run(idx)}>다시 듣기</button>
          <button className="primary big" onClick={main}>{mainLabel}</button>
          <button disabled={last} onClick={next}>다음</button>
        </div>
        <div className="row center">
          <div className="seg" role="group" aria-label="다음 문장으로 넘기는 방식">
            {PAUSES.map((p) => <button key={p.v} aria-pressed={settings.pause === p.v} onClick={() => setPause(p.v)}>{p.label}</button>)}
          </div>
          <button aria-pressed={settings.check} disabled={loading != null} onClick={() => void toggleCheck()}>{loading != null ? `채점 준비 중 ${loading}%` : '채점'}</button>
        </div>
        <div className="row center">
          <button disabled={!settings.record} onClick={() => void run(idx, false)}>다시 녹음</button>
          <button disabled={!myClip} onClick={() => myClip && void listenBoth(idx, myClip, false)}>내 녹음</button>
          <button disabled={!myClip && !recording} onClick={both}>비교 듣기</button>
          <button className="mark again" aria-pressed={rec?.mark === 'again'} onClick={() => mark('again')}>다시</button>
          <button className="mark ok" aria-pressed={rec?.mark === 'ok'} onClick={() => mark('ok')}>됐음</button>
          <button aria-pressed={!!rec?.saved} onClick={save}>{rec?.saved ? '저장됨' : '저장'}</button>
        </div>
      </section>
      {error && <p className="error">{error}</p>}
      <div className="opts">
        <div>
          <span>말이 끝나면 자동으로 {settings.check ? '채점' : '녹음 끝내기'}</span>
          <div className="seg" role="group" aria-label="말이 끝난 뒤 기다리는 시간">
            {QUIETS.map((q) => <button key={q.v} disabled={!settings.record} aria-pressed={settings.quiet === q.v} onClick={() => setSettings({ quiet: q.v })}>{q.label}</button>)}
          </div>
        </div>
        {options}
        <div className="toggles">
          <button aria-pressed={settings.record} onClick={() => (setSettings(settings.record ? { record: false, check: false } : { record: true }), settings.record && phase !== 'speak' && mic.close())}>녹음</button>
          <button aria-pressed={settings.showKo} onClick={() => setSettings({ showKo: !settings.showKo })}>번역</button>
          <button aria-pressed={settings.hideText} onClick={() => setSettings({ hideText: !settings.hideText })}>문장 숨기기</button>
        </div>
      </div>
      {settings.check && <p className="hint">채점은 이 컴퓨터 안에서 해요. 목소리는 밖으로 나가지 않아요. 발음 점수가 아니라, 단어가 알아들리는지 보는 점수예요.</p>}
      <p className="hint keys">단어를 누르면 뜻과 발음 · Space 시작/다음 · R 다시 듣기 · T 다시 녹음 · C 비교 · ←/→ 이동 · 1 다시 · 2 됐음 · S 저장 · Esc 멈춤</p>
    </>
  )
}

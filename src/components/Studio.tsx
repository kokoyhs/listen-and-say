import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { MINE, setSettings, useStore, type Lesson } from '../lib/store'
import { say, stopSaying, useVoices } from '../lib/voice'
import { Dictation } from './Dictation'
import { Shadow } from './Shadow'
import { YouTubePlayer, type PlayerHandle } from './YouTubePlayer'

export interface ModeProps {
  lesson: Lesson
  idx: number
  setIdx: (i: number) => void
  play: (i: number) => Promise<boolean>
  stop: () => void
  jump: { i: number; n: number } // 목록에서 고른 문장. n이 바뀌면 다시 재생
  options: ReactNode // 속도, 목소리
}

const RATES = [0.5, 0.75, 1, 1.25]

export function Studio({ lesson, mode, startAt }: { lesson: Lesson; mode: 'shadow' | 'dictation'; startAt: number }) {
  const { settings } = useStore()
  const voices = useVoices()
  const player = useRef<PlayerHandle>(null)
  const [idx, setIdx] = useState(Math.min(Math.max(0, startAt), lesson.sentences.length - 1))
  const [videoFailed, setVideoFailed] = useState(false)
  const [silent, setSilent] = useState(false)
  const list = useRef<HTMLOListElement>(null)

  const timed = !!lesson.youtubeId && lesson.sentences.every((s) => s.start != null)
  const video = timed && !videoFailed

  const play = (i: number) => {
    const s = lesson.sentences[i]
    if (!video) return say(s.en, settings.rate, settings.voice, () => setSilent(true))
    if (!player.current) return Promise.resolve(false)
    const words = s.en.split(/\s+/).length
    // 다음 문장까지 긴 침묵이나 음악이 있으면 다 기다리지 않는다
    const end = Math.min(s.end ?? lesson.sentences[i + 1]?.start ?? lesson.end ?? Infinity, s.start! + words + 3)
    return player.current.play(s.start!, Math.max(end, s.start! + 0.4), settings.rate)
  }
  const stop = useCallback(() => {
    player.current?.stop()
    stopSaying()
  }, [])
  useEffect(() => stop, [stop])

  useEffect(() => {
    const box = list.current
    const el = box?.children[idx] as HTMLElement | undefined
    if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2 })
  }, [idx, mode])

  const [jump, setJump] = useState({ i: -1, n: 0 })
  const options = (
    <>
      <div>
        <span>속도</span>
        <div className="seg">
          {RATES.map((r) => <button key={r} aria-pressed={settings.rate === r} onClick={() => setSettings({ rate: r })}>{r}x</button>)}
        </div>
      </div>
      {video && mode === 'dictation' && (
        <div className="toggles">
          <button aria-pressed={settings.cover} onClick={() => setSettings({ cover: !settings.cover })}>영상 자막 가리기</button>
        </div>
      )}
      {!video && voices.length > 0 && (
        <label>
          <span>목소리</span>
          <select value={settings.voice} onChange={(e) => (setSettings({ voice: e.target.value }), e.target.blur())}>
            <option value="">기본</option>
            {voices.map((v) => <option key={v.voiceURI} value={v.name}>{v.name} ({v.lang})</option>)}
          </select>
        </label>
      )}
    </>
  )
  const props = { lesson, idx, setIdx, play, stop, jump, options }

  return (
    <div className="studio">
      <header>
        <a className="btn" href={lesson.id === MINE ? '#/saved' : `#/lesson/${lesson.id}`}>나가기</a>
        <b className="studio-title">{lesson.title}</b>
        <div className="chips" role="group" aria-label="연습 방식">
          <a className="chip" aria-current={mode === 'shadow'} href={`#/studio/${lesson.id}/shadow/${idx}`}>쉐도잉</a>
          <a className="chip" aria-current={mode === 'dictation'} href={`#/studio/${lesson.id}/dictation/${idx}`}>받아쓰기</a>
        </div>
      </header>

      <div className="stage">
        {video && (
          <div className="screen">
            <YouTubePlayer videoId={lesson.youtubeId} ref={player} onFail={() => setVideoFailed(true)} />
            {mode === 'dictation' && settings.cover && <div className="cover" aria-hidden="true">자막 가림</div>}
          </div>
        )}
        {videoFailed && <p className="error">이 영상은 여기서 재생할 수 없어요. 컴퓨터 음성으로 연습해요.</p>}
        {silent && !video && <p className="error">이 브라우저에서는 컴퓨터 음성이 나오지 않아요. Chrome이나 Safari에서 열어 주세요.</p>}
        {mode === 'shadow' ? <Shadow {...props} /> : <Dictation {...props} />}
      </div>

      <ol className="track" ref={list}>
        {lesson.sentences.map((s, i) => (
          <li key={s.id}>
            <button aria-current={i === idx} onClick={() => setJump((j) => ({ i, n: j.n + 1 }))}>
              <span className="n">{i + 1}</span>
              <TrackText lessonId={lesson.id} id={s.id} en={s.en} hidden={mode === 'dictation' || settings.hideText} mode={mode} />
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}

function TrackText({ lessonId, id, en, hidden, mode }: { lessonId: string; id: string; en: string; hidden: boolean; mode: string }) {
  const { recs, settings } = useStore()
  const r = recs[`${lessonId}/${id}`]
  const score = settings.dictation === 'cloze' ? r?.cloze : r?.dict
  const reveal = !hidden || (mode === 'dictation' && score != null)
  return (
    <>
      <span className="t" lang="en">{reveal ? en : '· · ·'}</span>
      {mode === 'dictation'
        ? score != null && <span className="tag">{score}%</span>
        : r?.mark
          ? <span className={`tag ${r.mark}`}>{r.mark === 'ok' ? '됐음' : '다시'}</span>
          : !!r?.shadowed && <span className="tag">{r.say != null ? `${r.say}%` : `${r.shadowed}회`}</span>}
    </>
  )
}

import { useEffect, useRef, useState } from 'react'
import { CAN_FETCH, CHANNEL, DEFAULTS, splitParts } from '../lib/channel'
import { suggestLevel } from '../lib/level'
import { parseCaptions, parseScript, parseYouTubeId, toScript, type Json3 } from '../lib/parse'
import { deleteRecordings } from '../lib/recordings'
import { go, useRoute } from '../lib/route'
import { addLessons, allLessons, LEVELS, MINE, removeLesson, upsertLesson, useStore, withIds, type Lesson, type Level } from '../lib/store'
import { canTranslate, translateAll, translateLesson } from '../lib/translate'

export function LessonForm({ lesson }: { lesson?: Lesson }) {
  const [, preset] = useRoute()
  const store = useStore()
  const video = !lesson && !CAN_FETCH ? DEFAULTS.find((v) => v.id === preset) : undefined // 스크립트만 붙여넣으면 되는 기본 레슨
  const [title, setTitle] = useState(lesson?.title ?? video?.title ?? '')
  const [url, setUrl] = useState(() => {
    const id = lesson ? lesson.youtubeId : preset
    return id ? `https://youtu.be/${id}` : ''
  })
  const [topic, setTopic] = useState(lesson?.topic ?? (video ? CHANNEL.topic : ''))
  const [picked, setPicked] = useState<Level | null>(lesson?.level ?? null) // 직접 고른 레벨
  const [script, setScript] = useState(lesson ? toScript(lesson.sentences) : '')

  const [channel, setChannel] = useState(lesson?.channel ?? video?.channel ?? '')
  const [translate, setTranslate] = useState(true)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const latest = useRef('')

  const youtubeId = parseYouTubeId(url)
  const sentences = parseScript(script)
  const timed = sentences.length > 0 && sentences.every((s) => s.start != null)
  const suggested = suggestLevel(sentences)
  const level = picked ?? suggested ?? 'B1'
  const badUrl = !!url.trim() && !youtubeId

  const load = async (id: string) => {
    latest.current = id
    setLoading(true)
    setMessage({ text: '자막을 가져오는 중이에요. 10초쯤 걸려요.' })
    try {
      const r = await fetch(`/api/captions?v=${id}`)
      if (!r.headers.get('content-type')?.includes('json')) throw new Error('자막 자동 가져오기는 이 컴퓨터에서 npm run dev로 켰을 때만 돼요. 스크립트를 붙여넣어 주세요.')
      const d = (await r.json()) as { error?: string; title: string; channel: string; embeddable: boolean; auto?: boolean; captions: Json3 | null }
      if (latest.current !== id) return
      if (d.error) throw new Error(d.error)
      setTitle((t) => t || d.title)
      setChannel(d.channel)
      const list = d.captions ? parseCaptions(d.captions) : []
      if (!list.length) throw new Error('이 영상에는 영어 자막이 없어요. 다른 영상을 고르거나 스크립트를 붙여넣어 주세요.')
      setScript(toScript(list))
      if (!d.embeddable) setMessage({ text: '자막은 가져왔지만, 이 영상은 다른 사이트에서 재생할 수 없게 막혀 있어요.', error: true })
      else setMessage({ text: `${list.length}문장을 가져왔어요.${d.auto ? ' 자동 자막이라 틀린 곳이 있을 수 있어요.' : ''}` })
    } catch (e) {
      if (latest.current === id) setMessage({ text: e instanceof Error ? e.message : '자막을 가져오지 못했어요.', error: true })
    } finally {
      if (latest.current === id) setLoading(false)
    }
  }

  // 첫 화면에서 링크를 넣고 왔으면 바로 가져온다
  useEffect(() => {
    if (CAN_FETCH && !lesson && preset && latest.current !== preset) void load(preset)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !sentences.length || badUrl) return
    if (video && youtubeId === video.id && timed) {
      const parts = splitParts({ ...video, title: title.trim() }, sentences, level).map((l) => ({ ...l, topic: topic.trim() || CHANNEL.topic }))
      if (!addLessons(parts)) return alert('브라우저 저장 공간이 모자라요. 안 쓰는 레슨을 지우고 다시 해 주세요.')
      if (translate) void translateAll(parts)
      return go(`/video/${video.id}`)
    }
    const id = lesson?.id ?? crypto.randomUUID()
    const made: Lesson = { id, title: title.trim(), topic: topic.trim() || '기타', level, youtubeId, ...(youtubeId && channel ? { channel } : {}), ...(lesson?.part && youtubeId === lesson.youtubeId ? { part: lesson.part, end: lesson.end } : {}), sentences: withIds(sentences), updated: Date.now() }
    upsertLesson(made)
    if (translate) void translateLesson(made)
    go(`/lesson/${id}`)
  }

  return (
    <form className="form" onSubmit={submit}>
      <h1>{lesson ? '레슨 편집' : '레슨 만들기'}</h1>
      <label>YouTube 링크 (선택)
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." />
        {badUrl && <span className="error">YouTube 링크를 인식하지 못했어요.</span>}
      </label>
      {video && <p className="hint"><a href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noreferrer">YouTube에서 이 영상 열기</a></p>}
      {!CAN_FETCH && <p className="hint">YouTube 영상 설명을 펼쳐 "스크립트 표시"를 누르고, 나온 글을 시간까지 복사해 아래에 붙여넣으세요.</p>}
      {CAN_FETCH && <div className="row">
        <button
          type="button"
          disabled={!youtubeId || loading}
          onClick={() => {
            if (!script.trim() || confirm('지금 있는 스크립트를 새로 가져온 자막으로 바꿀까요?')) void load(youtubeId)
          }}
        >
          자막 가져오기
        </button>
        {message && <span className={message.error ? 'error' : 'hint'} role="status">{message.text}</span>}
      </div>}
      <label>제목
        <input value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="예: Morning routine vlog" />
      </label>
      <div className="two">
        <label>주제
          <input value={topic} onChange={(e) => setTopic(e.target.value)} list="topics" placeholder="예: 일상 회화" />
          <datalist id="topics">{[...new Set(allLessons(store).filter((l) => l.id !== MINE).map((l) => l.topic))].map((t) => <option key={t} value={t} />)}</datalist>
        </label>
        <label>레벨
          <select value={level} onChange={(e) => setPicked(e.target.value as Level)}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
        </label>
      </div>
      {suggested && <p className="hint">추천 레벨은 {suggested}예요. 문장 길이, 단어, 말 속도로 어림한 값이에요.</p>}
      <label>스크립트
        <textarea
          rows={14}
          required
          value={script}
          onChange={(e) => setScript(e.target.value)}
          placeholder={(CAN_FETCH ? '링크를 넣고 "자막 가져오기"를 누르면 채워져요.\n' : '') + 'YouTube의 "스크립트 표시"를 시간까지 복사해 붙여넣어도 돼요.\n조각난 자막은 문장으로 이어 붙여요.\n\nSRT, VTT 자막이나 그냥 영어 글도 돼요.\n번역을 넣으려면: How are you? | 잘 지내?'}
        />
      </label>
      {sentences.length > 0 && (
        <div className="preview">
          <b>{sentences.length}문장</b>
          <span>{youtubeId ? (timed ? '영상 소리로 연습해요.' : '시간이 없는 문장이 있어서 영상 대신 컴퓨터 음성으로 연습해요.') : '컴퓨터 음성으로 연습해요.'}</span>
          <ol>{sentences.slice(0, 4).map((s, i) => <li key={i} lang="en">{s.en}</li>)}</ol>
        </div>
      )}
      {sentences.some((s) => !s.ko) &&
        (canTranslate() ? (
          <div>
            <label className="check">
              <input type="checkbox" checked={translate} onChange={(e) => setTranslate(e.target.checked)} /> 저장할 때 한국어 번역 넣기
            </label>
            <p className="hint">번역이 없는 문장만 Chrome 번역 기능으로 채워요. 처음 한 번은 Chrome이 번역 파일을 받아요.</p>
          </div>
        ) : (
          <p className="hint">자동 번역은 PC용 Chrome에서만 돼요. 이 브라우저에서는 문장 뒤에 | 를 붙이고 번역을 직접 써 주세요.</p>
        ))}
      <div className="row">
        <button className="primary">저장</button>
        <button type="button" onClick={() => go(lesson ? `/lesson/${lesson.id}` : '/')}>취소</button>
        {lesson && (
          <button
            type="button"
            className="danger"
            onClick={() => {
              if (!confirm(`'${lesson.title}' 레슨과 기록, 녹음을 삭제할까요? 되돌릴 수 없어요.`)) return
              removeLesson(lesson.id)
              void deleteRecordings(lesson.id)
              go('/')
            }}
          >
            삭제
          </button>
        )}
      </div>
    </form>
  )
}

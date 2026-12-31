import { useState } from 'react'
import { go } from '../lib/route'
import { parseYouTubeId } from '../lib/parse'
import { CAN_FETCH, CHANNEL, DEFAULTS, partCount, videoTitle } from '../lib/channel'
import { allLessons, LEVELS, MINE, recKey, useStore, type Lesson, type Level } from '../lib/store'

export function Library() {
  const store = useStore()
  const [q, setQ] = useState('')
  const [topic, setTopic] = useState('')
  const [level, setLevel] = useState<Level | ''>('')
  const [url, setUrl] = useState('')
  const lessons = allLessons(store).filter((l) => l.id !== MINE) // 직접 넣은 문장은 문장 보관함에만 둔다
  const topics = [...new Set([...lessons.map((l) => l.topic), ...(DEFAULTS.length ? [CHANNEL.topic] : [])])]
  const needle = q.trim().toLowerCase()
  const shown = lessons.filter(
    (l) =>
      (!topic || l.topic === topic) &&
      (!level || l.level === level) &&
      (!needle || l.title.toLowerCase().includes(needle) || l.sentences.some((s) => s.en.toLowerCase().includes(needle) || s.ko?.includes(needle))),
  )
  // 나눈 영상은 카드 하나로 묶는다. 검색할 때는 찾은 파트를 그대로 보여 준다
  const cards = needle ? shown : shown.filter((l, i) => !l.part || shown.findIndex((x) => x.part && x.youtubeId === l.youtubeId) === i)
  // 아직 열지 않은 기본 채널 레슨
  const fresh = DEFAULTS.filter(
    (v) =>
      !store.lessons.some((l) => l.youtubeId === v.id) &&
      (!topic || topic === CHANNEL.topic) && (!level || level === v.level) && (!needle || v.title.toLowerCase().includes(needle)),
  )
  const videoId = parseYouTubeId(url)
  const card = (l: Lesson) =>
    l.part && !needle ? (
      <VideoCard key={l.id} id={l.youtubeId} title={videoTitle(l)} level={l.level} topic={l.topic} parts={lessons.filter((x) => x.part && x.youtubeId === l.youtubeId).length} />
    ) : (
      <Card key={l.id} lesson={l} />
    )

  // 마지막으로 연습한 레슨
  const last = Object.entries(store.recs).filter(([k]) => !k.startsWith(`${MINE}/`)).sort((a, b) => b[1].updated - a[1].updated)[0]?.[0].split('/')[0]
  const recent = lessons.find((l) => l.id === last)

  return (
    <>
      <h1>듣고, 멈추고, 따라 말하기</h1>
      <form
        className="maker"
        onSubmit={(e) => {
          e.preventDefault()
          if (videoId) go(`/new/${videoId}`)
        }}
      >
        <label htmlFor="yt">
          <b>YouTube로 레슨 만들기</b>
          <span>{CAN_FETCH ? '링크만 넣으면 영어 자막을 가져와 문장으로 나눠요.' : '링크를 넣고 YouTube의 스크립트를 붙여넣어요.'}</span>
        </label>
        <input id="yt" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." />
        <button className="primary" disabled={!videoId}>레슨 만들기</button>
        {url.trim() && !videoId && <p className="error">YouTube 링크를 인식하지 못했어요.</p>}
      </form>

      {recent && (
        <section>
          <h2>이어서 하기</h2>
          <div className="grid"><Card lesson={recent} /></div>
        </section>
      )}

      <section>
        <h2>모든 레슨</h2>
        <div className="filters">
          <input type="search" aria-label="레슨과 문장 검색" value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목이나 문장으로 검색" />
          <select aria-label="주제" value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">모든 주제</option>
            {topics.map((t) => <option key={t}>{t}</option>)}
          </select>
          <div className="chips" role="group" aria-label="레벨">
            <button aria-pressed={!level} onClick={() => setLevel('')}>전체</button>
            {LEVELS.map((l) => <button key={l} aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>)}
          </div>
        </div>
        {shown.length + fresh.length ? (
          <div className="grid">
            {cards.filter((l) => !l.builtin).map(card)}
            {fresh.map((v) => <VideoCard key={v.id} id={v.id} title={v.title} level={v.level} topic={CHANNEL.topic} parts={partCount(v.count)} paste={!CAN_FETCH} />)}
            {cards.filter((l) => l.builtin).map(card)}
          </div>
        ) : (
          <p className="empty">조건에 맞는 레슨이 없어요. 필터를 줄이거나 새 레슨을 만들어 보세요.</p>
        )}
      </section>
    </>
  )
}

function VideoCard({ id, title, level, topic, parts, paste }: { id: string; title: string; level: Level; topic: string; parts: number; paste?: boolean }) {
  return (
    <a className="card" href={paste ? `#/new/${id}` : `#/video/${id}`}>
      <img className="thumb" src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" loading="lazy" />
      <span className="card-body">
        <b>{title}</b>
        <span className="meta">
          <span className={`level ${level[0]}`}>{level}</span>
          {topic} · {paste ? '스크립트 붙여넣기' : `파트 ${parts}개`}
        </span>
      </span>
    </a>
  )
}

function Card({ lesson }: { lesson: Lesson }) {
  const { recs } = useStore()
  const done = lesson.sentences.filter((s) => recs[recKey(lesson.id, s.id)]?.shadowed).length
  return (
    <a className="card" href={`#/lesson/${lesson.id}`}>
      {lesson.youtubeId ? (
        <img className="thumb" src={`https://i.ytimg.com/vi/${lesson.youtubeId}/mqdefault.jpg`} alt="" loading="lazy" />
      ) : (
        <span className="thumb text" lang="en">{lesson.sentences[0]?.en}</span>
      )}
      <span className="card-body">
        <b>{lesson.title}</b>
        <span className="meta">
          <span className={`level ${lesson.level[0]}`}>{lesson.level}</span>
          {lesson.topic} · {lesson.sentences.length}문장
        </span>
        <span className="bar" title={`${done}/${lesson.sentences.length} 따라 말함`}>
          <i style={{ width: `${(done / Math.max(1, lesson.sentences.length)) * 100}%` }} />
        </span>
      </span>
    </a>
  )
}

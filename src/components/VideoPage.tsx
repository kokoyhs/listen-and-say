import { useEffect, useState } from 'react'
import { CHANNEL, DEFAULTS, prepare, videoTitle, type Video } from '../lib/channel'
import { deleteRecordings } from '../lib/recordings'
import { go } from '../lib/route'
import { allLessons, recKey, removeLesson, useStore } from '../lib/store'
import { canTranslate, translateAll, useJob } from '../lib/translate'

/** 긴 영상 하나를 나눈 파트 목록 */
export function VideoPage({ id }: { id: string }) {
  const store = useStore()
  const { recs } = store
  const own = store.lessons.filter((l) => l.part && l.youtubeId === id)
  const parts = (own.length ? own : allLessons(store)).filter((l) => l.part && l.youtubeId === id).sort((a, b) => a.part! - b.part!)
  const noKo = parts.filter((l) => l.sentences.some((s) => !s.ko))
  const job = useJob(noKo[0]?.id ?? '')
  if (!parts.length) {
    const video = DEFAULTS.find((v) => v.id === id)
    if (video) return <Preparing video={video} />
    return <p className="empty">이 영상으로 만든 레슨이 없어요. <a href="#/">레슨 목록으로</a></p>
  }

  const title = videoTitle(parts[0])
  const working = !!job && job.state !== 'error'
  return (
    <>
      <p className="crumb"><a href="#/">레슨</a> / {parts[0].topic}</p>
      <div className="title-row">
        <h1 lang="en">{title}</h1>
        <span className={`level ${parts[0].level[0]}`}>{parts[0].level}</span>
        {!parts[0].builtin && <button
          className="danger"
          onClick={() => {
            if (!confirm(`'${title}' 파트 ${parts.length}개와 기록, 녹음을 모두 삭제할까요? 되돌릴 수 없어요.`)) return
            go('/') // 먼저 나가야 기본 레슨이 바로 다시 만들어지지 않는다
            for (const l of parts) {
              removeLesson(l.id)
              void deleteRecordings(l.id)
            }
          }}
        >
          삭제
        </button>}
      </div>
      <p className="hint">
        영상: <a href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noreferrer">{parts[0].channel}</a> · {parts[0].builtin ? 'CC BY 영상의 자막을 다듬고 번역했어요.' : '자동 자막이라 틀린 곳이 있을 수 있어요.'}
      </p>
      {noKo.length > 0 && (
        <div className="row translate">
          {canTranslate() ? (
            <>
              <button disabled={working} onClick={() => void translateAll(noKo)}>한국어 번역 넣기</button>
              <span className={job?.state === 'error' ? 'error' : 'hint'} role="status">
                {job?.state === 'error' ? '번역하지 못했어요. 다시 눌러 주세요.'
                : working ? `번역하는 중이에요. 파트 ${noKo.length}개 남았어요.`
                : `파트 ${noKo.length}개에 번역이 없는 문장이 있어요.`}
              </span>
            </>
          ) : (
            <span className="hint">자동 번역은 PC용 Chrome에서만 돼요.</span>
          )}
        </div>
      )}
      <ol className="lines">
        {parts.map((l) => {
          const done = l.sentences.filter((s) => recs[recKey(l.id, s.id)]?.shadowed).length
          return (
            <li key={l.id}>
              <a href={`#/lesson/${l.id}`}>
                <span className="n">{l.part}</span>
                <span className="t"><span lang="en">{l.sentences[0]?.en}</span></span>
                <span className="meta">{done}/{l.sentences.length}</span>
              </a>
            </li>
          )
        })}
      </ol>
    </>
  )
}

/** 기본 채널 레슨을 처음 열면 자막을 가져온다 */
function Preparing({ video }: { video: Video }) {
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let live = true
    prepare(video).catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [video, tries])
  return (
    <>
      <p className="crumb"><a href="#/">레슨</a> / {CHANNEL.topic}</p>
      <h1 lang="en">{video.title}</h1>
      {error ? (
        <div className="row">
          <span className="error" role="alert">{error}</span>
          <button onClick={() => (setError(''), setTries(tries + 1))}>다시 해 보기</button>
        </div>
      ) : (
        <p className="hint" role="status">레슨을 준비하는 중이에요. 처음 열 때만 잠깐 걸려요.</p>
      )}
    </>
  )
}

import { allLessons, patchRec, recKey, useStore, type Lesson } from '../lib/store'
import { videoTitle } from '../lib/channel'
import { canTranslate, translateLesson, useJob } from '../lib/translate'

export function LessonPage({ lesson }: { lesson: Lesson }) {
  const store = useStore()
  const { recs } = store
  const rec = (id: string) => recs[recKey(lesson.id, id)]
  const total = lesson.sentences.length
  const job = useJob(lesson.id)
  const noKo = lesson.sentences.filter((s) => !s.ko).length
  const spoken = lesson.sentences.filter((s) => rec(s.id)?.shadowed).length
  const typed = lesson.sentences.filter((s) => (rec(s.id)?.dict ?? rec(s.id)?.cloze) != null).length
  const next = (done: (id: string) => boolean) => Math.max(0, lesson.sentences.findIndex((s) => !done(s.id)))

  const sibling = (d: number) => (lesson.part ? allLessons(store).find((l) => l.youtubeId === lesson.youtubeId && l.part === lesson.part! + d) : undefined)
  const [prevPart, nextPart] = [sibling(-1), sibling(1)]

  return (
    <>
      <p className="crumb">
        <a href="#/">레슨</a> / {lesson.part ? <a href={`#/video/${lesson.youtubeId}`}>{videoTitle(lesson)}</a> : lesson.topic}
      </p>
      <div className="title-row">
        <h1>{lesson.title}</h1>
        <span className={`level ${lesson.level[0]}`}>{lesson.level}</span>
        {!lesson.builtin && <a className="btn" href={`#/edit/${lesson.id}`}>편집</a>}
      </div>
      {lesson.youtubeId && (
        <p className="hint">
          영상: <a href={`https://www.youtube.com/watch?v=${lesson.youtubeId}`} target="_blank" rel="noreferrer">{lesson.channel || 'YouTube'}</a>
          {lesson.builtin && <> · <a href="https://support.google.com/youtube/answer/2797468" target="_blank" rel="noreferrer">CC BY</a> 영상의 자막을 다듬고 번역했어요.</>}
        </p>
      )}
      <div className="modes">
        <a href={`#/studio/${lesson.id}/shadow/${next((id) => !!rec(id)?.shadowed)}`}>
          <b>쉐도잉</b><span>문장을 듣고 따라 말하기</span><em>{spoken}/{total}</em>
        </a>
        <a href={`#/studio/${lesson.id}/dictation/${next((id) => (rec(id)?.dict ?? rec(id)?.cloze) != null)}`}>
          <b>받아쓰기</b><span>그대로 쓰기, 빈칸 채우기</span><em>{typed}/{total}</em>
        </a>
      </div>
      {(prevPart || nextPart) && (
        <div className="row parts-nav">
          {prevPart && <a className="btn" href={`#/lesson/${prevPart.id}`}>이전 파트</a>}
          {nextPart && <a className="btn" href={`#/lesson/${nextPart.id}`}>다음 파트</a>}
        </div>
      )}
      <h2>{total}문장</h2>
      {!lesson.builtin && noKo > 0 && (
        <div className="row translate">
          {canTranslate() ? (
            <>
              <button disabled={!!job && job.state !== 'error'} onClick={() => void translateLesson(lesson)}>한국어 번역 넣기</button>
              <span className={job?.state === 'error' ? 'error' : 'hint'} role="status">
                {!job ? `${noKo}문장에 번역이 없어요. 처음 한 번은 Chrome이 번역 파일을 받아요.`
                : job.state === 'loading' ? `번역을 준비하는 중이에요… ${job.done}%`
                : job.state === 'working' ? `${job.total}문장 중 ${job.done}문장을 번역했어요.`
                : '번역하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'}
              </span>
            </>
          ) : (
            <span className="hint">{noKo}문장에 번역이 없어요. 자동 번역은 PC용 Chrome에서만 돼요.</span>
          )}
        </div>
      )}
      <p className="hint">문장을 누르면 거기부터 쉐도잉을 시작해요.</p>
      <ol className="lines">
        {lesson.sentences.map((s, i) => {
          const r = rec(s.id)
          return (
            <li key={s.id}>
              <a href={`#/studio/${lesson.id}/shadow/${i}`}>
                <span className="n">{i + 1}</span>
                <span className="t">
                  <span lang="en">{s.en}</span>
                  {s.ko && <small>{s.ko}</small>}
                  {s.note && <small className="note">{s.note}</small>}
                </span>
                {r?.mark && <span className={`tag ${r.mark}`}>{r.mark === 'ok' ? '됐음' : '다시'}</span>}
              </a>
              <button aria-pressed={!!r?.saved} onClick={() => patchRec(recKey(lesson.id, s.id), (x) => ({ saved: !x.saved }))}>
                {r?.saved ? '저장됨' : '저장'}
              </button>
            </li>
          )
        })}
      </ol>
    </>
  )
}

import type { Lesson, Sentence } from '../lib/store'
import { canTranslate, translateLesson, useJob } from '../lib/translate'

/** 문장의 번역. 비어 있으면 여기서 바로 레슨 전체의 번역을 넣을 수 있다 */
export function Korean({ lesson, s }: { lesson: Lesson; s: Sentence }) {
  const job = useJob(lesson.id)
  if (s.ko) return <p className="ko">{s.ko}</p>
  if (lesson.builtin) return null
  if (!canTranslate()) return <p className="ko">이 문장에는 번역이 없어요. PC용 Chrome에서 열면 자동으로 넣을 수 있어요.</p>
  if (job && job.state !== 'error') return <p className="ko" role="status">{job.state === 'loading' ? `번역을 준비하는 중이에요… ${job.done}%` : '번역하는 중이에요…'}</p>
  return (
    <p className="ko">
      {job ? '번역하지 못했어요. 인터넷 연결을 확인해 주세요.' : '이 레슨에는 아직 번역이 없어요.'}{' '}
      <button className="reveal" onClick={() => void translateLesson(lesson)}>한국어 번역 넣기</button>
    </p>
  )
}

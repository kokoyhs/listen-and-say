import { useEffect } from 'react'
import { Library } from './components/Library'
import { LessonForm } from './components/LessonForm'
import { LessonPage } from './components/LessonPage'
import { PronPractice } from './components/PronPractice'
import { Saved } from './components/Saved'
import { Stats } from './components/Stats'
import { Studio } from './components/Studio'
import { VideoPage } from './components/VideoPage'
import { WordBook } from './components/WordBook'
import { useRoute } from './lib/route'
import { allLessons, MINE, useStore } from './lib/store'

const NAV = [
  { path: '', label: '레슨' },
  { path: 'new', label: '레슨 만들기' },
  { path: 'saved', label: '문장 보관함' },
  { path: 'words', label: '단어장' },
  { path: 'stats', label: '내 기록' },
  { path: 'pron', label: '발음 연습' },
]

export default function App() {
  const [page, id, mode, at] = useRoute()
  const store = useStore()
  const mine = (page === 'lesson' || page === 'edit') && id === MINE // 직접 넣은 문장은 레슨 화면 대신 문장 보관함에서 본다
  const lesson = id ? allLessons(store).find((l) => l.id === id) : undefined
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page, id])

  if (page === 'studio' && lesson)
    return <Studio key={lesson.id} lesson={lesson} mode={mode === 'dictation' ? 'dictation' : 'shadow'} startAt={Number(at) || 0} />

  return (
    <div className="shell">
      <nav className="side">
        <a className="brand" href="#/">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width="30" height="30" /> Listen &amp; Say
        </a>
        {NAV.map((n) => (
          <a key={n.path} href={`#/${n.path}`} aria-current={page === n.path || (((page === 'lesson' || page === 'video') && n.path === '')) ? 'page' : undefined}>
            {n.label}
          </a>
        ))}
      </nav>
      <main className="page">
        {mine ? <Saved />
        : page === 'lesson' && lesson ? <LessonPage lesson={lesson} />
        : page === 'new' ? <LessonForm key="new" />
        : page === 'edit' && lesson && !lesson.builtin ? <LessonForm key={lesson.id} lesson={lesson} />
        : page === 'video' && id ? <VideoPage key={id} id={id} />
        : page === 'saved' ? <Saved />
        : page === 'words' ? <WordBook />
        : page === 'stats' ? <Stats />
        : page === 'pron' ? <PronPractice />
        : <Library />}
      </main>
    </div>
  )
}

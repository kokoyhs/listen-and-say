import { useEffect, useState } from 'react'
import { allLessons, patchWord, removeWord, useStore, type SavedWord } from '../lib/store'
import { say, stopSaying } from '../lib/voice'
import { pronounce } from '../lib/words'

export function WordBook() {
  const store = useStore()
  const [tab, setTab] = useState<'todo' | 'known'>('todo')
  const [hide, setHide] = useState(false)
  useEffect(() => stopSaying, [])

  const all = Object.values(store.words).sort((a, b) => b.added - a.added)
  const items = all.filter((w) => !!w.known === (tab === 'known'))
  const where = (w: SavedWord) => {
    for (const l of allLessons(store)) {
      if (!w.from.startsWith(`${l.id}/`)) continue
      const i = l.sentences.findIndex((s) => `${l.id}/${s.id}` === w.from)
      if (i >= 0) return { title: l.title, href: `#/studio/${l.id}/shadow/${i}` }
    }
  }
  return (
    <>
      <h1>단어장</h1>
      <div className="row">
        <div className="chips" role="group" aria-label="종류">
          <button aria-pressed={tab === 'todo'} onClick={() => setTab('todo')}>외울 단어 {all.filter((w) => !w.known).length}</button>
          <button aria-pressed={tab === 'known'} onClick={() => setTab('known')}>외운 단어 {all.filter((w) => w.known).length}</button>
        </div>
        {items.length > 0 && <button aria-pressed={hide} onClick={() => setHide(!hide)}>뜻 가리기</button>}
      </div>
      {items.length ? (
        <ol className="words">
          {items.map((w) => <Row key={`${w.word}${hide}`} w={w} hide={hide} lesson={where(w)} say={(rate) => void say(w.word, rate, store.settings.voice, () => {})} />)}
        </ol>
      ) : (
        <p className="empty">{tab === 'todo' ? '외울 단어가 없어요. 레슨에서 문장의 단어를 누르고 "단어장에 넣기"를 누르면 여기에 모여요.' : '아직 외운 단어가 없어요. 단어를 다 외우면 "외웠어요"를 눌러 주세요.'}</p>
      )}
    </>
  )
}

function Row({ w, hide, lesson, say }: { w: SavedWord; hide: boolean; lesson?: { title: string; href: string }; say: (rate: number) => void }) {
  const [ipa, setIpa] = useState('')
  const [open, setOpen] = useState(!hide)
  useEffect(() => {
    let live = true
    pronounce(w.word).then((x) => live && setIpa(x[0] ?? ''), (e) => console.error('[words]', e))
    return () => {
      live = false
    }
  }, [w.word])
  return (
    <li>
      <div className="word-head">
        <b lang="en">{w.word}</b>
        {ipa && <span className="ipa" lang="en">/{ipa}/</span>}
        <button onClick={() => say(1)}>듣기</button>
        <button onClick={() => say(0.5)}>천천히</button>
        <span className="word-actions">
          <button onClick={() => patchWord(w.word, { known: !w.known })}>{w.known ? '다시 외우기' : '외웠어요'}</button>
          <button onClick={() => removeWord(w.word)}>빼기</button>
        </span>
      </div>
      {open ? <p>{w.ko.length ? w.ko.join(' / ') : '사전에 뜻이 없어요.'}</p> : <button className="reveal" onClick={() => setOpen(true)}>뜻 보기</button>}
      <p className="base">
        <span lang="en">{w.en}</span>
        {open && w.sentenceKo && <><br />{w.sentenceKo}</>}
      </p>
      {lesson && <a href={lesson.href}><small className="note">{lesson.title}에서 연습하기</small></a>}
    </li>
  )
}

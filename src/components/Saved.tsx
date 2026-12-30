import { useRef, useState } from 'react'
import { deleteRecording } from '../lib/recordings'
import { addSentence, allLessons, editSentence, MINE, patchRec, recKey, removeSentence, useStore, type Sentence } from '../lib/store'
import { canTranslate, translateMine, useJob } from '../lib/translate'

export function Saved() {
  const store = useStore()
  const [tab, setTab] = useState<'saved' | 'again'>('saved')
  const [editing, setEditing] = useState<Sentence | null>(null)
  const items = allLessons(store).flatMap((l) =>
    l.sentences.flatMap((s, i) => {
      const key = recKey(l.id, s.id)
      const r = store.recs[key]
      const on = tab === 'saved' ? r?.saved || l.id === MINE : r?.mark === 'again'
      return on ? [{ key, l, s, i, at: r?.updated ?? l.updated }] : []
    }),
  )
  items.sort((a, b) => b.at - a.at)
  return (
    <>
      <h1>문장 보관함</h1>
      <AddSentence key={editing?.id ?? 'new'} editing={editing} onDone={(added) => (setEditing(null), added && setTab('saved'))} />
      <div className="chips" role="group" aria-label="종류">
        <button aria-pressed={tab === 'saved'} onClick={() => setTab('saved')}>저장한 문장</button>
        <button aria-pressed={tab === 'again'} onClick={() => setTab('again')}>다시 할 문장</button>
      </div>
      {items.length ? (
        <ol className="lines">
          {items.map(({ key, l, s, i }) => (
            <li key={key}>
              <a href={`#/studio/${l.id}/shadow/${i}`}>
                <span className="t"><span lang="en">{s.en}</span>{s.ko && <small>{s.ko}</small>}<small className="note">{l.id === MINE ? '직접 넣은 문장' : l.title}</small></span>
              </a>
              {tab === 'saved' && l.id === MINE ? (
                <>
                <button onClick={() => (setEditing(s), window.scrollTo(0, 0))}>고치기</button>
                <button
                  onClick={() => {
                    if (!confirm(`직접 넣은 문장과 기록을 삭제할까요? 되돌릴 수 없어요.\n\n${s.en}`)) return
                    if (editing?.id === s.id) setEditing(null)
                    removeSentence(s.id)
                    void deleteRecording(key)
                  }}
                >
                  삭제
                </button>
                </>
              ) : (
                <button onClick={() => patchRec(key, () => (tab === 'saved' ? { saved: false } : { mark: 'ok' }))}>{tab === 'saved' ? '빼기' : '됐음'}</button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty">{tab === 'saved' ? '아직 저장한 문장이 없어요. 위에서 직접 넣거나, 연습하다가 "저장"을 누르면 여기에 모여요.' : '다시 할 문장이 없어요. 연습하다가 "다시"를 누르면 여기에 모여요.'}</p>
      )}
    </>
  )
}

/** 문장을 직접 넣거나, 넣었던 문장을 고친다. 한국어를 비우면 번역기로 채운다 */
function AddSentence({ editing, onDone }: { editing: Sentence | null; onDone: (added: boolean) => void }) {
  const [en, setEn] = useState(editing?.en ?? '')
  const [ko, setKo] = useState(editing?.ko ?? '')
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const job = useJob(MINE)
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ')
  const status = job?.state === 'error' ? { text: '문장은 넣었지만 번역하지 못했어요. 인터넷 연결을 확인해 주세요.', error: true }
    : job?.state === 'loading' ? { text: `번역을 준비하는 중이에요… ${job.done}%` }
    : job ? { text: '번역하는 중이에요…' }
    : message

  return (
    <form
      className="adder"
      onSubmit={(e) => {
        e.preventDefault()
        if (!/[a-z]/i.test(en)) return setMessage({ text: '영어 문장을 써 주세요.', error: true })
        const r = editing ? editSentence(editing.id, clean(en), clean(ko)) : addSentence(clean(en), clean(ko))
        if (r === 'full') return setMessage({ text: '저장 공간이 모자라서 넣지 못했어요. 안 쓰는 레슨을 지워 주세요.', error: true })
        if (r === 'exists') return setMessage({ text: '이미 넣은 문장이에요.', error: true })
        if (!clean(ko)) void translateMine()
        setMessage({ text: '넣었어요. 문장을 누르면 연습할 수 있어요.' })
        setEn('')
        setKo('')
        onDone(true)
        input.current?.focus()
      }}
    >
      <label>영어 문장
        <input ref={input} autoFocus={!!editing} lang="en" value={en} onChange={(e) => (setEn(e.target.value), setMessage(null))} placeholder="예: I'll get back to you tomorrow." autoComplete="off" />
      </label>
      <label>한국어 뜻 (선택)
        <input value={ko} onChange={(e) => setKo(e.target.value)} placeholder={canTranslate() ? '비워 두면 자동으로 번역해요' : '예: 내일 다시 연락할게요.'} autoComplete="off" />
      </label>
      <span className="row">
        <button className="primary" disabled={!en.trim()}>{editing ? '저장' : '추가'}</button>
        {editing && <button type="button" onClick={() => onDone(false)}>취소</button>}
      </span>
      {status && (
        <p className={status.error ? 'error' : 'hint'} role="status">
          {status.text} {job?.state === 'error' && <button type="button" className="reveal" onClick={() => void translateMine()}>다시 번역</button>}
        </p>
      )}
    </form>
  )
}

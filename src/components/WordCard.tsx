import { useEffect, useState } from 'react'
import { split } from '../lib/cloze'
import { addWord, removeWord, useStore, type Sentence } from '../lib/store'
import { say } from '../lib/voice'
import { contraction, lookupLocal, lookupOnline, pronounce, type Meaning } from '../lib/words'

/** 문장을 누를 수 있는 단어로 보여 준다 */
export function Words({ text, onPick, tab = true }: { text: string; onPick: (word: string) => void; tab?: boolean }) {
  return split(text).map((p, i) =>
    p.word ? (
      // button으로 하면 뒤에 붙은 쉼표가 다음 줄로 떨어질 수 있어서 span을 쓴다
      <span
        key={i}
        role="button"
        className="word"
        tabIndex={tab ? 0 : -1}
        onClick={() => onPick(p.text)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey) return
          e.preventDefault()
          onPick(p.text)
        }}
      >
        {p.text}
      </span>
    ) : (
      <span key={i}>{p.text}</span>
    ),
  )
}

/** 고른 단어의 카드. 문장(sentence)이 바뀌면 저절로 닫힌다. before에서 재생이나 녹음을 멈춘다 */
export function useWordCard(sentence: string, s: Sentence, before: () => void) {
  const { settings } = useStore()
  const [picked, setPicked] = useState<{ sentence: string; word: string } | null>(null)
  const speak = (word: string, rate = 1) => {
    before()
    void say(word, rate, settings.voice, () => {})
  }
  const pick = (word: string) => {
    setPicked({ sentence, word })
    speak(word)
  }
  const word = picked?.sentence === sentence ? picked.word : ''
  const card = word && <WordCard key={word} word={word} from={sentence} s={s} speak={speak} close={() => setPicked(null)} />
  return { pick, card }
}

function WordCard({ word, from, s, speak, close }: { word: string; from: string; s: Sentence; speak: (w: string, rate?: number) => void; close: () => void }) {
  const { words } = useStore()
  const [ipa, setIpa] = useState<string[]>([])
  const mine = lookupLocal(word)
  const long = contraction(word)
  const search = !long && mine?.ko[0] !== '사람 이름'
  const [m, setM] = useState<Meaning | null | 'loading' | 'error'>(search ? 'loading' : null)
  const koOnly = !!mine
  const target = mine?.base ?? word // flying은 fly로 찾아야 뜻이 섞이지 않는다

  useEffect(() => {
    let live = true
    pronounce(word).then((x) => live && setIpa(x), (e) => console.error('[words]', e))
    if (search)
      lookupOnline(target, koOnly).then(
        (x) => live && setM(x),
        (e) => {
          console.error('[words]', e)
          if (live) setM('error')
        },
      )
    return () => {
      live = false
    }
  }, [word, target, search, koOnly])

  const found = m && typeof m === 'object' ? m : null
  const base = (mine ?? found)?.base
  // flying과 flies는 fly 하나로 넣는다. 줄임말은 그대로 넣는다
  const entry = (long ? word : base ?? word).toLowerCase().replace(/[’‘]/g, "'")
  const saved = Object.hasOwn(words, entry)
  const save = () => {
    if (saved) return removeWord(entry)
    const ko = [...(long ? [`= ${long}`] : []), ...(mine ? [mine.ko.join('; ')] : []), ...(found?.ko.slice(0, 3) ?? []), ...(found?.en?.slice(0, 2) ?? [])]
    addWord({ word: entry, ko: [...new Set(ko)], en: s.en, sentenceKo: s.ko, from })
  }
  return (
    <section className="word-card" aria-label={`${word} 뜻과 발음`} aria-live="polite">
      <div className="word-head">
        <b lang="en">{word}</b>
        {ipa.length > 0 && <span className="ipa" lang="en">/{ipa.join('/ · /')}/</span>}
        <button type="button" onClick={() => speak(word)}>발음 듣기</button>
        <button type="button" onClick={() => speak(word, 0.5)}>천천히</button>
        <button type="button" aria-pressed={saved} disabled={!saved && !mine && (m === 'loading' || m === 'error')} onClick={save}>{saved ? '단어장에 있음' : '단어장에 넣기'}</button>
        <button type="button" onClick={close}>닫기</button>
      </div>
      {long ? <p lang="en">{word} = {long}</p> : base && base !== word.toLowerCase() && <p className="base">기본형 <b lang="en">{base}</b></p>}
      {mine && <p><b>{mine.ko.join('; ')}</b></p>}
      {m === 'loading' && <p className="base">위키낱말사전에서 찾는 중이에요…</p>}
      {m === 'error' && <p className="base">위키낱말사전이 지금 응답하지 않아요. 잠시 뒤에 단어를 다시 눌러 주세요.</p>}
      {search && m === null && <p className="base">{mine ? '위키낱말사전에는 한국어 뜻이 없어요.' : '사전에 없는 단어예요. 이름일 수도 있어요.'}</p>}
      {found && (
        <>
          <ul>
            {found.ko.map((x) => <li key={x}>{x}</li>)}
            {found.en?.map((x) => <li key={x} lang="en">{x}</li>)}
          </ul>
          <small>
            {found.source === 'dictionaryapi' && (found.busy ? '한국어 사전이 지금 응답하지 않아 영어 뜻을 보여 줘요. ' : '한국어 뜻이 없어서 영어 뜻을 보여 줘요. ')}
            <a href={`https://${found.source === 'wiktionary' ? 'ko' : 'en'}.wiktionary.org/wiki/${encodeURIComponent(found.base)}`} target="_blank" rel="noreferrer">
              {found.source === 'wiktionary' ? '위키낱말사전' : 'Wiktionary'}
            </a>{' '}
            (CC BY-SA)
          </small>
        </>
      )}
    </section>
  )
}

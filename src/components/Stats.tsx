import { useState } from 'react'
import { dayKey, exportBackup, importBackup, useStore } from '../lib/store'

export function Stats() {
  const { days, recs } = useStore()
  const [msg, setMsg] = useState('')
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - (13 - i))
    return { d, n: days[dayKey(d)] ?? 0 }
  })
  const max = Math.max(1, ...last14.map((x) => x.n))
  const all = Object.values(recs)

  let streak = 0
  const d = new Date()
  if (!days[dayKey(d)]) d.setDate(d.getDate() - 1) // 오늘 아직 안 했어도 어제까지는 이어진다
  while (days[dayKey(d)]) (streak++, d.setDate(d.getDate() - 1))

  return (
    <>
      <h1>내 기록</h1>
      <dl className="stats">
        <div><dt>연속</dt><dd>{streak}일</dd></div>
        <div><dt>오늘 연습</dt><dd>{days[dayKey()] ?? 0}문장</dd></div>
        <div><dt>따라 말한 문장</dt><dd>{all.filter((r) => r.shadowed).length}</dd></div>
        <div><dt>됐음</dt><dd>{all.filter((r) => r.mark === 'ok').length}</dd></div>
      </dl>
      <h2>최근 14일</h2>
      <div className="days">
        {last14.map(({ d, n }) => (
          <div key={dayKey(d)} title={`${dayKey(d)}: ${n}문장`}>
            <span>{n || ''}</span>
            <i style={{ height: `${(n / max) * 100}px` }} />
            <small>{d.getMonth() + 1}/{d.getDate()}</small>
          </div>
        ))}
      </div>
      <h2>백업</h2>
      <p className="hint">레슨, 단어장, 기록은 이 브라우저에만 저장돼요. 가끔 파일로 저장해 두세요. 녹음은 백업에 들어가지 않아요.</p>
      <div className="row">
        <button onClick={exportBackup}>백업 파일로 저장</button>
        <label className="btn">백업 불러오기
          <input
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                setMsg(`레슨 ${await importBackup(f)}개와 단어장, 기록을 불러왔어요.`)
              } catch (err) {
                setMsg(err instanceof SyntaxError ? '백업 파일을 읽지 못했어요.' : (err as Error).message)
              }
            }}
          />
        </label>
      </div>
      {msg && <p role="status">{msg}</p>}
    </>
  )
}

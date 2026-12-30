// 문장마다 마지막 녹음 하나를 IndexedDB에 둔다. 이 브라우저 밖으로 나가지 않는다.
let dbp: Promise<IDBDatabase> | null = null
function db() {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('echo-recordings', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('rec')
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  return dbp
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const d = await db()
    return await new Promise((resolve, reject) => {
      const r = fn(d.transaction('rec', mode).objectStore('rec'))
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
  } catch {
    return undefined // 시크릿 창 등 저장 불가
  }
}
export const putRecording = (key: string, blob: Blob) => run('readwrite', (s) => s.put(blob, key))
export const getRecording = (key: string) => run<Blob>('readonly', (s) => s.get(key))
export const deleteRecordings = (lessonId: string) => run('readwrite', (s) => s.delete(IDBKeyRange.bound(`${lessonId}/`, `${lessonId}/\uffff`)))
export const deleteRecording = (key: string) => run('readwrite', (s) => s.delete(key))

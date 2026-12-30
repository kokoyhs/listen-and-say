import type { Sentence } from '../lib/store'

/** 문장 메모 */
export const Note = ({ s }: { s: Sentence }) => (s.note ? <p className="note">{s.note}</p> : null)

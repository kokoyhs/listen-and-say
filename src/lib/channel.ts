import videos from '../data/channel.json'
import { suggestLevel } from './level'
import { parseCaptions, type Json3 } from './parse'
import { addLessons, withIds, type Lesson, type Level, type Sentence } from './store'
import { translateAll, warmTranslator } from './translate'

export const CHANNEL = { name: 'Everyday English Academy', topic: '팟캐스트' }
export interface Video {
  id: string
  title: string
  channel?: string // 없으면 CHANNEL.name
}

/** 자막 가져오기는 개발 서버에서만 된다. 올린 사이트에서는 관련 단추와 기본 채널 레슨을 숨긴다 */
export const CAN_FETCH = import.meta.env.DEV

type DefaultVideo = Video & { level: Level; count: number; paste?: boolean }
/**
 * 처음부터 레슨 목록에 있는 영상. 자막은 처음 열 때 가져온다.
 * 올린 사이트에는 paste 영상만 카드로 두고, 스크립트는 쓰는 사람이 붙여넣는다(CC BY가 아니라 자막을 올릴 수 없다)
 */
export const DEFAULTS = (videos as DefaultVideo[]).filter((v) => CAN_FETCH || v.paste)
export const partCount = (sentences: number) => Math.max(1, Math.round(sentences / PART))

const PART = 40 // 한 파트의 문장 수

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.headers.get('content-type')?.includes('json')) throw new Error('이 레슨은 이 컴퓨터에서 npm run dev로 켰을 때만 가져올 수 있어요.')
  const d = (await r.json()) as T & { error?: string }
  if (d.error) throw new Error(d.error)
  return d
}

/** 파트 레슨 제목에서 " - 파트 3"을 뺀 영상 제목 */
export const videoTitle = (l: Lesson) => l.title.replace(/ - 파트 \d+$/, '')

const making: Record<string, Promise<Lesson[]>> = {} // 같은 영상을 두 번 만들지 않는다
/** 파트 레슨을 만들고 번역까지 이어서 한다. 클릭 직후에 불러야 번역 파일을 받을 수 있다 */
export function prepare(video: Video) {
  return (making[video.id] ??= (async () => {
    const ready = warmTranslator()
    try {
      const parts = await makeParts(video)
      void ready.then(() => translateAll(parts))
      return parts
    } finally {
      delete making[video.id]
    }
  })())
}

/** 자막을 가져와 파트 레슨으로 나눠 저장한다 */
async function makeParts(video: Video): Promise<Lesson[]> {
  const d = await getJson<{ embeddable: boolean; captions: Json3 | null }>(`/api/captions?v=${video.id}`)
  if (!d.embeddable) throw new Error('이 영상은 다른 사이트에서 재생할 수 없게 막혀 있어요.')
  const all = d.captions ? parseCaptions(d.captions) : []
  if (!all.length) throw new Error('이 영상에는 아직 영어 자막이 없어요. 방금 올라온 영상이면 나중에 다시 해 주세요.')
  const parts = splitParts(video, all)
  if (!addLessons(parts)) throw new Error('브라우저 저장 공간이 모자라요. 안 쓰는 레슨을 지우고 다시 해 주세요.')
  return parts
}

/** 문장이 많은 영상을 40문장쯤 되는 파트로 나눈다 */
export function splitParts(video: Video, all: Omit<Sentence, 'id'>[], level: Level = suggestLevel(all) ?? 'B1'): Lesson[] {
  const count = partCount(all.length)
  const at = (i: number) => {
    const from = Math.round((all.length * i) / count)
    let n = from
    while (n > 0 && n < all.length && n - from < 6 && !/[.?!]["'”’)]*$/.test(all[n - 1].en)) n++ // 쉼표에서 나뉜 긴 문장은 가르지 않는다
    return n
  }
  return Array.from({ length: count }, (_, i): Lesson => ({
    id: `yt-${video.id}-${i + 1}`,
    title: `${video.title} - 파트 ${i + 1}`,
    topic: CHANNEL.topic,
    level,
    youtubeId: video.id,
    channel: video.channel ?? CHANNEL.name,
    part: i + 1,
    end: all[at(i + 1)]?.start,
    sentences: withIds(all.slice(at(i), at(i + 1))),
    updated: Date.now(),
  }))
}

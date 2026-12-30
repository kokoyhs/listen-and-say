import { useEffect, useImperativeHandle, useRef, type Ref } from 'react'

interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(sec: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getPlayerState(): number
  setPlaybackRate(rate: number): void
  destroy(): void
}
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: object) => YTPlayer }
    onYouTubeIframeAPIReady?: () => void
  }
}

export interface PlayerHandle {
  /** 구간을 끝까지 들으면 true, 중간에 멈추면 false */
  play(start: number, end: number, rate: number): Promise<boolean>
  stop(): void
}

let api: Promise<void> | null = null
function loadApi() {
  if (window.YT?.Player) return Promise.resolve()
  api ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve()
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.onerror = () => (s.remove(), (api = null), reject(new Error('load')))
    document.head.appendChild(s)
  })
  return api
}

export function YouTubePlayer({ videoId, onFail, ref }: { videoId: string; onFail: () => void; ref: Ref<PlayerHandle> }) {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const cancel = useRef<() => void>(() => {})
  const fail = useRef(onFail)
  useEffect(() => {
    fail.current = onFail
  })

  useEffect(() => {
    let dead = false
    let made: YTPlayer | null = null
    const box = host.current!
    const el = document.createElement('div')
    box.appendChild(el)
    loadApi().then(
      () => {
        if (dead) return
        made = new window.YT!.Player(el, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: { rel: 0, playsinline: 1 },
          events: {
            onReady: () => {
              if (!dead) player.current = made
            },
            onError: () => !dead && fail.current(),
          },
        })
      },
      () => !dead && fail.current(),
    )
    return () => {
      dead = true
      cancel.current()
      made?.destroy()
      player.current = null
      box.innerHTML = ''
    }
  }, [videoId])

  useImperativeHandle(ref, () => ({
    play(start, end, rate) {
      cancel.current()
      return new Promise((resolve) => {
        let started = false
        let armed = false // seek 직후의 옛 위치를 구간 끝으로 착각하지 않게 한다
        const finish = (ok: boolean) => {
          clearInterval(id)
          cancel.current = () => {}
          player.current?.pauseVideo()
          resolve(ok)
        }
        const id = setInterval(() => {
          const p = player.current
          if (!p) return // 준비될 때까지 기다린다
          if (!started) {
            started = true
            p.setPlaybackRate(rate)
            p.seekTo(Math.max(0, start - 0.1), true)
            p.playVideo()
            return
          }
          const t = p.getCurrentTime()
          const state = p.getPlayerState()
          if (!armed) armed = state === 1 && t >= start - 0.6 && t < end - 0.05
          else if (t >= end - 0.05 || state === 0) finish(true)
        }, 40)
        cancel.current = () => finish(false)
      })
    },
    stop: () => cancel.current(),
  }))

  return <div className="player" ref={host} />
}

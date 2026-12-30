import { useEffect, useState } from 'react'

// macOS에 들어 있는 장난 음성은 목록에서 뺀다
const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph)\b/

export function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  useEffect(() => {
    const load = () => setVoices(speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang) && !NOVELTY.test(v.name)))
    load()
    speechSynthesis.addEventListener('voiceschanged', load)
    return () => speechSynthesis.removeEventListener('voiceschanged', load)
  }, [])
  return voices
}

let current: SpeechSynthesisUtterance | null = null // 참조를 놓치면 Chrome에서 onend가 안 올 때가 있다

/** 끝까지 읽으면 true, 중간에 멈추면 false. 소리를 못 내는 브라우저면 onSilent를 부르고 읽을 시간만큼 기다린다 */
export function say(text: string, rate: number, voiceName: string, onSilent: () => void): Promise<boolean> {
  stopSaying()
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    const voices = speechSynthesis.getVoices()
    const v = voices.find((x) => x.name === voiceName) ?? voices.find((x) => x.lang === 'en-US' && x.default) ?? voices.find((x) => x.lang === 'en-US')
    if (v) u.voice = v
    u.lang = v?.lang ?? 'en-US'
    u.rate = rate
    let started = false
    const silent = () => {
      if (current !== u) return resolve(false)
      onSilent()
      setTimeout(() => resolve(current === u), ((text.split(/\s+/).length * 0.4) / rate) * 1000)
    }
    u.onstart = () => (started = true)
    u.onend = () => (started ? resolve(current === u) : silent())
    u.onerror = () => (started ? resolve(false) : silent())
    current = u
    // cancel 직후 바로 speak하면 소리가 안 나는 경우가 있어 잠깐 띄운다
    setTimeout(() => (current === u ? speechSynthesis.speak(u) : resolve(false)), 60)
  })
}

export function stopSaying() {
  current = null
  speechSynthesis.cancel()
}

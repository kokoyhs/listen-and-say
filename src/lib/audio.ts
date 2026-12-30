export const RATE = 16000
const FRAME = 320 // 20ms
const LONG_PAUSE = 0.5

/** 소리 크기로 말한 구간을 찾는다. 말소리가 없으면 null */
export function findSpeech(audio: Float32Array) {
  const level: number[] = []
  for (let i = 0; i + FRAME <= audio.length; i += FRAME) {
    let sum = 0
    for (let j = i; j < i + FRAME; j++) sum += audio[j] * audio[j]
    level.push(Math.sqrt(sum / FRAME))
  }
  const sorted = [...level].sort((a, b) => a - b)
  const at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))] ?? 0
  const loud = at(0.95)
  if (loud < 0.004) return null
  const floor = Math.max(loud * 0.08, Math.min(at(0.1) * 2.5, loud * 0.35))
  // 60ms보다 짧은 소리는 잡음으로 본다
  const runs: { from: number; to: number }[] = []
  for (let i = 0; i < level.length; ) {
    let j = i
    while (j < level.length && level[j] > floor) j++
    if (j - i >= 3) runs.push({ from: i * 0.02, to: j * 0.02 })
    i = j + 1
  }
  if (!runs.length) return null
  const gaps = runs.slice(1).map((r, i) => ({ from: runs[i].to, to: r.from })).filter((g) => g.to - g.from >= LONG_PAUSE)
  return { from: runs[0].from, to: runs.at(-1)!.to, gaps }
}

/** 녹음을 16kHz 소리로 푼다. 소리가 거의 안 담긴 녹음은 디코딩되지 않으니 빈 소리로 본다 */
export async function decode(blob: Blob) {
  const d = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer()).catch(() => null)
  return d?.getChannelData(0) ?? new Float32Array(0)
}

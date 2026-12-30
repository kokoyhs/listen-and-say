// 마이크 하나를 열어 두고 차례마다 짧게 녹음한다
export class Mic {
  private stream: MediaStream | null = null
  private rec: MediaRecorder | null = null
  private chunks: Blob[] = []
  private closed = false
  private ctx: AudioContext | null = null
  private meter: AnalyserNode | null = null
  private watching: ReturnType<typeof setInterval> | undefined

  async open() {
    this.closed = false
    if (this.stream?.active) return
    const s = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (this.closed) return s.getTracks().forEach((t) => t.stop())
    this.stream = s
    this.ctx = new AudioContext()
    this.meter = this.ctx.createAnalyser()
    this.ctx.createMediaStreamSource(s).connect(this.meter)
  }
  start() {
    if (!this.stream?.active) return false
    const chunks: Blob[] = (this.chunks = [])
    this.rec = new MediaRecorder(this.stream)
    this.rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    this.rec.start()
    return true
  }
  /**
   * 녹음하는 동안 소리 크기를 본다. 말을 시작하면 onSpeech, 그 뒤 quietSec초 조용하면 onQuiet.
   * 방 소음(가장 조용한 순간)과 내 목소리 크기에 맞춰 기준을 정한다.
   */
  watch(quietSec: number, on: { speech?: () => void; quiet: () => void }) {
    clearInterval(this.watching)
    const meter = this.meter
    if (!meter) return
    void this.ctx?.resume()
    const buf = new Float32Array(meter.fftSize)
    let floor = Infinity
    let peak = 0
    let loud = 0 // 소리가 난 횟수
    let talking = false
    let last = 0 // 마지막으로 소리가 난 때
    this.watching = setInterval(() => {
      meter.getFloatTimeDomainData(buf)
      const level = Math.sqrt(buf.reduce((sum, x) => sum + x * x, 0) / buf.length)
      const now = performance.now()
      floor = Math.min(floor * 1.002, Math.max(level, 0.0005))
      peak = Math.max(peak, level)
      if (level > Math.max(0.008, floor * 3, peak * 0.1)) {
        last = now
        if (!talking && ++loud >= 4) {
          talking = true
          on.speech?.()
        }
      } else if (!talking) loud = Math.max(0, loud - 0.5) // 클릭 같은 짧은 소리는 잊는다
      else if (now - last >= quietSec * 1000) {
        clearInterval(this.watching)
        on.quiet()
      }
    }, 40)
  }
  stop(): Promise<Blob | null> {
    clearInterval(this.watching)
    const r = this.rec
    const chunks = this.chunks
    this.rec = null
    if (!r || r.state === 'inactive') return Promise.resolve(null)
    return new Promise((resolve) => {
      r.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: r.mimeType }) : null)
      r.stop()
    })
  }
  close() {
    this.closed = true
    void this.stop()
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    void this.ctx?.close()
    this.ctx = this.meter = null
  }
}

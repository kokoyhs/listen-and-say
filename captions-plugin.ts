import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import type { Plugin } from 'vite'

interface Track {
  ext: string
  url: string
}
type Tracks = Record<string, Track[]>

// 사람이 만든 영어 자막을 먼저, 없으면 자동 자막
function pick(manual: Tracks = {}, auto: Tracks = {}) {
  const key = Object.keys(manual).find((k) => /^en(-|$)/.test(k))
  const tracks = key ? manual[key] : (auto['en-orig'] ?? auto.en)
  return { url: tracks?.find((t) => t.ext === 'json3')?.url, auto: !key }
}

const info = (id: string) =>
  new Promise<string>((resolve, reject) => {
    const args = ['--from', 'yt-dlp[default]', 'yt-dlp', '--js-runtimes', 'node', '--socket-timeout', '15', '--no-warnings', '--skip-download', '-J', '--', id]
    execFile('uvx', args, { maxBuffer: 64e6, timeout: 60_000 }, (err, out, stderr) => {
      if (!err) return resolve(out)
      console.error('[captions]', stderr || err.message)
      reject(new Error('code' in err && err.code === 'ENOENT' ? 'uv가 설치되어 있지 않아서 자막을 가져올 수 없어요.' : '이 영상을 읽지 못했어요. 비공개이거나 막힌 영상일 수 있어요.'))
    })
  })

// 한 번 받은 자막은 이 컴퓨터에 둔다. 자주 요청하면 YouTube가 한동안 막는다
async function load(root: string, id: string): Promise<unknown> {
  const dir = `${root}/node_modules/.cache/echo-captions`
  const text = await readFile(`${dir}/${id}.json`, 'utf8').catch(() => '')
  if (text) return JSON.parse(text)
  const d = JSON.parse(await info(id))
  const { url, auto } = pick(d.subtitles, d.automatic_captions)
  const base = { title: d.title ?? '', channel: d.channel ?? '', embeddable: d.playable_in_embed !== false }
  if (!url) return { ...base, captions: null }
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!r.ok) {
    console.error('[captions]', r.status)
    throw new Error(r.status === 429 ? '자막을 자주 요청해서 YouTube가 잠시 막았어요. 한 시간쯤 뒤에 다시 해 주세요.' : 'YouTube가 자막을 주지 않았어요. 잠시 뒤에 다시 해 주세요.')
  }
  const body = { ...base, auto, captions: await r.json() }
  await mkdir(dir, { recursive: true })
    .then(() => writeFile(`${dir}/${id}.json`, JSON.stringify(body)))
    .catch((e) => console.error('[captions]', e))
  return body
}

/** 개발 서버에서만 도는 /api/captions?v=영상ID. YouTube는 브라우저에서 자막을 바로 읽게 해 주지 않는다 */
export function captions(): Plugin {
  return {
    name: 'captions',
    configureServer(server) {
      server.middlewares.use('/api/captions', async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(body))
        }
        const site = req.headers['sec-fetch-site']
        if (site && site !== 'same-origin') return send(403, { error: '이 사이트에서만 쓸 수 있어요.' })
        const id = new URL(req.url ?? '', 'http://x').searchParams.get('v') ?? ''
        if (!/^[\w-]{11}$/.test(id)) return send(400, { error: 'YouTube 링크를 인식하지 못했어요.' })
        try {
          send(200, await load(server.config.root, id))
        } catch (e) {
          send(502, { error: e instanceof Error ? e.message : '자막을 가져오지 못했어요.' })
        }
      })
    },
  }
}

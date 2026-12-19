import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth-context'
import AnalysisPanel from '../components/AnalysisPanel'
import SentenceBar from '../components/SentenceBar'
import { clock } from '../media/listening'
import { logInput } from '../media/log'
import { cueStats, findWatchItem, pickedFiles, removeWatchItem, savePosition } from '../media/watch'
import type { WatchItem } from '../media/watch'
import { useSelectionAnalysis } from '../selection'
import { useDocumentTitle } from '../title'

type Caption = 'ja' | 'paused' | 'off'
const CAPTION_LABEL: Record<Caption, string> = { ja: '日文字幕', paused: '暂停时才显示', off: '不显示' }

/** 播放器的共同样子：拿时间、跳、放、停 */
interface Control {
  seek: (t: number) => void
  play: () => void
  pause: () => void
}

/**
 * 看一部自己带进来的视频（或听一段音频），旁边是能点的日文字幕：
 * 点哪句跳到哪句，选中字幕可以拆解、翻译、提问；本句可以重放。
 * 看到九成算看过，记进日本語の地図。
 */
export default function WatchPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const item = id ? findWatchItem(user?.id, id) : undefined
  useDocumentTitle(item ? item.title : null)
  if (!item) {
    return (
      <div className="py-20 text-center">
        <p className="font-mincho text-xl">这台设备上没有这一部</p>
        <p className="mt-2 text-xs text-hai">带进来的视频和字幕只存在带进来的那台设备上</p>
        <Link to="/tadoku?m=watch" className="mt-6 inline-block text-sm text-ai hover:underline">
          回到観る
        </Link>
      </div>
    )
  }
  return <Viewer key={item.id} item={item} />
}

function Viewer({ item }: { item: WatchItem }) {
  const { user } = useAuth()
  const userId = user?.id
  const navigate = useNavigate()
  const [time, setTime] = useState(item.position)
  const [paused, setPaused] = useState(true)
  const [caption, setCaption] = useState<Caption>('ja')
  const [file, setFile] = useState<File | null>(() => pickedFiles.get(item.id) ?? null)
  const control = useRef<Control | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const selection = useSelectionAnalysis()
  const { showPanel } = selection
  const stats = cueStats(item.cues)

  const index = item.cues.findIndex((cue) => time >= cue.start && time < cue.end)
  const last = index >= 0 ? index : item.cues.findLastIndex((cue) => cue.start <= time)
  const cue = index >= 0 ? item.cues[index] : null

  const onTime = useCallback(
    (t: number) => {
      setTime(t)
      if (userId === undefined) return
      savePosition(userId, item.id, t)
      if (stats.seconds && t / stats.seconds > 0.9) {
        logInput(userId, { key: `watch:${item.id}`, medium: 'watch', genre: '動画', amount: Math.round(stats.seconds) })
      }
    },
    [userId, item.id, stats.seconds],
  )

  // 当前那句滚到字幕栏中间
  useEffect(() => {
    if (last < 0 || paused) return
    list.current?.children[last]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [last, paused])

  const showCaption = cue && (caption === 'ja' || (caption === 'paused' && paused))

  return (
    <div className={showPanel ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start xl:gap-12' : ''}>
      <div className={showPanel ? 'pb-[72vh] xl:pb-0' : ''}>
        <Link to="/tadoku?m=watch" className="text-xs text-hai transition hover:text-sumi">
          ← 観る
        </Link>

        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div>
            <div className="relative aspect-video overflow-hidden rounded-[10px] bg-black">
              {item.source.type === 'youtube' ? (
                <YouTube videoId={item.source.videoId} start={item.position} control={control} onTime={onTime} onPaused={setPaused} />
              ) : file ? (
                <LocalMedia file={file} start={item.position} control={control} onTime={onTime} onPaused={setPaused} />
              ) : (
                <label className="absolute inset-0 grid cursor-pointer place-items-center text-center text-sm text-white/80 hover:text-white">
                  <span>
                    <span className="block font-mincho text-3xl">▶</span>
                    <span className="mt-3 block">选一下这台设备上的「{item.source.fileName}」</span>
                    <span className="mt-1 block text-xs text-white/50">浏览器不让网页记住本机文件，每次打开要重新选一下</span>
                  </span>
                  <input
                    type="file"
                    accept="video/*,audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const picked = e.target.files?.[0]
                      if (picked) {
                        pickedFiles.set(item.id, picked)
                        setFile(picked)
                      }
                    }}
                  />
                </label>
              )}
              {showCaption && (
                <p lang="ja" className="pointer-events-none absolute inset-x-0 bottom-[8%] px-6 text-center">
                  <span className="rounded-[4px] bg-black/70 px-3 py-1 font-mincho text-lg leading-[1.9] text-white [box-decoration-break:clone] sm:text-xl">
                    {cue.text}
                  </span>
                </p>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-hai">
              <span className="flex items-center gap-1">
                字幕
                {(Object.keys(CAPTION_LABEL) as Caption[]).map((c) => (
                  <button
                    key={c}
                    onClick={() => setCaption(c)}
                    aria-pressed={caption === c}
                    className={`rounded-full border px-2.5 py-0.5 transition ${caption === c ? 'border-sumi bg-sumi text-washi' : 'border-usu hover:border-hai'}`}
                  >
                    {CAPTION_LABEL[c]}
                  </button>
                ))}
              </span>
              <button
                disabled={last < 0}
                onClick={() => {
                  if (last < 0) return
                  control.current?.seek(item.cues[last].start)
                  control.current?.play()
                }}
                className="transition hover:text-sumi disabled:opacity-30"
              >
                ↺ 本句重放
              </button>
              <span className="ml-auto tabular-nums">
                {clock(time)} / {clock(stats.seconds)}
              </span>
            </div>

            <div className="mt-5 flex flex-wrap items-baseline justify-between gap-2">
              <h1 lang="ja" className="font-mincho text-xl tracking-[0.04em]">
                {item.title}
              </h1>
              <button
                onClick={() => {
                  if (userId === undefined || !window.confirm(`从观る里拿掉「${item.title}」？字幕会一起删掉。`)) return
                  removeWatchItem(userId, item.id)
                  navigate('/tadoku?m=watch')
                }}
                className="text-xs text-hai transition hover:text-shu"
              >
                拿掉
              </button>
            </div>
            <p className="mt-1 text-xs text-hai">
              {item.source.type === 'youtube' ? 'YouTube' : '本机文件'} · 字幕 {stats.chars.toLocaleString()} 字 · {item.cues.length} 句 ·
              选中字幕可以拆解、翻译、提问
            </p>
          </div>

          <ol
            ref={list}
            lang="ja"
            data-quotable
            className="max-h-[70vh] overflow-y-auto rounded-[10px] border border-usu bg-kami p-1.5 lg:max-h-[calc(100vh-10rem)]"
          >
            {item.cues.map((c, i) => (
              <li
                key={i}
                className={`grid grid-cols-[2.75rem_minmax(0,1fr)] gap-2 rounded-[7px] px-2.5 py-2 transition ${i === last ? 'bg-ai/[0.08]' : 'hover:bg-usu/40'}`}
              >
                <button
                  data-skip
                  onClick={() => {
                    control.current?.seek(c.start)
                    control.current?.play()
                  }}
                  className={`pt-1 text-left text-[11px] tabular-nums ${i === last ? 'text-ai' : 'text-hai'}`}
                >
                  {clock(c.start)}
                </button>
                <p className="font-mincho text-[0.95rem] leading-[1.9]">{c.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {showPanel && <AnalysisPanel selection={selection} />}
      <SentenceBar selection={selection} />
    </div>
  )
}

interface PlayerProps {
  start: number
  control: React.MutableRefObject<Control | null>
  onTime: (t: number) => void
  onPaused: (paused: boolean) => void
}

function LocalMedia({ file, start, control, onTime, onPaused }: PlayerProps & { file: File }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [url] = useState(() => URL.createObjectURL(file))
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  useEffect(() => {
    control.current = {
      seek: (t) => ref.current && (ref.current.currentTime = t),
      play: () => void ref.current?.play(),
      pause: () => ref.current?.pause(),
    }
  }, [control])
  return (
    <video
      ref={ref}
      src={url}
      controls
      playsInline
      onLoadedMetadata={(e) => {
        if (start > 0) e.currentTarget.currentTime = start
      }}
      onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)}
      onPlay={() => onPaused(false)}
      onPause={() => onPaused(true)}
      className="h-full w-full"
    />
  )
}

const YT_ORIGIN = 'https://www.youtube-nocookie.com'

/**
 * YouTube 的嵌入播放器。不加载它的 JS 库（站点的 CSP 只放行自己的脚本），
 * 直接用嵌入页支持的 postMessage：发 listening 之后它会不停报 currentTime，
 * seekTo、playVideo 这些命令也是发消息过去。
 */
function YouTube({ videoId, start, control, onTime, onPaused }: PlayerProps & { videoId: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const send = useCallback((message: object) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify(message), YT_ORIGIN)
  }, [])

  useEffect(() => {
    control.current = {
      seek: (t) => send({ event: 'command', func: 'seekTo', args: [t, true] }),
      play: () => send({ event: 'command', func: 'playVideo', args: [] }),
      pause: () => send({ event: 'command', func: 'pauseVideo', args: [] }),
    }
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.current?.contentWindow) return
      let data: { event?: string; info?: { currentTime?: number; playerState?: number } }
      try {
        data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
      } catch {
        return
      }
      if (data.event !== 'infoDelivery' || !data.info) return
      if (typeof data.info.currentTime === 'number') onTime(data.info.currentTime)
      // 1 是在放，2 是停了
      if (data.info.playerState === 1) onPaused(false)
      if (data.info.playerState === 2) onPaused(true)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [control, send, onTime, onPaused])

  const src = `${YT_ORIGIN}/embed/${videoId}?enablejsapi=1&playsinline=1&rel=0&start=${Math.floor(start)}&origin=${encodeURIComponent(window.location.origin)}`
  return (
    <iframe
      ref={frame}
      src={src}
      title="YouTube"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      onLoad={() => send({ event: 'listening', id: 1, channel: 'widget' })}
      className="h-full w-full"
    />
  )
}

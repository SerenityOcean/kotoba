import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth-context'
import { addWatchItem, cueStats, parseSubtitles, pickedFiles, youtubeId } from '../media/watch'
import type { Cue } from '../media/watch'

/**
 * 带进来：站里挑好的只是一部分，自己感兴趣的也能放进来读、听、看。
 * 带进来的都只有自己看得到；能留在这台设备上的就不上传。
 *
 * 眼下能带的：书（阅读页的「我的书」）、文章（存进阅读）、视频和音频（配字幕进観る）。
 * 订阅网站、播客、拍照识别要后端帮忙取内容、识别声音和文字，还没做，先写在这里。
 */
export default function BringPage() {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash === '#watch') document.getElementById('watch')?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <div>
      <Link to="/tadoku" className="text-xs text-hai transition hover:text-sumi">
        ← 多読
      </Link>
      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-mincho text-2xl tracking-[0.08em]">带进来</h1>
        <p className="text-xs text-hai">站里的是挑好的一部分；你自己感兴趣的，也能放进来读、听、看。带进来的只有你看得到。</p>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Source glyph="書" title="电子书" tag="在阅读页">
          EPUB、PDF、TXT、青空文库 ZIP。在浏览器里解析，只存在这台设备上。
          <Go to="/reading">去阅读页的「我的书」→</Go>
        </Source>
        <Source glyph="頁" title="网页文章" tag="存成一篇文章">
          在网页上选中正文复制，贴进来存成一篇文章，保存时自动加上振假名，读的时候一样能拆解、翻译、提问。
          <Go to="/reading?add=1">贴一篇进来 →</Go>
        </Source>
        <Source glyph="映" title="视频 · 音频" tag="配字幕进観る">
          本机的视频、音频文件（动画、日剧、播客的 mp3），或者 YouTube 链接，配一份日文字幕。
          <Go to="#watch">在下面添加 ↓</Go>
        </Source>
        <Source glyph="報" title="订阅网站" tag="还没做" later>
          订一个日文网站或博客，有新文章时出现在多読里。要后端定时去取，下一步做。
        </Source>
        <Source glyph="聴" title="播客" tag="还没做" later>
          贴播客地址，没有文字稿的用语音识别生成字幕。要后端识别声音，下一步做；有字幕文件的现在就能在観る里放。
        </Source>
        <Source glyph="写" title="拍照识字" tag="还没做" later>
          拍下菜单、告示、包装上的字，识别出来存进生の日本語。要识别图片里的日文，下一步做。
        </Source>
      </div>

      <AddWatch />
    </div>
  )
}

function Source({ glyph, title, tag, later = false, children }: { glyph: string; title: string; tag: string; later?: boolean; children: ReactNode }) {
  return (
    <div className={`flex flex-col gap-2 rounded-[10px] border border-usu px-5 py-5 ${later ? 'bg-washi/60' : 'bg-kami'}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={`grid h-10 w-10 place-items-center rounded-[8px] border border-usu font-mincho text-xl ${later ? 'text-hai' : 'text-ai'}`}>
          {glyph}
        </span>
        <h2 className={`font-mincho text-base tracking-[0.06em] ${later ? 'text-hai' : ''}`}>{title}</h2>
        <span className={`ml-auto text-[11px] ${later ? 'text-hai/70' : 'text-hai'}`}>{tag}</span>
      </div>
      <div className={`flex flex-1 flex-col gap-3 text-xs leading-relaxed ${later ? 'text-hai' : 'text-sumi/75'}`}>{children}</div>
    </div>
  )
}

function Go({ to, children }: { to: string; children: ReactNode }) {
  return to.startsWith('#') ? (
    <a href={to} className="mt-auto text-ai hover:underline">
      {children}
    </a>
  ) : (
    <Link to={to} className="mt-auto text-ai hover:underline">
      {children}
    </Link>
  )
}

/** 添加一部：视频（文件或链接）+ 字幕文件 */
function AddWatch() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [kind, setKind] = useState<'file' | 'youtube'>('file')
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [cues, setCues] = useState<Cue[] | null>(null)
  const [subName, setSubName] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function readSubs(picked: File) {
    setError(null)
    const parsed = parseSubtitles(await picked.text())
    setSubName(picked.name)
    if (parsed.length === 0) {
      setCues(null)
      setError('这个字幕文件里没读出字幕：要 .srt 或 .vtt 格式')
      return
    }
    setCues(parsed)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    if (!cues) return setError('还没有字幕：选一个 .srt 或 .vtt 文件')
    const videoId = kind === 'youtube' ? youtubeId(url) : null
    if (kind === 'youtube' && !videoId) return setError('认不出这个 YouTube 链接')
    if (kind === 'file' && !file) return setError('还没选视频或音频文件')
    try {
      const item = addWatchItem(user.id, {
        title: title.trim() || (file?.name.replace(/\.[^.]+$/, '') ?? 'YouTube 视频'),
        source: kind === 'youtube' ? { type: 'youtube', videoId: videoId! } : { type: 'file', fileName: file!.name },
        cues,
      })
      if (file && kind === 'file') pickedFiles.set(item.id, file)
      navigate(`/tadoku/watch/${item.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '存不下')
    }
  }

  const stats = cues ? cueStats(cues) : null

  return (
    <section id="watch" className="mt-12 scroll-mt-6 rounded-[10px] border border-usu bg-kami px-5 py-6 sm:px-7">
      <h2 className="font-mincho text-lg tracking-[0.08em]">添加到観る</h2>
      <p className="mt-1 text-xs text-hai">视频文件不上传、也不存：每次打开时重新选一下。字幕存在这台设备上。</p>

      <form onSubmit={submit} className="mt-5 grid gap-5 text-sm">
        <div className="flex gap-2 text-xs">
          {(['file', 'youtube'] as const).map((k) => (
            <button
              type="button"
              key={k}
              onClick={() => setKind(k)}
              aria-pressed={kind === k}
              className={`rounded-full border px-3 py-1 transition ${kind === k ? 'border-sumi bg-sumi text-washi' : 'border-usu text-hai hover:border-hai'}`}
            >
              {k === 'file' ? '本机文件' : 'YouTube 链接'}
            </button>
          ))}
        </div>

        {kind === 'file' ? (
          <Field label="视频或音频">
            <input
              type="file"
              accept="video/*,audio/*"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null
                setFile(picked)
                if (picked && !title) setTitle(picked.name.replace(/\.[^.]+$/, ''))
              }}
              className="text-xs text-hai file:mr-3 file:rounded-full file:border file:border-usu file:bg-washi file:px-3 file:py-1 file:text-sumi"
            />
          </Field>
        ) : (
          <Field label="链接">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              className="w-full border-b border-usu bg-transparent py-1.5 focus:border-ai focus:outline-none"
            />
          </Field>
        )}

        <Field label="日文字幕" hint={stats ? `${subName} · ${cues!.length} 句 · ${stats.chars.toLocaleString()} 字` : '.srt 或 .vtt'}>
          <input
            type="file"
            accept=".srt,.vtt,text/vtt,application/x-subrip"
            onChange={(e) => {
              const picked = e.target.files?.[0]
              if (picked) void readSubs(picked)
            }}
            className="text-xs text-hai file:mr-3 file:rounded-full file:border file:border-usu file:bg-washi file:px-3 file:py-1 file:text-sumi"
          />
        </Field>

        <Field label="名字">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="不填就用文件名"
            className="w-full border-b border-usu bg-transparent py-1.5 focus:border-ai focus:outline-none"
          />
        </Field>

        {error && <p className="text-xs text-shu">{error}</p>}
        <div>
          <button type="submit" className="rounded-sm bg-ai px-5 py-2 text-sm text-washi transition hover:opacity-90">
            放进観る
          </button>
        </div>
      </form>
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 sm:grid-cols-[6rem_minmax(0,1fr)] sm:items-baseline">
      <span className="text-xs tracking-wider text-hai">{label}</span>
      <span>
        {children}
        {hint && <span className="mt-1 block text-[11px] text-hai">{hint}</span>}
      </span>
    </label>
  )
}

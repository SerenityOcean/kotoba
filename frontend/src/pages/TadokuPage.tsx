import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { fetchTadoku, setTadokuSaved } from '../api'
import type { TadokuCard } from '../api'
import Furigana from '../components/Furigana'
import { MEDIUM_LABEL } from '../media/log'
import type { Medium } from '../media/log'
import { useMasonry } from '../self/masonry'
import InputBand from '../tadoku/InputBand'
import { ListenShelf, RealShelf, WatchShelf } from '../tadoku/MediaShelves'
import { cachedShelf, keepShelf, levelName, minutes, patchShelf } from '../tadoku/shelf'

/** 难度一栏：全部，然后从易到难 */
const LEVELS: (number | null)[] = [null, 5, 4, 3, 2, 1]

/**
 * 多読：大致看得懂的日语，一样接一样地碰下去。可理解性输入靠的是量，也靠广度 ——
 * 所以不只文章：四种媒介各一栏，地址栏里 `?m=listen` 这样记着在哪一栏。
 *
 * - 読む：挑好的文章，三列瀑布往下翻（ReadShelf）
 * - 聴く：站里写的对话和广播，合成语音一句句读
 * - 観る：自己带进来的视频、音频，配日文字幕
 * - 生の日本語：告示、菜单、聊天记录这些课本外的日语
 *
 * 顶上的「日本語の地図」把碰过的体裁铺成格子，提醒去补没碰过的那几种。
 */
const MEDIA: Medium[] = ['read', 'listen', 'watch', 'real']

/** 每种媒介在筛选条那一行的一句说明 */
const MEDIUM_HINT: Record<Medium, string> = {
  read: '挑好的日语文章',
  listen: '对话和广播：先盲听，再看字，最后跟读',
  watch: '自己带进来的视频、音频，配日文字幕',
  real: '告示、菜单、聊天、说明书……街上的日语',
}

export default function TadokuPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('m')
  const medium: Medium = MEDIA.includes(raw as Medium) ? (raw as Medium) : 'read'

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-mincho text-2xl tracking-[0.08em]">今日の読みもの</h1>
        <p className="text-xs text-hai">读、听、看、街上的字，什么都碰一点。看不懂的地方，选中它：拆解、翻译、提问。</p>
      </div>

      <InputBand />

      <nav aria-label="媒介" className="mt-7 flex flex-wrap items-end gap-x-7 gap-y-2 border-b border-usu">
        {MEDIA.map((m) => (
          <button
            key={m}
            onClick={() => setParams(m === 'read' ? {} : { m }, { replace: true })}
            aria-current={medium === m ? 'page' : undefined}
            className={`-mb-px border-b-2 pb-2.5 font-mincho text-[0.95rem] tracking-[0.12em] transition ${
              medium === m ? 'border-shu text-sumi' : 'border-transparent text-hai hover:text-sumi'
            }`}
          >
            {MEDIUM_LABEL[m]}
          </button>
        ))}
        <span className="mb-2.5 hidden text-[11px] text-hai md:inline">{MEDIUM_HINT[medium]}</span>
        <Link to="/tadoku/bring" className="mb-2 ml-auto rounded-full border border-usu px-3 py-1 text-xs text-hai transition hover:border-hai hover:text-sumi">
          ＋ 带进来
        </Link>
      </nav>

      {/* 至少留一屏高：换到只有几篇的筛选时页面不会骤然变矮，筛选条停在原处，不跳回顶上 */}
      <div className="min-h-svh">
        {medium === 'read' && <ReadShelf />}
        {medium === 'listen' && <ListenShelf />}
        {medium === 'watch' && <WatchShelf />}
        {medium === 'real' && <RealShelf />}
      </div>
    </div>
  )
}

/**
 * 読む：挑好的文章。卡片三种样子（后端的 style）：带色块封面的、纯文字的、只有一段引文的。
 * 读完的变淡、标「読了」；右上角的书签存进「稍后读」。滚到底自动接下一页。
 */
function ReadShelf() {
  const navigate = useNavigate()
  const [level, setLevel] = useState<number | null>(null)
  const [kind, setKind] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const key = `${level}|${kind}|${saved}`
  const cached = cachedShelf(key)

  const [items, setItems] = useState<TadokuCard[]>(cached?.items ?? [])
  const [page, setPage] = useState(cached?.page ?? -1)
  const [hasMore, setHasMore] = useState(cached?.hasMore ?? true)
  const [kinds, setKinds] = useState<string[]>(cached?.kinds ?? [])
  const [savedCount, setSavedCount] = useState(cached?.savedCount ?? 0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loaded = useRef(key)
  const end = useRef<HTMLDivElement>(null)
  const grid = useMasonry<HTMLDivElement>([items])

  // 读完回来（浏览器后退，或文章页上的「← 多読」带着 restore）：停在原来的位置。
  // 从导航、别的页面点进来是新来一趟，从顶上看起 —— 不然一打开就跳到上回翻到的地方
  const navigationType = useNavigationType()
  const state = useLocation().state as { restore?: boolean } | null
  const back = navigationType === 'POP' || state?.restore === true
  const restore = useRef(back ? (cached?.scrollY ?? null) : null)
  useEffect(() => {
    if (restore.current !== null) window.scrollTo(0, restore.current)
    restore.current = null
  }, [])

  const load = useCallback(
    async (next: number) => {
      setLoading(true)
      setError(null)
      try {
        const result = await fetchTadoku({ level, kind, saved, page: next })
        if (loaded.current !== key) return
        setItems((before) => (next === 0 ? result.items : [...before, ...result.items]))
        setPage(next)
        setHasMore(result.hasMore)
        setKinds(result.kinds)
        setSavedCount(result.savedCount)
      } catch (e) {
        setError(e instanceof Error ? e.message : '加载失败')
      } finally {
        setLoading(false)
      }
    },
    [level, kind, saved, key],
  )

  // 换了筛选：有缓存用缓存，没有从第一页取
  useEffect(() => {
    if (loaded.current === key && page >= 0) return
    loaded.current = key
    const hit = cachedShelf(key)
    if (hit) {
      setItems(hit.items)
      setPage(hit.page)
      setHasMore(hit.hasMore)
      return
    }
    setItems([])
    setPage(-1)
    setHasMore(true)
    void load(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // 滚到底下那条线附近就接下一页
  useEffect(() => {
    const sentinel = end.current
    if (!sentinel || !hasMore || loading || page < 0) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void load(page + 1)
      },
      { rootMargin: '600px 0px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasMore, loading, page, load])

  // 记下眼下的样子，点开一篇读完回来接着用
  useEffect(() => {
    if (page < 0) return
    keepShelf({ key, items, page, hasMore, kinds, savedCount, scrollY: window.scrollY })
  }, [key, items, page, hasMore, kinds, savedCount])

  function open(card: TadokuCard) {
    keepShelf({ key, items, page, hasMore, kinds, savedCount, scrollY: window.scrollY })
    navigate(`/tadoku/${card.id}`)
  }

  function toggleSaved(card: TadokuCard) {
    const next = !card.saved
    const apply = (value: boolean) => {
      setItems((before) => before.map((item) => (item.id === card.id ? { ...item, saved: value } : item)))
      setSavedCount((n) => n + (value ? 1 : -1))
      patchShelf(card.id, { saved: value })
    }
    apply(next)
    setTadokuSaved(card.id, next).catch((e) => {
      apply(!next)
      setError(e instanceof Error ? e.message : '存不上')
    })
  }

  return (
    <div>
      <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-usu bg-washi/90 px-4 py-3 text-xs text-hai backdrop-blur-sm sm:-mx-8 sm:px-8">
        <Group label="难度">
          {LEVELS.map((value) => (
            <Pill key={String(value)} on={level === value} onClick={() => setLevel(value)}>
              {value === null ? '全部' : levelName(value)}
            </Pill>
          ))}
        </Group>
        {kinds.length > 1 && (
          <Group label="题材">
            {[null, ...kinds].map((value) => (
              <Pill key={String(value)} on={kind === value} onClick={() => setKind(value)}>
                {value ?? '全部'}
              </Pill>
            ))}
          </Group>
        )}
        <span className="ml-auto">
          <Pill on={saved} onClick={() => setSaved((on) => !on)}>
            稍后读 <span className="tabular-nums">{savedCount}</span>
          </Pill>
        </span>
      </div>

      {error && <p className="mt-4 text-sm text-shu">{error}</p>}

      <div ref={grid} className="tadoku-masonry mt-7">
        {items.map((card, i) => (
          <Card
            key={card.id}
            card={card}
            delay={Math.min(i % 18, 8) * 60}
            onOpen={() => open(card)}
            onToggleSaved={() => toggleSaved(card)}
          />
        ))}
      </div>

      <div ref={end} className="mt-6 text-center font-mincho text-sm tracking-[0.6em] text-hai">
        {loading
          ? '・・・'
          : !hasMore && items.length > 0
            ? '・終・'
            : !hasMore && items.length === 0 && page >= 0
              ? saved
                ? '还没有存着稍后读的文章'
                : '这一档还没有文章'
              : ''}
      </div>
    </div>
  )
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 tracking-widest">{label}</span>
      {children}
    </div>
  )
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-2.5 py-1 transition ${
        on ? 'border-sumi bg-sumi text-washi' : 'border-usu hover:border-hai hover:text-sumi'
      }`}
    >
      {children}
    </button>
  )
}

function Card({
  card,
  delay,
  onOpen,
  onToggleSaved,
}: {
  card: TadokuCard
  delay: number
  onOpen: () => void
  onToggleSaved: () => void
}) {
  const quote = card.style === 'quote'
  const meta = (
    <div className="mt-3.5 flex items-center gap-2.5 border-t border-usu pt-2.5 text-[11px] text-hai tabular-nums">
      <span className={`rounded-[2px] border px-1.5 leading-normal ${card.level >= 4 ? 'text-ai' : card.level === 1 ? 'text-shu' : ''}`}>
        {levelName(card.level)}
      </span>
      <span>
        {card.length.toLocaleString()} 字 · {minutes(card.length)} 分钟
      </span>
      <span className="ml-auto truncate">
        {card.author && `${card.author} · `}
        {card.source}
      </span>
      {card.read && <span className="shrink-0 tracking-[0.2em] text-ai">読了</span>}
    </div>
  )

  return (
    // 用 div 而不是 button：里面还有一个书签按钮，按钮里不能套按钮
    <div
      role="link"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen()
      }}
      style={{ animationDelay: `${delay}ms` }}
      className={`tadoku-card group animate-rise relative cursor-pointer overflow-hidden rounded-[10px] border border-usu bg-kami transition focus-visible:outline-2 focus-visible:outline-ai ${
        card.read ? 'opacity-55' : ''
      }`}
    >
      {card.style === 'cover' && card.tint ? (
        <>
          <div className={`tint-${card.tint} relative overflow-hidden border-b border-[var(--edge)] bg-[var(--tint)] px-5 pt-5 pb-4 text-[var(--ink)]`}>
            <span aria-hidden className="pack-glyph absolute -right-[0.08em] -bottom-[0.28em] font-mincho text-[7rem] leading-none opacity-[0.11]">
              {card.glyph}
            </span>
            <span className="text-[11px] tracking-[0.3em]">{card.kind}</span>
            <h2 lang="ja" className="mt-2 font-mincho text-xl leading-relaxed tracking-[0.04em]">
              <Furigana text={card.title} />
            </h2>
          </div>
          <div className="px-5 pt-4 pb-4">
            <Excerpt text={card.excerpt} lines={4} />
            {meta}
          </div>
        </>
      ) : (
        <div className={`px-5 pb-4 ${quote ? 'pt-6' : 'pt-4'}`}>
          {quote ? (
            <span aria-hidden className="-ml-[0.35em] block font-mincho text-2xl leading-none text-shu">
              「
            </span>
          ) : (
            <>
              <span className="text-[11px] tracking-[0.3em] text-ai">{card.kind}</span>
              <h2 lang="ja" className="mt-2 font-mincho text-lg leading-relaxed tracking-[0.03em]">
                <Furigana text={card.title} />
              </h2>
            </>
          )}
          <Excerpt text={card.excerpt} lines={quote ? 7 : 5} large={quote} />
          {meta}
        </div>
      )}

      <button
        onClick={(e) => {
          e.stopPropagation()
          onToggleSaved()
        }}
        aria-pressed={card.saved}
        aria-label={card.saved ? '从稍后读里拿掉' : '存进稍后读'}
        title={card.saved ? '从稍后读里拿掉' : '稍后读'}
        className={`absolute top-2.5 right-2.5 grid h-7 w-7 place-items-center rounded-full bg-kami/80 transition ${
          card.saved ? 'text-shu opacity-100' : 'text-hai opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-sumi'
        }`}
      >
        <svg viewBox="0 0 24 24" fill={card.saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-3.5 w-3.5">
          <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
        </svg>
      </button>
    </div>
  )
}

function Excerpt({ text, lines, large = false }: { text: string; lines: number; large?: boolean }) {
  return (
    <p
      lang="ja"
      style={{ WebkitLineClamp: lines }}
      className={`mt-2 overflow-hidden font-mincho whitespace-pre-line [display:-webkit-box] [-webkit-box-orient:vertical] [&_rt]:text-[0.45em] ${
        large ? 'text-[1.08rem] leading-[2.1]' : 'text-[0.95rem] leading-[2] text-sumi/75'
      }`}
    >
      <Furigana text={text} />
    </p>
  )
}

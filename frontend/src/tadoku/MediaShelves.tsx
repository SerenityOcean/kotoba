import { Link, useNavigate } from 'react-router-dom'
import Furigana from '../components/Furigana'
import { LISTENING, clock, secondsOf, spoken } from '../media/listening'
import type { ListenPiece } from '../media/listening'
import { useInputLog } from '../media/log'
import { REALIA, plainOf } from '../media/realia'
import type { RealiaItem } from '../media/realia'
import { cueStats, useWatchItems } from '../media/watch'
import type { WatchItem } from '../media/watch'
import { useMasonry } from '../self/masonry'
import { levelName } from './shelf'

/** 卡片底下那一行：级别、长短、来源、做完了没有 */
function Meta({ level, size, source, done }: { level?: number; size: string; source: string; done: boolean }) {
  return (
    <div className="mt-3.5 flex items-center gap-2.5 border-t border-usu pt-2.5 text-[11px] text-hai tabular-nums">
      {level !== undefined && (
        <span className={`rounded-[2px] border px-1.5 leading-normal ${level >= 4 ? 'text-ai' : level === 1 ? 'text-shu' : ''}`}>
          {levelName(level)}
        </span>
      )}
      <span>{size}</span>
      <span className="ml-auto truncate">{source}</span>
      {done && <span className="shrink-0 tracking-[0.2em] text-ai">済</span>}
    </div>
  )
}

/** 假的波形：按台词的长短起伏，同一段每次画出来一样 */
function Wave({ piece }: { piece: ListenPiece }) {
  const bars = piece.lines.flatMap((line, i) => {
    const n = Math.max(2, Math.round(spoken(line.text).length / 4))
    return Array.from({ length: n }, (_, j) => 30 + Math.abs(Math.sin((i + 1) * 1.7 + j * 0.9)) * 70)
  })
  return (
    <div aria-hidden className="flex h-8 flex-1 items-center gap-[2px]">
      {bars.slice(0, 48).map((h, i) => (
        <i key={i} className="flex-1 rounded-full bg-ai/35" style={{ height: `${h}%` }} />
      ))}
    </div>
  )
}

function useDone(prefix: string) {
  const entries = useInputLog()
  return new Set(entries.filter((e) => e.key.startsWith(prefix)).map((e) => e.key.slice(prefix.length)))
}

/** 聴く：站里的对话和广播 */
export function ListenShelf() {
  const navigate = useNavigate()
  const grid = useMasonry<HTMLDivElement>([])
  const done = useDone('listen:')
  return (
    <div ref={grid} className="tadoku-masonry mt-7">
      {LISTENING.map((piece, i) => (
        <div
          key={piece.slug}
          role="link"
          tabIndex={0}
          onClick={() => navigate(`/tadoku/listen/${piece.slug}`)}
          onKeyDown={(e) => e.key === 'Enter' && navigate(`/tadoku/listen/${piece.slug}`)}
          style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
          className={`tadoku-card animate-rise cursor-pointer overflow-hidden rounded-[10px] border border-usu bg-kami px-5 pt-4 pb-4 focus-visible:outline-2 focus-visible:outline-ai ${
            done.has(piece.slug) ? 'opacity-60' : ''
          }`}
        >
          <span className="text-[11px] tracking-[0.3em] text-ai">聴く · {piece.kind}</span>
          <h2 lang="ja" className="mt-2 font-mincho text-lg leading-relaxed tracking-[0.03em] [&_rt]:text-[0.45em]">
            <Furigana text={piece.title} />
          </h2>
          <p className="mt-1 text-xs text-hai">{piece.scene}</p>
          <div className="mt-3 flex items-center gap-3">
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ai text-[10px] text-washi">
              ▶
            </span>
            <Wave piece={piece} />
          </div>
          <Meta
            level={piece.level}
            size={`${clock(secondsOf(piece))} · ${piece.lines.length} 句`}
            source="站内 · 合成语音"
            done={done.has(piece.slug)}
          />
        </div>
      ))}
    </div>
  )
}

/** 卡片上方那块：按实物的样子缩小了画一下 */
function RealiaThumb({ item }: { item: RealiaItem }) {
  const body = item.body
  if (body.type === 'chat') {
    return (
      <div className="flex flex-col gap-1.5 bg-[#dfe7ee] px-4 py-4 text-[12px] dark:bg-[#1d252c]">
        {body.messages.slice(0, 3).map((m, i) => (
          <span
            key={i}
            lang="ja"
            className={`max-w-[80%] rounded-2xl px-3 py-1 ${m.me ? 'self-end bg-[#8fd16f] text-[#1c2a14]' : 'bg-white text-sumi dark:bg-[#2b333a]'}`}
          >
            {plainOf(m.text)}
          </span>
        ))}
      </div>
    )
  }
  if (body.type === 'menu') {
    return (
      <div lang="ja" className="bg-[#26302b] px-5 py-4 text-center font-mincho text-[#f2e6c0]">
        <p className="tracking-[0.3em]">{body.heading}</p>
        <p className="mt-1.5 text-[11px] opacity-80">{plainOf(body.sections[0].items[0].name)}　{body.sections[0].items[0].price}</p>
      </div>
    )
  }
  const line =
    body.type === 'notice'
      ? body.highlight
      : body.type === 'manual'
        ? plainOf(body.steps[0])
        : body.type === 'flyer'
          ? body.price
          : plainOf(body.intro)
  const heading = body.type === 'flyer' ? plainOf(body.heading) : body.heading
  return (
    <div className={`px-4 py-4 ${body.type === 'flyer' ? 'bg-[#f6d9cf] dark:bg-[#3a2420]' : 'bg-[#efe9dc] dark:bg-[#2a2620]'}`}>
      <div lang="ja" className="-rotate-1 bg-[#fbf7ee] px-3 py-3 text-center font-mincho text-[#2a2620] shadow-[0_4px_10px_rgb(0_0_0/0.08)]">
        <p className="text-sm font-semibold tracking-[0.2em]">{heading}</p>
        <p className="mt-1 truncate text-[11px] text-[#7a7266]">{line}</p>
      </div>
    </div>
  )
}

/** 生の日本語：告示、菜单、聊天、说明书、传单、表格 */
export function RealShelf() {
  const navigate = useNavigate()
  const grid = useMasonry<HTMLDivElement>([])
  const done = useDone('real:')
  return (
    <div ref={grid} className="tadoku-masonry mt-7">
      {REALIA.map((item, i) => (
        <div
          key={item.slug}
          role="link"
          tabIndex={0}
          onClick={() => navigate(`/tadoku/real/${item.slug}`)}
          onKeyDown={(e) => e.key === 'Enter' && navigate(`/tadoku/real/${item.slug}`)}
          style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
          className={`tadoku-card animate-rise cursor-pointer overflow-hidden rounded-[10px] border border-usu bg-kami focus-visible:outline-2 focus-visible:outline-ai ${
            done.has(item.slug) ? 'opacity-60' : ''
          }`}
        >
          <RealiaThumb item={item} />
          <div className="px-5 pt-3.5 pb-4">
            <span className="text-[11px] tracking-[0.3em] text-ai">生の日本語 · {item.kind}</span>
            <h2 lang="ja" className="mt-1.5 font-mincho text-lg leading-relaxed tracking-[0.03em]">
              {item.title}
            </h2>
            <p className="mt-1 text-xs text-hai">{item.scene}</p>
            <Meta level={item.level} size={`${item.notes.length} 个注释 · 1 道题`} source="站内编写" done={done.has(item.slug)} />
          </div>
        </div>
      ))}
    </div>
  )
}

function WatchCard({ item }: { item: WatchItem }) {
  const stats = cueStats(item.cues)
  const percent = stats.seconds ? Math.min(100, Math.round((item.position / stats.seconds) * 100)) : 0
  return (
    <Link
      to={`/tadoku/watch/${item.id}`}
      className="tadoku-card block overflow-hidden rounded-[10px] border border-usu bg-kami focus-visible:outline-2 focus-visible:outline-ai"
    >
      <div className="relative flex h-32 items-end bg-gradient-to-br from-[#3a4a63] to-[#1c2633] px-4 py-3">
        <span aria-hidden className="absolute inset-0 m-auto grid h-11 w-11 place-items-center rounded-full bg-white/85 text-sm text-sumi">
          ▶
        </span>
        <span lang="ja" className="relative max-w-full truncate rounded-[3px] bg-black/60 px-2 py-0.5 font-mincho text-[13px] text-white">
          {item.cues[Math.min(2, item.cues.length - 1)]?.text}
        </span>
        <span className="absolute top-2.5 right-2.5 rounded bg-black/55 px-1.5 text-[11px] text-white tabular-nums">
          {clock(stats.seconds)}
        </span>
      </div>
      <div className="h-0.5 bg-usu">
        <div className="h-full bg-ai" style={{ width: `${percent}%` }} />
      </div>
      <div className="px-5 pt-3.5 pb-4">
        <span className="text-[11px] tracking-[0.3em] text-shu">観る · 我的</span>
        <h2 lang="ja" className="mt-1.5 font-mincho text-lg leading-relaxed">
          {item.title}
        </h2>
        <Meta
          size={`字幕 ${stats.chars.toLocaleString()} 字 · ${item.cues.length} 句`}
          source={item.source.type === 'youtube' ? 'YouTube' : '本机文件'}
          done={percent >= 95}
        />
      </div>
    </Link>
  )
}

/** 観る：自己带进来的视频、音频，配上日文字幕 */
export function WatchShelf() {
  const items = useWatchItems()
  const grid = useMasonry<HTMLDivElement>([items])
  return (
    <div ref={grid} className="tadoku-masonry mt-7">
      <Link
        to="/tadoku/bring#watch"
        className="grid min-h-[12rem] place-items-center rounded-[10px] border border-dashed border-hai/50 px-6 py-8 text-center text-hai transition hover:border-sumi hover:text-sumi"
      >
        <span>
          <span aria-hidden className="block font-mincho text-3xl leading-none">
            ＋
          </span>
          <span className="mt-3 block text-sm tracking-[0.2em]">带一部进来</span>
          <span className="mt-2 block text-[11px] leading-relaxed">
            本机的视频、音频文件，或 YouTube 链接，
            <br />
            配一份日文字幕（.srt / .vtt）
          </span>
        </span>
      </Link>
      {items.map((item) => (
        <WatchCard key={item.id} item={item} />
      ))}
    </div>
  )
}

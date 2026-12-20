import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Furigana from '../components/Furigana'
import { LISTENING, clock, hasAudio, secondsOf, spoken } from '../media/listening'
import type { ListenPiece } from '../media/listening'
import { useInputLog } from '../media/log'
import { REALIA, plainOf } from '../media/realia'
import type { RealiaItem } from '../media/realia'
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

/** 难度一栏：全部，然后从易到难 */
const LEVELS: (number | null)[] = [null, 5, 4, 3, 2, 1]

/** 体裁按出现多少排，多的在前 */
const LISTEN_KINDS = [...LISTENING.reduce((m, p) => m.set(p.kind, (m.get(p.kind) ?? 0) + 1), new Map<string, number>())]
  .sort((a, b) => b[1] - a[1])
  .map(([kind]) => kind)

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-2.5 py-1 transition ${on ? 'border-sumi bg-sumi text-washi' : 'border-usu hover:border-hai hover:text-sumi'}`}
    >
      {children}
    </button>
  )
}

/** 聴く：站里的对话和广播，可以按难度、体裁筛 */
export function ListenShelf() {
  const navigate = useNavigate()
  const [level, setLevel] = useState<number | null>(null)
  const [kind, setKind] = useState<string | null>(null)
  const pieces = useMemo(
    () => LISTENING.filter((p) => (level === null || p.level === level) && (kind === null || p.kind === kind)),
    [level, kind],
  )
  const grid = useMasonry<HTMLDivElement>([pieces])
  const done = useDone('listen:')
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-hai">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 tracking-widest">难度</span>
          {LEVELS.map((l) => (
            <Chip key={l ?? 'all'} on={level === l} onClick={() => setLevel(l)}>
              {l === null ? '全部' : levelName(l)}
            </Chip>
          ))}
        </div>
        {LISTEN_KINDS.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 tracking-widest">体裁</span>
            <Chip on={kind === null} onClick={() => setKind(null)}>
              全部
            </Chip>
            {LISTEN_KINDS.map((k) => (
              <Chip key={k} on={kind === k} onClick={() => setKind(k)}>
                {k}
              </Chip>
            ))}
          </div>
        )}
        <span className="ml-auto tabular-nums">{pieces.length} 段</span>
      </div>
      {pieces.length === 0 && <p className="py-16 text-center text-sm text-hai">这一档还没有</p>}
      <div ref={grid} className="tadoku-masonry mt-5">
        {pieces.map((piece, i) => (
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
            <p className="mt-1 text-xs text-hai">
              {piece.topic && <span className="mr-1.5 text-ai/80">#{piece.topic}</span>}
              {piece.scene}
            </p>
            <div className="mt-3 flex items-center gap-3">
              <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ai text-[10px] text-washi">
                ▶
              </span>
              <Wave piece={piece} />
            </div>
            <Meta
              level={piece.level}
              size={`${clock(secondsOf(piece))} · ${piece.lines.length} 句`}
              source={hasAudio(piece) ? '站内 · 录音' : '站内 · 合成语音'}
              done={done.has(piece.slug)}
            />
          </div>
        ))}
      </div>
    </>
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

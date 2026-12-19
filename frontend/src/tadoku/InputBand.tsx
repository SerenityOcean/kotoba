import { Link } from 'react-router-dom'
import { LISTENING } from '../media/listening'
import { GENRES, GENRE_HINT, genreCounts, genreOf, useInputLog, weekTotals } from '../media/log'
import type { Genre } from '../media/log'
import { REALIA } from '../media/realia'

/** 地图上的空格子点了去哪：站里有这一格的东西就直接给一件 */
function suggestionFor(genre: Genre): { to: string; label: string } | null {
  const real = REALIA.find((item) => genreOf(item.kind) === genre)
  if (real) return { to: `/tadoku/real/${real.slug}`, label: `读一件${GENRE_HINT[genre]}` }
  const piece = LISTENING.find((p) => genreOf(p.kind) === genre)
  if (piece) return { to: `/tadoku/listen/${piece.slug}`, label: `听一段${GENRE_HINT[genre]}` }
  if (genre === '動画') return { to: '/tadoku/bring', label: '带一部视频进来' }
  if (genre === '童話' || genre === '小説' || genre === '随筆') return { to: '/tadoku', label: `读一篇${GENRE_HINT[genre]}` }
  return null
}

/**
 * 多読顶上的一条：左边「日本語の地図」，十六种体裁铺成格子，这 30 天碰得越多颜色越深，
 * 虚线格是还没去过的；右边是这一周读、听、看了多少。
 * 广度看得见，才会有意识地去补没碰过的那几种。
 */
export default function InputBand() {
  const entries = useInputLog()
  const counts = genreCounts(entries)
  const max = Math.max(1, ...counts.values())
  const week = weekTotals(entries)
  const missing = GENRES.filter((g) => !counts.get(g) && suggestionFor(g))
  // 给一件能直接点开的：先挑听力、实物这些（读的那几格就在下面的列表里）
  const next = missing.find((g) => suggestionFor(g)?.to !== '/tadoku') ?? missing[0]
  const suggestion = next ? suggestionFor(next) : null

  return (
    <section aria-label="日本語の地図" className="mt-6 grid gap-x-10 gap-y-6 rounded-[10px] border border-usu bg-kami/70 px-5 py-5 md:grid-cols-[minmax(0,1fr)_15rem]">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="font-mincho text-sm tracking-[0.25em]">日本語の地図</h2>
          <p className="text-[11px] text-hai">这 30 天碰过的体裁 · 越深碰得越多 · 虚线格还没去过</p>
        </div>
        {/* 手机上一行八格只有四十来像素宽，「ニュース」「説明書」会折成两行：窄屏一行四格 */}
        <ul className="mt-3 grid grid-cols-4 gap-1.5 min-[520px]:grid-cols-8">
          {GENRES.map((genre) => {
            const n = counts.get(genre) ?? 0
            const strength = n / max
            const tip = `${GENRE_HINT[genre]}${n ? ` · ${n} 次` : ' · 还没碰过'}`
            const go = n ? null : suggestionFor(genre)
            const cell = (
              <span
                className={`grid h-9 place-items-center rounded-[5px] font-mincho text-xs leading-tight tracking-wider whitespace-nowrap transition sm:h-11 ${
                  n ? (strength > 0.5 ? 'text-washi' : 'text-ai') : 'border border-dashed border-hai/40 text-hai hover:border-ai hover:text-ai'
                }`}
                style={n ? { background: `color-mix(in srgb, var(--color-ai) ${Math.round(14 + strength * 70)}%, transparent)` } : undefined}
              >
                {genre}
              </span>
            )
            return (
              <li key={genre} title={tip}>
                {go ? (
                  <Link to={go.to} aria-label={`${genre}：${tip}，${go.label}`}>
                    {cell}
                  </Link>
                ) : (
                  cell
                )}
              </li>
            )
          })}
        </ul>
        {missing.length > 0 && (
          <p className="mt-3 text-xs text-hai">
            还没碰过 {missing.slice(0, 3).map((g) => GENRE_HINT[g]).join('、')}
            {missing.length > 3 && ' 等'}。
            {suggestion && suggestion.to !== '/tadoku' && (
              <Link to={suggestion.to} className="ml-2 text-shu hover:underline">
                {suggestion.label} →
              </Link>
            )}
          </p>
        )}
      </div>

      <div className="md:border-l md:border-usu md:pl-8">
        <h2 className="font-mincho text-sm tracking-[0.25em]">这一周</h2>
        {/* 手机上四个数排一行，宽屏上竖着排在地图右边 */}
        <dl className="mt-2 grid grid-cols-4 gap-2 text-xs text-hai md:block">
          <Row label="读了" value={week.chars.toLocaleString()} unit="字" />
          <Row label="听了" value={String(week.listenMinutes)} unit="分钟" />
          <Row label="看了" value={String(week.watchMinutes)} unit="分钟" />
          <Row label="街上的字" value={String(week.things)} unit="件" />
        </dl>
        <p className="mt-2 hidden text-[10px] leading-relaxed text-hai/80 md:block">只记在这台设备上</p>
      </div>
    </section>
  )
}

function Row({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="flex flex-col-reverse items-start md:flex-row md:items-baseline md:justify-between md:border-b md:border-dashed md:border-usu md:py-1 md:last:border-0">
      <dt className="text-[11px] md:text-xs">{label}</dt>
      <dd>
        <span className="font-mincho text-base text-sumi tabular-nums">{value}</span> {unit}
      </dd>
    </div>
  )
}

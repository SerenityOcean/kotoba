import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { fetchSiteStats } from '../api'
import type { SiteStats } from '../api'
import Loading from '../components/Loading'

const RANGES = [7, 30, 90] as const

/** 事件名是给程序看的，页面上写人话 */
const ACTION_LABELS: Record<string, string> = {
  demo_enter: '进体验账号',
  signup: '注册',
  login: '登录',
  analyze: '拆解',
  translate: '翻译',
  ask: '提问',
}

type Loaded = { days: number; stats: SiteStats | null } | { days: number; error: string }

/**
 * 访问统计，只有主人看得到：来了几个人、从哪儿来、看了什么、走到了哪一步。
 * 数字是前端报上来的（track.ts），主人自己的访问不算在里面。
 *
 * 不是主人时后端回 403，这里显示成「这里什么也没有」—— 和敲错地址一个样，不用让人知道有这一页。
 */
export default function StatsPage({ notFound }: { notFound: ReactNode }) {
  const [days, setDays] = useState<number>(30)
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchSiteStats(days)
      .then((stats) => !cancelled && setLoaded({ days, stats }))
      .catch((e) => !cancelled && setLoaded({ days, error: e instanceof Error ? e.message : '没读到统计' }))
    return () => {
      cancelled = true
    }
  }, [days])

  if (!loaded) return <Loading />
  if ('error' in loaded) return <p className="text-sm text-shu">{loaded.error}</p>
  if (!loaded.stats) return notFound

  const stats = loaded.stats
  // 换范围时先留着旧数字、变淡，新的回来再换，不闪一下「加载中」
  const stale = loaded.days !== days

  return (
    <div className={stale ? 'opacity-50 transition' : 'transition'}>
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h2 className="font-mincho text-2xl">访问</h2>
        <div className="flex gap-1 text-xs">
          {RANGES.map((n) => (
            <button
              key={n}
              onClick={() => setDays(n)}
              aria-pressed={days === n}
              className={
                days === n
                  ? 'rounded-full bg-sumi px-3 py-1 text-washi'
                  : 'rounded-full px-3 py-1 text-hai transition hover:text-sumi'
              }
            >
              近 {n} 天
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
        <Stat label="访客" value={stats.visitors} accent />
        <Stat label="页面访问" value={stats.pageviews} />
        <Stat label="新注册" value={stats.signups} />
        <Stat label="登录着用的人" value={stats.members} />
      </div>
      <p className="mt-4 text-xs leading-relaxed text-hai">
        {stats.visitors > 0 && <>手机上来的 {percent(stats.mobile, stats.visitors)}。</>}
        访客按浏览器数，同一个人换设备算两个；你自己的访问不算；体验账号不算「登录着用的人」。
      </p>

      <Section title="每天来了几个人">
        <DailyChart days={stats.days} />
      </Section>

      <Section title="从展示页走到注册">
        <Funnel
          steps={[
            { label: '看了展示页', value: stats.funnel.landing },
            { label: '进了体验账号', value: stats.funnel.demo },
            { label: '注册了', value: stats.funnel.signup },
          ]}
        />
      </Section>

      <div className="grid gap-x-12 sm:grid-cols-2">
        <Section title="看得最多的页面">
          <Table
            empty="还没有访问"
            head={['页面', '次数', '人数']}
            rows={stats.pages.map((p) => [p.path, p.views, p.visitors])}
          />
        </Section>
        <div>
          <Section title="从哪儿来">
            <Table
              empty="还没有从别的站点过来的"
              head={['站点', '人数']}
              rows={stats.referrers.map((r) => [r.host, r.visitors])}
            />
          </Section>
          <Section title="做了什么">
            <Table
              empty="还没有动作"
              head={['动作', '次数', '人数']}
              rows={stats.actions.map((a) => [ACTION_LABELS[a.name] ?? a.name, a.count, a.visitors])}
            />
          </Section>
        </div>
      </div>
    </div>
  )
}

function percent(part: number, whole: number): string {
  return whole === 0 ? '0%' : `${Math.round((part / whole) * 100)}%`
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-12 border-t border-usu pt-6">
      <h3 className="mb-5 text-xs tracking-wider text-hai">{title}</h3>
      {children}
    </section>
  )
}

function Stat({ label, value, accent = false }: { label: string; value: number; accent?: boolean }) {
  return (
    <div>
      <div className={`font-mincho text-4xl tabular-nums ${accent ? 'text-ai' : 'text-sumi'}`}>
        {value.toLocaleString('zh-CN')}
      </div>
      <div className="mt-1 text-xs tracking-wider text-hai">{label}</div>
    </div>
  )
}

/**
 * 一天一根柱子，高度是那天的访客数。页面的 CSP 不准内联样式，所以用 SVG 的属性画，不用 style。
 * 指针停在柱子上显示那天的数字；当天有人注册的，柱子底下点一个朱色的点。
 */
function DailyChart({ days }: { days: SiteStats['days'] }) {
  const width = 720
  const height = 160
  const base = height - 22
  const top = 14
  const max = Math.max(1, ...days.map((d) => d.visitors))
  const slot = width / days.length
  const bar = Math.max(1, Math.min(slot - 2, 28))
  // 天数多了日期标不下，隔几天标一个，最后一天总是标
  const every = Math.ceil(days.length / 8)
  const peak = days.reduce((best, d) => (d.visitors > best.visitors ? d : best), days[0])

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full"
      role="img"
      aria-label={`每天的访客数，最多的一天 ${peak.date} 有 ${peak.visitors} 人`}
    >
      <line x1="0" x2={width} y1={base + 0.5} y2={base + 0.5} className="stroke-usu" />
      {days.map((d, i) => {
        const h = d.visitors === 0 ? 0 : Math.max(2, ((base - top) * d.visitors) / max)
        const x = i * slot + (slot - bar) / 2
        const labelled = i === days.length - 1 || (i % every === 0 && days.length - 1 - i >= every / 2)
        return (
          <g key={d.date}>
            <title>
              {`${d.date}：${d.visitors} 人，${d.pageviews} 次页面访问${d.signups ? `，${d.signups} 个新注册` : ''}`}
            </title>
            {/* 整列都能停指针，矮柱子也点得着 */}
            <rect x={i * slot} y="0" width={slot} height={base} className="fill-transparent" />
            <rect x={x} y={base - h} width={bar} height={h} rx="1.5" className="fill-ai" />
            {d === peak && d.visitors > 0 && (
              <text x={x + bar / 2} y={base - h - 4} textAnchor="middle" className="fill-sumi text-[10px] tabular-nums">
                {d.visitors}
              </text>
            )}
            {d.signups > 0 && <circle cx={x + bar / 2} cy={base + 5} r="2" className="fill-shu" />}
            {labelled && (
              // 两头的日期靠边对齐，不然一半画到图外面去
              <text
                x={i === 0 ? 0 : i === days.length - 1 ? width : i * slot + slot / 2}
                y={height - 3}
                textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}
                className="fill-hai text-[10px] tabular-nums"
              >
                {d.date.slice(5).replace('-', '/')}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** 三步，一步一行：人数、占头一步的比例，和一条按比例的横条 */
function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const first = steps[0].value
  return (
    <ol className="space-y-3">
      {steps.map((step, i) => (
        <li key={step.label} className="grid grid-cols-[7.5rem_1fr_5.5rem] items-center gap-3 text-sm">
          <span>{step.label}</span>
          <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="h-1.5 w-full" aria-hidden="true">
            <rect width="100" height="6" className="fill-usu" />
            <rect width={first === 0 ? 0 : (100 * step.value) / first} height="6" className="fill-ai" />
          </svg>
          <span className="text-right tabular-nums">
            {step.value.toLocaleString('zh-CN')}
            {i > 0 && <span className="ml-2 text-xs text-hai">{percent(step.value, first)}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}

function Table({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-hai">{empty}</p>
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs text-hai">
          {head.map((h, i) => (
            <th key={h} className={`pb-2 font-normal ${i === 0 ? 'text-left' : 'w-14 text-right'}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={String(row[0])} className="border-t border-usu">
            {row.map((cell, i) => (
              <td key={i} className={`py-2 ${i === 0 ? 'break-all pr-3' : 'text-right tabular-nums'}`}>
                {typeof cell === 'number' ? cell.toLocaleString('zh-CN') : cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

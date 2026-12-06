import { useMemo } from 'react'
import type { Paper } from '../paper'

/**
 * 纸上的花纹，钉在视口里、垫在所有内容下面（position: fixed，不跟着滚）。
 * z-index 是负的：夹在 body 的底色（纸色）和页面内容之间，不和页面里的弹层、底部导航抢层级。
 * 位置用百分比，手机和宽屏都铺得开；随机数固定种子，每次打开都落在同一个地方。
 *
 * 字要始终看得清：正文所在的中间那一竖条（左右 18%–82%）花纹少一半、更淡更小，
 * 花和叶子主要堆在四周和角上。
 *
 * dark：夜间模式。浅色的三张纸这时底是夜间的墨色，花纹换成夜里的颜色 —— 夜桜、夜の青海波、夜の紅葉。
 */
export default function PaperLayer({ paper, dark = false }: { paper: Paper; dark?: boolean }) {
  if (paper === 'sakura') return <Sakura dark={dark} />
  if (paper === 'seigaiha') return <Seigaiha dark={dark} />
  if (paper === 'momiji') return <Momiji dark={dark} />
  if (paper === 'yukiyo') return <Yukiyo />
  return null
}

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const inColumn = (x: number) => x > 18 && x < 82

const LAYER = 'pointer-events-none fixed inset-0 -z-10 overflow-hidden'

const PETAL =
  'M12 22C7 17 4.5 12 5.5 7.5 6.3 4.2 9 3.3 11 4.8L12 6.2 13 4.8C15 3.3 17.7 4.2 18.5 7.5 19.5 12 17 17 12 22Z'
const BLOSSOM_PETAL =
  'M12 12C10 10.6 8.9 7.9 9.6 5.5 10.1 3.9 11.2 3.6 11.6 4.7L12 5.6 12.4 4.7C12.8 3.6 13.9 3.9 14.4 5.5 15.1 7.9 14 10.6 12 12Z'
const LEAF =
  'M12 2.5l1.3 4.1 2.6-1.4-.6 3.7 4.1-1.3-1.8 3.5 3.9 1-3.8 2 1.3 2.5-4.1-.6-1.9 4-.4-3.2-.4 5.2h-.4l-.4-5.2-.4 3.2-1.9-4-4.1.6 1.3-2.5-3.8-2 3.9-1-1.8-3.5 4.1 1.3-.6-3.7 2.6 1.4Z'

/** 白天的粉和夜里的粉（夜桜）：夜里暗一点、再淡一点，落在墨色上不发亮 */
const PINKS = {
  day: ['#f6cdd5', '#f2bcc8', '#f9dce2', '#efb0bf'],
  night: ['#c48896', '#b07483', '#d6a0ad', '#a46676'],
}

function Sakura({ dark }: { dark: boolean }) {
  // 位置只算一次，昼夜共用：切到夜里花瓣不挪地方，只是换了颜色
  const { petals, blossoms } = useMemo(() => {
    const rand = seeded(20260406)
    const petals = []
    while (petals.length < 70) {
      const x = rand() * 102 - 1
      const y = rand() * 102 - 1
      const column = inColumn(x)
      if (column && rand() < 0.55) continue
      petals.push({
        x,
        y,
        s: column ? 8 + rand() * 7 : 12 + rand() * 14,
        r: rand() * 360,
        o: column ? 0.35 + rand() * 0.2 : 0.6 + rand() * 0.35,
        tone: Math.floor(rand() * 4),
      })
    }
    const spots = [[2, 3, 40], [9, 1, 28], [88, 2, 46], [94, 14, 30], [1, 38, 28], [95, 55, 34], [3, 88, 38], [90, 90, 32]]
    const blossoms = spots.map(([x, y, s]) => ({ x, y, s, r: rand() * 72 }))
    return { petals, blossoms }
  }, [])

  const pinks = dark ? PINKS.night : PINKS.day
  const fade = dark ? 0.7 : 1

  return (
    <div aria-hidden="true" className={LAYER}>
      {petals.map((p, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className="absolute"
          style={{ left: `${p.x}%`, top: `${p.y}%`, width: p.s, height: p.s, rotate: `${p.r}deg`, opacity: p.o * fade }}
        >
          <path d={PETAL} fill={pinks[p.tone]} />
        </svg>
      ))}
      {blossoms.map((b, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className="absolute"
          style={{ left: `${b.x}%`, top: `${b.y}%`, width: b.s, height: b.s, rotate: `${b.r}deg`, opacity: 0.85 * fade }}
        >
          <g fill={dark ? '#cf9caa' : '#f7d2da'}>
            {[0, 72, 144, 216, 288].map((deg) => (
              <path key={deg} d={BLOSSOM_PETAL} transform={`rotate(${deg} 12 12)`} />
            ))}
          </g>
          <circle cx="12" cy="12" r="1.7" fill={dark ? '#a9606f' : '#e3899f'} />
        </svg>
      ))}
    </div>
  )
}

/**
 * 青海波：浪纹从页面底部涌上来，往上渐渐淡掉；顶上也留一道很淡的。
 * 每圈浪要用底色填住才压得住后面那一排，所以夜里填的是夜间的墨色
 */
function Seigaiha({ dark }: { dark: boolean }) {
  const rings = [24, 19, 14, 9, 4]
  const cells: [number, number][] = [[0, 0], [48, 0], [24, 12], [0, 24], [48, 24]]
  return (
    <div aria-hidden="true" className={LAYER}>
      <svg width="100%" height="100%" className="absolute inset-0">
        <defs>
          <pattern id="paper-seigaiha" width="48" height="24" patternUnits="userSpaceOnUse">
            <g fill={dark ? '#161614' : '#e8eef2'} stroke={dark ? '#2d3439' : '#bccddb'} strokeWidth=".9">
              {cells.map(([x, y]) => (
                <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
                  {rings.map((r) => (
                    <circle key={r} r={r} />
                  ))}
                </g>
              ))}
            </g>
          </pattern>
          <linearGradient id="paper-seigaiha-bottom" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" />
            <stop offset=".6" stopColor="#fff" />
          </linearGradient>
          <linearGradient id="paper-seigaiha-top" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#000" />
            <stop offset="1" stopColor="#fff" stopOpacity=".6" />
          </linearGradient>
          <mask id="paper-seigaiha-fade-bottom">
            <rect y="55%" width="100%" height="45%" fill="url(#paper-seigaiha-bottom)" />
          </mask>
          <mask id="paper-seigaiha-fade-top">
            <rect width="100%" height="16%" fill="url(#paper-seigaiha-top)" />
          </mask>
        </defs>
        <rect y="55%" width="100%" height="45%" fill="url(#paper-seigaiha)" mask="url(#paper-seigaiha-fade-bottom)" />
        <rect width="100%" height="16%" fill="url(#paper-seigaiha)" mask="url(#paper-seigaiha-fade-top)" opacity=".5" />
      </svg>
    </div>
  )
}

/** 紅葉：堆在左上角和右下角，正文两边只飘着几片小的。夜里叶子淡一些，像落在暗处 */
function Momiji({ dark }: { dark: boolean }) {
  const leaves = useMemo(() => {
    const rand = seeded(1023)
    const colors = ['#c8553d', '#b23e35', '#e2a33b', '#d9773a', '#d4a24c']
    const out: { x: number; y: number; s: number; r: number; o: number; c: string }[] = []
    const cluster = (cx: number, cy: number, radius: number, count: number, min: number, max: number, opacity: number) => {
      for (let i = 0; i < count; i++) {
        const a = rand() * Math.PI * 2
        const d = Math.sqrt(rand()) * radius
        out.push({
          x: cx + Math.cos(a) * d,
          y: cy + Math.sin(a) * d * 0.55,
          s: min + rand() * (max - min),
          r: rand() * 360,
          o: opacity + rand() * 0.18,
          c: colors[Math.floor(rand() * colors.length)],
        })
      }
    }
    // 堆在纸角上，大半露在外面：字从上面滚过去时只擦着叶尖，不压正文
    cluster(-2, -1, 9, 11, 22, 46, 0.62)
    cluster(99, 99, 9, 11, 22, 46, 0.62)
    cluster(99, 18, 3, 3, 14, 22, 0.55)
    cluster(0, 97, 3, 2, 14, 20, 0.5)
    cluster(0, 52, 2, 2, 12, 16, 0.4)
    cluster(99, 64, 2, 2, 12, 16, 0.4)
    return out
  }, [])

  return (
    <div aria-hidden="true" className={LAYER}>
      {leaves.map((l, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className="absolute"
          style={{ left: `${l.x}%`, top: `${l.y}%`, width: l.s, height: l.s, rotate: `${l.r}deg`, opacity: dark ? l.o * 0.72 : l.o }}
        >
          <path d={LEAF} fill={l.c} />
        </svg>
      ))}
    </div>
  )
}

/** 雪夜：右上角一轮月亮，细雪，底下一排远山 */
function Yukiyo() {
  const flakes = useMemo(() => {
    const rand = seeded(1222)
    const out = []
    while (out.length < 90) {
      const x = rand() * 100
      const y = rand() * 100
      const column = inColumn(x) && y > 12 && y < 85
      if (column && rand() < 0.6) continue
      out.push({ x, y, s: column ? 1.5 + rand() * 1.5 : 1.8 + rand() * 2.6, o: column ? 0.15 + rand() * 0.2 : 0.35 + rand() * 0.5 })
    }
    return out
  }, [])

  return (
    <div aria-hidden="true" className={LAYER}>
      {/* 月亮挂在页头下面、正文标题的右边：页头右上角是账号和昼夜，压上去浅字就看不清了 */}
      <span
        className="absolute rounded-full"
        style={{ right: '7%', top: 'max(150px, 17%)', width: 48, height: 48, background: '#efe8d8', boxShadow: '0 0 40px 10px rgba(239,232,216,.16)' }}
      />
      {flakes.map((f, i) => (
        <span
          key={i}
          className="absolute rounded-full bg-white"
          style={{ left: `${f.x}%`, top: `${f.y}%`, width: f.s, height: f.s, opacity: f.o }}
        />
      ))}
      <svg viewBox="0 0 393 150" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-[150px] w-full">
        <path d="M0 70 58 32 104 58 168 14 236 62 290 36 352 66 393 48V150H0Z" fill="#232d40" />
        <path d="M168 14 180 23 192 21 204 30 236 62 222 52 210 50 196 40 184 41Z" fill="#3a4660" />
        <path d="M0 104 70 76 142 98 214 70 300 100 393 82V150H0Z" fill="#283349" />
      </svg>
    </div>
  )
}

/** 账号页选纸用的小样：一块底色加一点那张纸的花纹 */
export function PaperSwatch({ paper }: { paper: Paper }) {
  const base = 'relative block h-[104px] w-[76px] overflow-hidden rounded-xl'
  if (paper === 'sakura')
    return (
      <span className={base} style={{ background: '#e5eddc' }}>
        {[[44, 6, 14, 20], [8, 40, 11, 140], [50, 66, 16, 300], [20, 84, 10, 60], [58, 34, 9, 200]].map(([x, y, s, r], i) => (
          <svg key={i} viewBox="0 0 24 24" className="absolute" style={{ left: x, top: y, width: s, height: s, rotate: `${r}deg` }}>
            <path d={PETAL} fill={i % 2 ? '#f2bcc8' : '#efb0bf'} />
          </svg>
        ))}
      </span>
    )
  if (paper === 'seigaiha')
    return (
      <span className={base} style={{ background: '#e8eef2' }}>
        <svg width="76" height="104" className="absolute inset-0">
          <defs>
            <pattern id="paper-swatch-seigaiha" width="20" height="10" patternUnits="userSpaceOnUse">
              <g fill="#e8eef2" stroke="#b9c9d6" strokeWidth=".7">
                {[[0, 0], [20, 0], [10, 5], [0, 10], [20, 10]].map(([x, y]) => (
                  <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
                    <circle r="10" />
                    <circle r="7" />
                    <circle r="4" />
                  </g>
                ))}
              </g>
            </pattern>
          </defs>
          <rect y="58" width="76" height="46" fill="url(#paper-swatch-seigaiha)" />
        </svg>
      </span>
    )
  if (paper === 'momiji')
    return (
      <span className={base} style={{ background: '#f5eee2' }}>
        <svg viewBox="0 0 24 24" className="absolute" style={{ right: -6, top: -4, width: 32, height: 32, rotate: '18deg' }}>
          <path d={LEAF} fill="#c8553d" />
        </svg>
        <svg viewBox="0 0 24 24" className="absolute" style={{ left: 6, bottom: 6, width: 22, height: 22, rotate: '-24deg' }}>
          <path d={LEAF} fill="#e2a33b" />
        </svg>
      </span>
    )
  if (paper === 'yukiyo')
    return (
      <span className={base} style={{ background: '#1c2433' }}>
        <span className="absolute rounded-full" style={{ right: 12, top: 12, width: 18, height: 18, background: '#efe8d8' }} />
        {[[10, 20], [30, 44], [52, 60], [18, 70], [60, 30], [40, 84]].map(([x, y], i) => (
          <span key={i} className="absolute h-[3px] w-[3px] rounded-full bg-white/70" style={{ left: x, top: y }} />
        ))}
      </span>
    )
  return <span className={`${base} border border-usu`} style={{ background: '#f6f1e7' }} />
}

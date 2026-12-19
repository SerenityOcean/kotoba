import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import Furigana from './Furigana'
import type { Tint } from '../api'

/**
 * 阅读、应试两张列表共用的几块：顶上的「接着来」、旁边的几个数、吸顶的工具条里的
 * 分段按钮、搜索框和小下拉，还有细进度条。两页长得一样，用的人换一页不用重新认。
 */

/**
 * 「接着读 / 接着做」：一张小色块，左边一个标记（字或者圆环），中间标题和一行进度，右边一个按钮。
 * 横着最多 36rem —— 它只说一件事，用不着横跨整页；竖着给足：大一点的标记、标题，
 * 有开头的句子就多一行。整块都能点。
 */
export function ContinueStrip({
  to,
  tint,
  mark,
  eyebrow,
  title,
  aside,
  line,
  excerpt,
  action,
}: {
  to: string
  tint: Tint
  mark: ReactNode
  eyebrow: string
  /** 带注音记法的标题 */
  title: string
  /** 标题后面淡一点的一截，比如「問題10–14」 */
  aside?: string
  line: ReactNode
  /** 正文开头一句，淡淡地一行，截断 */
  excerpt?: string
  action: string
}) {
  return (
    <Link
      to={to}
      className={`tint-${tint} group grid min-w-0 max-w-[36rem] flex-[1_1_28rem] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 rounded-[16px] border border-[var(--edge)] bg-[var(--tint)] px-4 py-5 text-[var(--ink)] transition duration-300 hover:-translate-y-px hover:shadow-[0_8px_22px_-16px_rgb(0_0_0/0.3)] focus-visible:outline-2 focus-visible:outline-ai sm:gap-5 sm:px-5`}
    >
      {mark}
      <span className="min-w-0">
        <span className="flex min-w-0 items-center gap-2 text-[11px] tracking-[0.16em] opacity-85">
          <Bookmark />
          <span className="truncate">{eyebrow}</span>
        </span>
        <span lang="ja" className="mt-1 block truncate font-mincho text-2xl leading-normal tracking-[0.05em] text-sumi [&_rt]:text-[0.42em]">
          <Furigana text={title} />
          {aside && <span className="ml-2.5 text-[0.68em] opacity-60">{aside}</span>}
        </span>
        {excerpt && (
          <span lang="ja" className="mt-1 block truncate font-mincho text-sm text-sumi/60">
            {excerpt}
          </span>
        )}
        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs whitespace-nowrap tabular-nums opacity-85">{line}</span>
      </span>
      {/* 手机上只留一个圆的箭头：按钮的字会把标题挤成「雨の日…」，整块本来就能点 */}
      <span className="inline-flex items-center gap-2 rounded-full bg-sumi p-3 text-[13px] tracking-[0.1em] whitespace-nowrap text-washi transition group-hover:shadow-[0_10px_20px_-12px_rgb(0_0_0/0.45)] sm:px-4 sm:py-2.5">
        <span className="sr-only sm:not-sr-only">{action}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5">
          <path d="M4 12h15m-6-6 6 6-6 6" />
        </svg>
      </span>
    </Link>
  )
}

function Bookmark() {
  return <span aria-hidden className="h-2.5 w-[7px] bg-shu [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
}

/** 横条左边的方块：一个字 */
export function GlyphMark({ glyph }: { glyph: string }) {
  return (
    <span aria-hidden className="grid h-[4.5rem] w-[4.5rem] place-items-center self-center rounded-[12px] bg-kami font-mincho text-[2.1rem] shadow-[0_8px_20px_-14px_rgb(0_0_0/0.4)]">
      {glyph}
    </span>
  )
}

/** 横条左边的圆环：做了几题，中间写题数 */
export function RingMark({ value, total }: { value: number; total: number }) {
  const r = 25
  const length = 2 * Math.PI * r
  return (
    <span className="relative block h-[4.5rem] w-[4.5rem] shrink-0" role="img" aria-label={`做了 ${value} / ${total}`}>
      <svg viewBox="0 0 60 60" className="h-full w-full -rotate-90">
        <circle cx="30" cy="30" r={r} fill="none" strokeWidth="9" className="stroke-[color-mix(in_srgb,var(--ink)_15%,transparent)]" />
        <circle
          cx="30"
          cy="30"
          r={r}
          fill="none"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - value / Math.max(1, total))}
          className="stroke-shu transition-[stroke-dashoffset] duration-1000"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-mincho text-lg tabular-nums text-sumi">{value}</span>
    </span>
  )
}

/** 横条旁边的几个数，直接放在纸面上 */
export function Facts({ children }: { children: ReactNode }) {
  return <div className="hidden items-end gap-7 text-hai sm:flex">{children}</div>
}

export function Fact({ value, label, tone }: { value: ReactNode; label: string; tone?: 'shu' }) {
  return (
    <div>
      <div className={`font-mincho text-xl leading-none tabular-nums ${tone === 'shu' ? 'text-shu' : 'text-sumi'}`}>{value}</div>
      <div className="mt-1.5 text-[10px] tracking-[0.14em] whitespace-nowrap">{label}</div>
    </div>
  )
}

/** 细进度条。value 是 0 到 1 */
export function Meter({ value, tone = 'ai', className = '' }: { value: number; tone?: 'ai' | 'shu' | 'take'; className?: string }) {
  const bar = { ai: 'bg-ai', shu: 'bg-shu', take: 'bg-[var(--color-done)]' }[tone]
  return (
    <span className={`relative block h-[3px] overflow-hidden rounded-full bg-[color-mix(in_srgb,currentColor_16%,transparent)] ${className}`}>
      <span className={`absolute inset-y-0 left-0 rounded-full ${bar} transition-[width] duration-700`} style={{ width: `${Math.round(Math.min(1, value) * 100)}%` }} />
    </span>
  )
}

/** 吸顶的工具条 */
export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 -mx-4 mt-6 flex flex-wrap items-center gap-x-4 gap-y-2.5 border-y border-usu bg-washi/90 px-4 py-2.5 text-xs text-hai backdrop-blur-md sm:-mx-8 sm:px-8">
      {children}
    </div>
  )
}

/** 分段按钮：一组里只能选一个，后面跟着各自的数 */
export function Segmented<T>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string; count?: number }[]
  value: T
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-full overflow-x-auto rounded-full bg-[color-mix(in_srgb,var(--color-usu)_75%,transparent)] p-[3px] [scrollbar-width:none]">
      {options.map((option) => {
        const on = option.value === value
        return (
          <button
            key={option.label}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(option.value)}
            className={`rounded-full px-3.5 py-1.5 whitespace-nowrap transition ${
              on ? 'bg-kami text-sumi shadow-[0_1px_3px_rgb(0_0_0/0.08)]' : 'hover:text-sumi'
            }`}
          >
            {option.label}
            {option.count !== undefined && <span className="ml-1.5 tabular-nums opacity-55">{option.count}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** 圆角搜索框。按 / 跳过来 */
export function SearchField({
  value,
  onChange,
  placeholder,
  hint,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  /** 搜出来几篇之类，搜索词不空时显示在框里 */
  hint?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key !== '/' || e.metaKey || e.ctrlKey || target.closest('input, textarea, [contenteditable]')) return
      e.preventDefault()
      input.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <label className="flex min-w-[9rem] flex-[0_1_14rem] items-center gap-2 rounded-full border border-usu bg-kami/60 px-3 py-1.5 transition focus-within:border-ai">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="h-3.5 w-3.5 shrink-0">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        ref={input}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 bg-transparent text-[13px] text-sumi placeholder:text-hai/60 focus:outline-none"
      />
      {hint ? (
        <span className="shrink-0 tabular-nums">{hint}</span>
      ) : (
        <kbd className="shrink-0 rounded border border-usu px-1.5 font-ui text-[10px]">/</kbd>
      )}
    </label>
  )
}

/** 小下拉：圆角药丸，没有标签，用 aria-label 说它是什么 */
export function PillSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="pill-select cursor-pointer rounded-full border border-usu bg-transparent py-1.5 pr-7 pl-3 text-xs text-sumi transition hover:border-hai focus:border-ai focus:outline-none"
    >
      {children}
    </select>
  )
}

/** 三个点的按钮，卡片右上角，指针移上去才显出来（触屏一直显示） */
export function MoreButton({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      aria-label={label}
      aria-expanded={open}
      className={`grid h-7 w-7 place-items-center rounded-full bg-kami/85 text-hai transition hover:bg-kami hover:text-sumi ${
        open ? 'opacity-100' : 'sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
      }`}
    >
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="h-4 w-4">
        <circle cx="5" cy="12" r="1.7" />
        <circle cx="12" cy="12" r="1.7" />
        <circle cx="19" cy="12" r="1.7" />
      </svg>
    </button>
  )
}

/**
 * 卡片上的小菜单。点别处、按 Esc 收起；里面的东西自己画（MenuItem、分隔线、确认删除那一段）。
 */
export function Menu({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    // 晚一拍挂：打开它的那一下点击别算成「点了别处」
    const timer = setTimeout(() => document.addEventListener('mousedown', onDown))
    document.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div
      ref={box}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      className="animate-rise-sm absolute top-11 right-3 z-20 w-44 cursor-default overflow-hidden rounded-[10px] border border-usu bg-kami py-1.5 text-left text-[13px] text-sumi shadow-[0_18px_36px_-18px_rgb(0_0_0/0.35)]"
    >
      {children}
    </div>
  )
}

export function MenuItem({
  onClick,
  danger = false,
  disabled = false,
  children,
}: {
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={`flex w-full items-center justify-between px-3.5 py-1.5 text-left transition hover:bg-usu/55 disabled:text-hai disabled:hover:bg-transparent ${
        danger ? 'text-shu' : ''
      }`}
    >
      {children}
    </button>
  )
}

export function MenuRule() {
  return <div className="mx-3.5 my-1 h-px bg-usu" />
}

/** 分段的小标题：「这周」「2025」，后面一道细线 */
export function SectionRule({ label, count }: { label: string; count?: string }) {
  return (
    <div className="col-span-full mt-6 mb-[-0.25rem] flex items-baseline gap-3.5 first:mt-0">
      <span className="font-mincho text-base tracking-[0.18em] text-hai tabular-nums">{label}</span>
      <span className="h-px flex-1 bg-usu" />
      {count && <span className="text-[11px] tabular-nums text-hai">{count}</span>}
    </div>
  )
}

/** 卡片上「読了」「復習済」那样的朱印 */
export function Seal({ children, size = 'sm', className = '' }: { children: ReactNode; size?: 'sm' | 'lg'; className?: string }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none grid place-items-center rounded-full border-shu text-center font-mincho leading-[1.05] text-shu opacity-80 ${
        size === 'lg' ? 'h-14 w-14 -rotate-[14deg] border-2 text-[0.78rem]' : 'h-8 w-8 -rotate-12 border-[1.5px] text-[0.62rem]'
      } ${className}`}
    >
      {children}
    </span>
  )
}

/** 管理时的「删除」：点一下先问，再点才删 */
export function BulkDelete({ count, onDelete }: { count: number; onDelete: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <button
        onClick={() => setAsking(true)}
        disabled={count === 0}
        className="text-xs text-hai transition hover:text-shu disabled:opacity-30 disabled:hover:text-hai"
      >
        删除
      </button>
    )
  }
  return (
    <span className="flex items-baseline gap-3 text-xs">
      <span className="text-shu">删掉这 {count} 个，找不回来？</span>
      <button
        onClick={() => {
          setAsking(false)
          onDelete()
        }}
        className="rounded-sm bg-shu px-2.5 py-1 text-washi transition hover:opacity-85"
      >
        确认删除
      </button>
      <button onClick={() => setAsking(false)} className="text-hai transition hover:text-sumi">
        不删了
      </button>
    </span>
  )
}

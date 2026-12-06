import { useCallback, useEffect, useState } from 'react'

/**
 * 读书的纸：铺在整个网站底下的那张纸。
 *
 * 和紙是原来的样子（跟着昼夜走）；另外四张各带一个季节的花纹，选了以后登录后的每一页都换成
 * 那张纸的颜色（index.css 里 :root[data-paper=…] 那几组），花纹由 components/PaperLayer 画在字的下面。
 * 夜里浅色的那三张换成夜色版：底是夜间的墨色，花纹还在（夜桜）；雪夜本来就是夜里的纸。
 * 「随四季换纸」开着时不看选的是哪张，按月份挑：春桜、夏青海波、秋紅葉、冬雪夜。
 *
 * 只记在这台设备上（localStorage）：纸是看的人的喜好，不是数据。
 */

export type Paper = 'washi' | 'sakura' | 'seigaiha' | 'momiji' | 'yukiyo'

export const PAPERS: { id: Paper; name: string; season: string }[] = [
  { id: 'washi', name: '和紙', season: '默认' },
  { id: 'sakura', name: '桜', season: '春' },
  { id: 'seigaiha', name: '青海波', season: '夏' },
  { id: 'momiji', name: '紅葉', season: '秋' },
  { id: 'yukiyo', name: '雪夜', season: '冬' },
]

const PAPER_KEY = 'kotoba:paper'
const SEASONAL_KEY = 'kotoba:paper-seasonal'
/** 同一页里别的组件改了纸，用这个事件通知其他用到 usePaper 的地方 */
const CHANGE_EVENT = 'kotoba:paper-change'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // 存不了就只在这次打开里有效
  }
}

function storedPaper(): Paper {
  const value = read(PAPER_KEY)
  return PAPERS.some((p) => p.id === value) ? (value as Paper) : 'washi'
}

/**
 * 这张纸的底色（和 index.css 里那张纸的 --color-washi 一样），给浏览器顶栏用。
 * 夜里浅色的纸铺在墨色上，顶栏也跟着夜色走，返回 null；和紙同理
 */
export function paperColor(paper: Paper, dark: boolean): string | null {
  if (paper === 'yukiyo') return '#1c2433'
  if (dark || paper === 'washi') return null
  return { sakura: '#e5eddc', seigaiha: '#e8eef2', momiji: '#f5eee2' }[paper]
}

/** 月份 → 季节的纸。3–5 月春，6–8 月夏，9–11 月秋，其余冬 */
export function seasonalPaper(date = new Date()): Paper {
  const month = date.getMonth() + 1
  if (month >= 3 && month <= 5) return 'sakura'
  if (month >= 6 && month <= 8) return 'seigaiha'
  if (month >= 9 && month <= 11) return 'momiji'
  return 'yukiyo'
}

export function usePaper() {
  const [chosen, setChosen] = useState<Paper>(storedPaper)
  const [seasonal, setSeasonal] = useState(() => read(SEASONAL_KEY) === '1')

  useEffect(() => {
    const sync = () => {
      setChosen(storedPaper())
      setSeasonal(read(SEASONAL_KEY) === '1')
    }
    window.addEventListener(CHANGE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const choose = useCallback((paper: Paper) => {
    write(PAPER_KEY, paper === 'washi' ? null : paper)
    write(SEASONAL_KEY, null)
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }, [])

  const setSeasonalOn = useCallback((on: boolean) => {
    write(SEASONAL_KEY, on ? '1' : null)
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }, [])

  const paper = seasonal ? seasonalPaper() : chosen
  return { paper, chosen, seasonal, choose, setSeasonal: setSeasonalOn }
}

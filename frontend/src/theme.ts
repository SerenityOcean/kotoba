import { useCallback, useEffect, useState } from 'react'

/**
 * 昼夜。默认跟着系统的深浅色走；手动切过就记在这台设备上。
 * 切回和系统一样的那一边时就把记录删掉 —— 以后系统换了，这里也跟着换。
 *
 * Kotoba 和 self 各记各的（key 不同）：self 是另一个地方，夜色也是另一套。
 */

export type Theme = 'light' | 'dark'

/**
 * Kotoba 记在这个 key 下。public/theme-init.js 在 React 起来之前就读它，
 * 免得夜里先闪一下白 —— 两边改要一起改。
 */
export const KOTOBA_THEME_KEY = 'kotoba:theme'

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

function readStored(key: string): Theme | null {
  try {
    const value = localStorage.getItem(key)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

function writeStored(key: string, value: Theme | null) {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    // 无痕窗口之类存不了，这次会话里照样能切
  }
}

export function useThemeState(key: string) {
  const [stored, setStored] = useState<Theme | null>(() => readStored(key))
  const [system, setSystem] = useState<Theme>(() => (darkQuery().matches ? 'dark' : 'light'))

  useEffect(() => {
    const query = darkQuery()
    const onChange = () => setSystem(query.matches ? 'dark' : 'light')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const theme = stored ?? system
  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    const value = next === system ? null : next
    writeStored(key, value)
    setStored(value)
  }, [key, theme, system])

  return { theme, toggle }
}

/** 纸色：和 index.css 里两套 --color-washi 一样 */
const PAPER: Record<Theme, string> = { light: '#fbfaf8', dark: '#161614' }

/**
 * 手机浏览器顶栏、加到主屏幕后状态栏的颜色（index.html 里那两个 theme-color）。
 * 它们只看系统的深浅色；手动切过昼夜的，两个都改成当前这一边。传 null 还原成各自的系统色。
 * color 是铺着的那张读书的纸的底色（paper.ts 的 paperColor），给了就用它。
 */
export function syncThemeColor(theme: Theme | null, color: string | null = null) {
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    const own: Theme = meta.media.includes('dark') ? 'dark' : 'light'
    meta.content = color ?? PAPER[theme ?? own]
  })
}

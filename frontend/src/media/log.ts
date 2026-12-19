import { useEffect, useState } from 'react'
import { useAuth } from '../auth-context'

/**
 * 多読里每读完、听完、看完一样东西就记一笔，给侧栏的「日本語の地図」和「这一周」用。
 *
 * 记在这台设备上（localStorage，一个账号一份）：文章读完后端也记着，但听力、实物、
 * 自己带进来的视频都还没有后端，先在本机攒着；以后有了接口再一起报上去。
 */

export type Medium = 'read' | 'listen' | 'watch' | 'real'

export const MEDIUM_LABEL: Record<Medium, string> = {
  read: '読む',
  listen: '聴く',
  watch: '観る',
  real: '生の日本語',
}

/**
 * 地图上的十六格。东西自己的题材（文学、会話、告示……）先归到这里的某一格；
 * 归不上的算进最近的那格。顺序就是地图上从左到右、从上到下的顺序：
 * 前两行偏「读」，后两行偏「生活里碰到的」。
 */
export const GENRES = [
  '童話',
  '小説',
  '随筆',
  'ニュース',
  '会話',
  '放送',
  '天気',
  '動画',
  '告示',
  'メニュー',
  'LINE',
  '説明書',
  '広告',
  '書類',
  '詩',
  '解説',
] as const
export type Genre = (typeof GENRES)[number]

/** 地图上那一格下面的一行中文，鼠标停上去看 */
export const GENRE_HINT: Record<Genre, string> = {
  童話: '童话',
  小説: '小说',
  随筆: '随笔、专栏',
  ニュース: '新闻',
  会話: '对话',
  放送: '广播、车内广播',
  天気: '天气预报',
  動画: '视频',
  告示: '告示、通知',
  メニュー: '菜单',
  LINE: '聊天记录',
  説明書: '说明书',
  広告: '广告、传单',
  書類: '表格、公文',
  詩: '诗、歌词',
  解説: '讲解',
}

/** 东西自带的题材 → 地图上的格子 */
export function genreOf(kind: string): Genre {
  if ((GENRES as readonly string[]).includes(kind)) return kind as Genre
  if (/文学|小説|物語/.test(kind)) return '小説'
  if (/童話|昔話|絵本/.test(kind)) return '童話'
  if (/随筆|エッセイ|暮らし|コラム/.test(kind)) return '随筆'
  if (/ニュース|新聞/.test(kind)) return 'ニュース'
  if (/詩|短歌|俳句|歌/.test(kind)) return '詩'
  return '解説'
}

export interface Entry {
  /** 同一样东西只记一次：`read:12`、`listen:konbini` */
  key: string
  medium: Medium
  genre: Genre
  /** 读的是字数，听和看的是秒数，实物是 1 件 */
  amount: number
  at: number
}

const MAX = 2000
const storageKey = (userId: number) => `kotoba:input-log:${userId}`

let listeners: (() => void)[] = []

function load(userId: number): Entry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '[]')
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

/** 记一笔。同一个 key 已经记过就不再记 —— 重读一遍不让地图虚高 */
export function logInput(userId: number | undefined, entry: Omit<Entry, 'at'>) {
  if (userId === undefined) return
  const entries = load(userId)
  if (entries.some((e) => e.key === entry.key)) return
  entries.push({ ...entry, at: Date.now() })
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(entries.slice(-MAX)))
  } catch {
    return
  }
  listeners.forEach((listener) => listener())
}

export function hasLogged(userId: number | undefined, key: string): boolean {
  return userId !== undefined && load(userId).some((e) => e.key === key)
}

/** 眼下这个账号记下的全部，记了新的会重新渲染 */
export function useInputLog(): Entry[] {
  const { user } = useAuth()
  const userId = user?.id
  const [entries, setEntries] = useState<Entry[]>(() => (userId === undefined ? [] : load(userId)))
  useEffect(() => {
    if (userId === undefined) return
    const refresh = () => setEntries(load(userId))
    refresh()
    listeners.push(refresh)
    const onStorage = (e: StorageEvent) => e.key === storageKey(userId) && refresh()
    window.addEventListener('storage', onStorage)
    return () => {
      listeners = listeners.filter((l) => l !== refresh)
      window.removeEventListener('storage', onStorage)
    }
  }, [userId])
  return entries
}

const DAY = 24 * 60 * 60 * 1000

/** 最近 days 天里每一格碰过几次 */
export function genreCounts(entries: Entry[], days = 30): Map<Genre, number> {
  const since = Date.now() - days * DAY
  const counts = new Map<Genre, number>()
  for (const e of entries) if (e.at >= since) counts.set(e.genre, (counts.get(e.genre) ?? 0) + 1)
  return counts
}

/** 这一周（从周一算起）读了多少字、听了几分钟、看了几分钟、碰了几件实物 */
export function weekTotals(entries: Entry[]) {
  const now = new Date()
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime()
  const sum = (medium: Medium) =>
    entries.filter((e) => e.medium === medium && e.at >= monday).reduce((total, e) => total + e.amount, 0)
  return {
    chars: sum('read'),
    listenMinutes: Math.round(sum('listen') / 60),
    watchMinutes: Math.round(sum('watch') / 60),
    things: sum('real'),
  }
}

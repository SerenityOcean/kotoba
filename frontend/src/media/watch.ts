import { useEffect, useState } from 'react'
import { useAuth } from '../auth-context'

/**
 * 観る：自己带进来的视频（或音频）加一份日文字幕。
 *
 * 两种来源：
 * - 这台设备上的文件（动画、日剧、播客的 mp3……）：文件本身不存，每次打开重新选一下，
 *   这里只记文件名和字幕；
 * - YouTube 链接：视频在 YouTube 的播放器里放，这里同样只存字幕。
 *
 * 字幕来自用户自己的 .srt / .vtt 文件。都只存在这台设备上（localStorage，一个账号一份），
 * 不上传 —— 和「我的书」一样，带进来的东西是自己用的。
 */

export interface Cue {
  start: number
  end: number
  text: string
}

export type WatchSource = { type: 'file'; fileName: string } | { type: 'youtube'; videoId: string }

export interface WatchItem {
  id: string
  title: string
  source: WatchSource
  cues: Cue[]
  addedAt: number
  /** 上次看到第几秒 */
  position: number
}

/** 字幕文件一般几十 KB；放太多会撑爆 localStorage，留最近这么多部 */
const MAX_ITEMS = 30
const storageKey = (userId: number) => `kotoba:watch:${userId}`
let listeners: (() => void)[] = []

function load(userId: number): WatchItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId)) ?? '[]')
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

function save(userId: number, items: WatchItem[]) {
  localStorage.setItem(storageKey(userId), JSON.stringify(items.slice(0, MAX_ITEMS)))
  listeners.forEach((listener) => listener())
}

export function addWatchItem(userId: number, item: Omit<WatchItem, 'id' | 'addedAt' | 'position'>): WatchItem {
  const full: WatchItem = { ...item, id: Math.random().toString(36).slice(2, 10), addedAt: Date.now(), position: 0 }
  try {
    save(userId, [full, ...load(userId)])
  } catch {
    throw new Error('这台设备上存不下了：删掉几部旧的再试')
  }
  return full
}

export function removeWatchItem(userId: number, id: string) {
  save(
    userId,
    load(userId).filter((item) => item.id !== id),
  )
}

export function savePosition(userId: number, id: string, position: number) {
  const items = load(userId)
  const item = items.find((i) => i.id === id)
  if (!item || Math.abs(item.position - position) < 2) return
  item.position = position
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(items))
  } catch {
    // 记不下位置不要紧
  }
}

export function findWatchItem(userId: number | undefined, id: string): WatchItem | undefined {
  return userId === undefined ? undefined : load(userId).find((item) => item.id === id)
}

export function useWatchItems(): WatchItem[] {
  const { user } = useAuth()
  const userId = user?.id
  const [items, setItems] = useState<WatchItem[]>(() => (userId === undefined ? [] : load(userId)))
  useEffect(() => {
    if (userId === undefined) return
    const refresh = () => setItems(load(userId))
    refresh()
    listeners.push(refresh)
    return () => {
      listeners = listeners.filter((l) => l !== refresh)
    }
  }, [userId])
  return items
}

/**
 * 刚在「带进来」里选的本机文件：同一次打开里直接放，不用再选一遍。
 * 刷新或者下次再来，文件就得重新选（浏览器不让网页记住本机文件）。
 */
export const pickedFiles = new Map<string, File>()

/** `01:02:03,456`、`02:03.456`、`2:03` 都认，单位秒 */
function seconds(stamp: string): number {
  const parts = stamp.trim().replace(',', '.').split(':').map(Number)
  return parts.reduce((total, part) => total * 60 + part, 0)
}

/**
 * 读 SRT 或 WebVTT。不管样式和位置，只要时间和文字；
 * 一条字幕里的换行并成一行，<i>、{\an8} 这种记号去掉。
 */
export function parseSubtitles(raw: string): Cue[] {
  const cues: Cue[] = []
  const blocks = raw.replace(/\r/g, '').replace(/^\uFEFF/, '').split(/\n{2,}/)
  for (const block of blocks) {
    const lines = block.split('\n')
    const at = lines.findIndex((line) => line.includes('-->'))
    if (at < 0) continue
    const [from, to] = lines[at].split('-->')
    const text = lines
      .slice(at + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\{\\[^}]*\}/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    const start = seconds(from)
    const end = seconds(to.trim().split(/\s/)[0])
    if (text && Number.isFinite(start) && Number.isFinite(end)) cues.push({ start, end, text })
  }
  return cues.sort((a, b) => a.start - b.start)
}

/** youtube.com/watch?v=…、youtu.be/…、/shorts/…、/embed/… 都认 */
export function youtubeId(url: string): string | null {
  const match = url.trim().match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/)
  return match ? match[1] : null
}

/** 字幕一共多少字、多长 */
export function cueStats(cues: Cue[]) {
  return {
    chars: cues.reduce((n, cue) => n + cue.text.length, 0),
    seconds: cues.length ? cues[cues.length - 1].end : 0,
  }
}

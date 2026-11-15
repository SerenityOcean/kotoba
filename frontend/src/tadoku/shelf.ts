import type { TadokuCard } from '../api'

/**
 * 多読列表眼下的样子，放在模块里：点开一篇读完回来，列表还是原来那几页、停在原来的位置，
 * 不用从头加载再往下翻。换了筛选就作废。读的那一页改了「读过」「稍后读」，也改在这里。
 */
export interface Shelf {
  /** 筛选条件拼出来的 key，对不上就不用 */
  key: string
  items: TadokuCard[]
  /** 已经取到第几页（从 0 数） */
  page: number
  hasMore: boolean
  kinds: string[]
  savedCount: number
  scrollY: number
}

let shelf: Shelf | null = null

export function cachedShelf(key: string): Shelf | null {
  return shelf?.key === key ? shelf : null
}

export function keepShelf(next: Shelf) {
  shelf = next
}

/** 读的那一页改了这一篇的状态 */
export function patchShelf(id: number, patch: Partial<Pick<TadokuCard, 'read' | 'saved'>>) {
  if (!shelf) return
  const before = shelf.items.find((item) => item.id === id)
  if (!before) return
  const savedDelta = patch.saved === undefined || patch.saved === before.saved ? 0 : patch.saved ? 1 : -1
  shelf = {
    ...shelf,
    items: shelf.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    savedCount: shelf.savedCount + savedDelta,
  }
}

/** 级别写法：5 → N5 */
export const levelName = (level: number) => `N${level}`

/** 大概读几分钟。学习者读得慢，按一分钟 250 字算 */
export const minutes = (length: number) => Math.max(1, Math.round(length / 250))

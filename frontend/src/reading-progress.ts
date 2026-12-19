import { useEffect } from 'react'

/**
 * 文章读到哪儿：0 到 1，记在这台设备上（按用户分开，同一台电脑换个账号不串）。
 * 文章页边读边写，再打开时回到这里；阅读页拿它画卡片底边的进度线，
 * 最近一篇没读完的放在顶上那条「接着读」里。
 *
 * 不存后端：滚动位置换一台屏幕宽度不一样的设备就对不上了，存了也没用。
 */

/** 读到这儿往后就算读完，不再出现在「接着读」里 */
export const FINISHED = 0.97

/** 不到这儿算刚打开看了一眼，不记 */
const STARTED = 0.03

const positionKey = (userId: number, id: number) => `kotoba:article-pos:${userId}:${id}`
const lastKey = (userId: number) => `kotoba:article-last:${userId}`

/** 「接着读」要显示的那篇 */
export interface LastRead {
  id: number
  title: string
  /** 字数（不算注音），估还剩几分钟用 */
  length: number
  /** 正文开头一句（不带注音），横条上淡淡地显示 */
  excerpt?: string
  position: number
}

export function articlePosition(userId: number | undefined, id: number): number | null {
  if (userId === undefined) return null
  try {
    const value = Number(localStorage.getItem(positionKey(userId, id)))
    return Number.isFinite(value) && value >= STARTED ? Math.min(1, value) : null
  } catch {
    return null
  }
}

/** 最近一篇读了一半的。读完了、没读过的都不算 */
export function lastRead(userId: number | undefined): LastRead | null {
  if (userId === undefined) return null
  try {
    const last = JSON.parse(localStorage.getItem(lastKey(userId)) ?? 'null') as LastRead | null
    if (!last || typeof last.id !== 'number') return null
    const position = articlePosition(userId, last.id)
    return position !== null && position < FINISHED ? { ...last, position } : null
  } catch {
    return null
  }
}

/** 文章删了、打不开了：不要再在顶上请人接着读 */
export function forgetLastRead(userId: number, id: number) {
  try {
    const last = JSON.parse(localStorage.getItem(lastKey(userId)) ?? 'null') as LastRead | null
    if (last?.id === id) localStorage.removeItem(lastKey(userId))
    localStorage.removeItem(positionKey(userId, id))
  } catch {
    // 存不了就算了
  }
}

function save(userId: number, article: Omit<LastRead, 'position'>, position: number) {
  try {
    localStorage.setItem(positionKey(userId, article.id), position.toFixed(3))
    localStorage.setItem(lastKey(userId), JSON.stringify({ ...article, position }))
  } catch {
    // 无痕窗口、存满了：这次不记
  }
}

/** 页面眼下滚到了哪儿，0 到 1 */
function scrolled(): number {
  const max = document.documentElement.scrollHeight - window.innerHeight
  return max <= 0 ? 1 : Math.min(1, Math.max(0, window.scrollY / max))
}

/**
 * 文章页用：打开时回到上次读到的地方，读的时候记下位置。
 * article 还没到是 null；到了以后等排版完一帧再滚过去，不然页面还没那么高。
 */
export function useArticleProgress(userId: number | undefined, article: Omit<LastRead, 'position'> | null) {
  const id = article?.id
  const title = article?.title
  const length = article?.length
  const excerpt = article?.excerpt

  useEffect(() => {
    if (userId === undefined || id === undefined || title === undefined || length === undefined) return
    const saved = articlePosition(userId, id)
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (saved !== null && saved < FINISHED) {
          const max = document.documentElement.scrollHeight - window.innerHeight
          window.scrollTo(0, saved * max)
        }
      })
    })

    // 滚动时最多一秒写一次：滚动事件一秒几十个，不必每个都写盘
    let timer = 0
    const onScroll = () => {
      if (timer) return
      timer = window.setTimeout(() => {
        timer = 0
        const position = scrolled()
        if (position >= STARTED) save(userId, { id, title, length, excerpt }, position)
      }, 1000)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      window.removeEventListener('scroll', onScroll)
    }
  }, [userId, id, title, length, excerpt])
}

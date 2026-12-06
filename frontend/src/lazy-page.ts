import { lazy } from 'react'
import type { ComponentType } from 'react'

/** 上一次因为分包拿不到而整页刷新的时间，记在这个标签页里 */
const RELOADED_AT = 'kotoba:chunk-reload'
/** 这么久之内刷过一次还拿不到，就不是发版的事了 */
const RELOAD_GAP_MS = 30_000

/**
 * 按需加载的一页：主包里只留页头、登录态和首屏那两页，别的页面点到了才下载。
 * 服务器在新加坡，主包越小，第一次打开越快。
 *
 * 发版时 rsync --delete 会删掉旧的分包，开着的旧页面再去拿就是 404。这时整页刷新一次，
 * 拿到新的 index.html 和新的分包。30 秒内已经刷过一次还拿不到，就是真出错了（断网之类）：
 * 交给 ErrorBoundary 显示「这一页出错了」，别一直刷下去。
 */
// oxlint-disable-next-line typescript/no-explicit-any -- 和 React.lazy 自己的签名一样：页面的 props 各不相同
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() =>
    load().catch((error: unknown) => {
      if (reloadOnce()) {
        // 页面马上就刷新了，这次加载永远不用完成
        return new Promise<never>(() => {})
      }
      throw error
    }),
  )
}

function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0)
    if (Date.now() - last < RELOAD_GAP_MS) return false
    sessionStorage.setItem(RELOADED_AT, String(Date.now()))
  } catch {
    // 存不了就记不住刷没刷过，宁可不刷，免得来回刷
    return false
  }
  window.location.reload()
  return true
}

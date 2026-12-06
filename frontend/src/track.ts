import { apiFetch } from './api'

/**
 * 访问统计：告诉后端「谁看了哪页、做了什么」。自己记（POST /api/track），不接外面的统计脚本 ——
 * 页面的 CSP 只准连自己。主人在 /stats 看汇总。
 *
 * 加新事件：这里加一个名字，后端 SiteStatsService.NAMES 里也加，不认识的名字后端不记。
 */
export type TrackEvent =
  | 'pageview'
  /** 展示页上点了「用演示账号看看」并且进去了 */
  | 'demo_enter'
  | 'signup'
  | 'login'
  /** 拆解、翻译、提问各算一次（发出去就算，不管模型答没答上） */
  | 'analyze'
  | 'translate'
  | 'ask'

const VISITOR_KEY = 'kotoba.visitor'

/** localStorage 用不了（隐私模式、被禁）时，这次打开页面期间用同一个 */
let fallbackVisitor: string | null = null

/**
 * 随机的一串，只用来数「几个人来过」：和账号无关，后端也不存 IP。
 * 清掉浏览器数据就换一个，那样会被数成两个人，无所谓。
 */
function visitorId(): string {
  try {
    const saved = localStorage.getItem(VISITOR_KEY)
    if (saved) return saved
    const fresh = newId()
    localStorage.setItem(VISITOR_KEY, fresh)
    return fresh
  } catch {
    fallbackVisitor ??= newId()
    return fallbackVisitor
  }
}

function newId(): string {
  // randomUUID 只在 https 和 localhost 下有
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** 从哪儿来的只在进站的头一条上带，后面站内翻页不再带 */
let referrerSent = false

/**
 * 记一条。发不出去、后端不收都不出声 —— 统计坏了不该让页面多出一条报错。
 * path 不带查询串（重置密码的链接把令牌放在那儿）。
 */
export function track(name: TrackEvent, path: string = window.location.pathname): void {
  const referrer = referrerSent ? null : document.referrer || null
  referrerSent = true
  apiFetch('/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, path, visitor: visitorId(), referrer }),
    // 点了链接马上离开页面时，这条也发得完
    keepalive: true,
  }).catch(() => {})
}

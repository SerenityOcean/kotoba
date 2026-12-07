import { useEffect, useLayoutEffect } from 'react'

/**
 * 浏览器标签页上的标题。以前一直是「Kotoba」：开着好几个标签页分不出哪个是哪个，
 * 历史记录、书签里也全是同一个名字。
 *
 * 两层：页头按路径给每一块一个名字（阅读、应试……），读到具体哪篇的页面再换成那篇的题目。
 * 页头用 useLayoutEffect、页面用 useEffect —— 同一次渲染里 layout effect 全部先于普通 effect，
 * 所以页面给的题目总是后写、不会被页头盖掉；换页时页头先改回这一块的名字，不会残留上一篇的题目。
 */

const SITE = '言葉'

/** 没登录时的首页（展示页）用的完整标题 */
export const LANDING_TITLE = '言葉 Kotoba · 以阅读为中心的日语学习'

const SECTIONS: [RegExp, string][] = [
  [/^\/review/, '复习'],
  [/^\/reading/, '阅读'],
  [/^\/exam/, '应试'],
  [/^\/tadoku/, '多読'],
  [/^\/dict/, '辞書'],
  [/^\/analyze/, '拆解'],
  [/^\/cards/, '卡片'],
  [/^\/higan/, '彼岸'],
  [/^\/library/, '资料'],
  [/^\/account/, '账号'],
  [/^\/stats/, '访问统计'],
  [/^\/forgot-password/, '找回密码'],
  [/^\/reset-password/, '重置密码'],
  [/^\/verify-email/, '验证邮箱'],
]

export function sectionTitle(pathname: string, search: string, signedIn: boolean): string {
  if (pathname === '/') return signedIn ? withSite('首页') : LANDING_TITLE
  if (pathname === '/login') return withSite(new URLSearchParams(search).get('mode') === 'register' ? '注册' : '登录')
  const section = SECTIONS.find(([pattern]) => pattern.test(pathname))
  return section ? withSite(section[1]) : SITE
}

function withSite(title: string): string {
  return `${title} · ${SITE}`
}

/**
 * 页头用：每换一页先定下这一块的名字。依赖里带上路径：从一篇文章回到列表，
 * 这一块的名字没变（都是「阅读」），也得把那篇的题目换回来
 */
export function useSectionTitle(title: string, pathname: string) {
  useLayoutEffect(() => {
    document.title = title
  }, [title, pathname])
}

/** 页面用：数据回来以后换成具体那篇的题目。没有（还在加载）就不动 */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = withSite(title)
  }, [title])
}

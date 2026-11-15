import type { ReactNode } from 'react'
import { isEasy } from '../furigana'
import { RUBY } from '../reading'

/**
 * 把 `諦[あきら]める` 这种记法渲染成真正的振り仮名 —— 假名排在汉字上方，
 * 而不是挤在括号里。记法沿用 Anki 自己的方括号写法，手动建卡也能用。
 *
 * 底字只认汉字：`これは諦[あきら]める` 里只有「諦」会被注音，
 * 前面的假名不会被卷进去。
 */
export default function Furigana({ text }: { text: string }) {
  if (!text.includes('[')) {
    return <>{text}</>
  }

  const parts: ReactNode[] = []
  let cursor = 0

  for (const match of text.matchAll(RUBY)) {
    const [whole, base, reading] = match
    const start = match.index

    if (start > cursor) {
      parts.push(text.slice(cursor, start))
    }
    parts.push(
      // data-easy：底字都是初级汉字。「只注难字」那一档靠它把读音藏起来（见 furigana.ts）
      <ruby key={start} data-easy={isEasy(base) ? '' : undefined}>
        {base}
        <rt>{reading}</rt>
      </ruby>,
    )
    cursor = start + whole.length
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor))
  }

  return <>{parts}</>
}

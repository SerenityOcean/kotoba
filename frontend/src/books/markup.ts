/**
 * 书里的文字换成全站的正文记法：一段一行，振り仮名写成方括号（諦[あきら]める，见 reading.ts 的 RUBY）。
 *
 * 只取文字，书里的 HTML 一个标签也不往页面上放 —— 从别处来的 HTML 放进页面就是给脚本开门。
 * DOMParser 解析出来的文档不执行脚本、不加载图片，只拿来读。
 */

/** 能当振り仮名底字的：和 RUBY 的规则一样，只认汉字 */
const KANJI_ONLY = /^[一-鿿々〆ヶ]+$/
const ENDS_WITH_KANJI = /[一-鿿々〆ヶ]$/

/**
 * 记法里方括号有意思，原文自带的方括号换成全角的，免得「注[1]」被当成注音
 */
export function escapeBrackets(text: string): string {
  return text.replace(/\[/g, '［').replace(/\]/g, '］')
}

/**
 * 一个注音。底字不全是汉字（「お母」「ＡＢＣ」）就不注 —— 记法只认汉字底字，硬注会挪到别的字上。
 */
export function annotate(base: string, reading: string): string {
  const b = escapeBrackets(base.replace(/\s+/g, ''))
  const r = reading.replace(/[\s[\]]+/g, '')
  return r !== '' && KANJI_ONLY.test(b) ? `${b}[${r}]` : b
}

/**
 * 把注音接在 out 后面。out 末尾刚好也是汉字（「日本」后面跟着带注音的「語」）时，
 * 中间垫一个零宽空格：不然记法会把「日本語」整个当底字，读音挂错。
 */
export function appendRuby(out: string, ruby: string): string {
  return ENDS_WITH_KANJI.test(out) && /^[一-鿿々〆ヶ]/.test(ruby) && ruby.includes('[') ? `${out}​${ruby}` : out + ruby
}

const BLOCK = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'dd', 'div', 'dl', 'dt', 'figcaption', 'figure',
  'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre',
  'section', 'table', 'tr', 'ul',
])

/** 这些里面没有正文 */
const SKIP = new Set(['head', 'script', 'style', 'noscript', 'template', 'svg', 'math', 'rt', 'rp', 'rtc', 'iframe', 'object', 'video', 'audio'])

/** <ruby> 里的底字和读音配成对；一个 ruby 里可以有好几对（日<rt>に</rt>本<rt>ほん</rt>） */
function rubyText(ruby: Element): string {
  let out = ''
  let base = ''
  for (const child of ruby.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      base += child.nodeValue ?? ''
      continue
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue
    const tag = (child as Element).localName.toLowerCase()
    if (tag === 'rt') {
      out = appendRuby(out, annotate(base, child.textContent ?? ''))
      base = ''
    } else if (tag !== 'rp' && tag !== 'rtc') {
      // <rb> 和别的包着底字的标签
      base += plainText(child as Element)
    }
  }
  return out + escapeBrackets(base.replace(/\s+/g, ''))
}

/** 一个元素里的纯文字，去掉读音 */
function plainText(element: Element): string {
  const clone = element.cloneNode(true) as Element
  clone.querySelectorAll('rt, rp, rtc').forEach((node) => node.remove())
  return clone.textContent ?? ''
}

/**
 * 一棵 DOM 的正文：块级元素各占一行，<br> 换行，<ruby> 变成方括号注音。
 * 排版用的空白（缩进、标签之间的换行）收成一个空格；全角空格（段首缩进）留着。
 */
export function domToText(root: Node): string {
  let out = ''
  const newline = () => {
    if (out !== '' && !out.endsWith('\n')) out += '\n'
  }

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += escapeBrackets((node.nodeValue ?? '').replace(/[\t\n\r ]+/g, ' '))
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const element = node as Element
    const tag = element.localName.toLowerCase()
    if (SKIP.has(tag)) return
    if (tag === 'ruby') {
      out = appendRuby(out, rubyText(element))
      return
    }
    if (tag === 'br') {
      out += '\n'
      return
    }
    if (tag === 'img') {
      // 插图不搬，但图本身是一个字的（外字，印不出来的字做成了图）就用它的替代文字
      const alt = element.getAttribute('alt')?.trim()
      if (alt && ([...alt].length === 1 || /gaiji/i.test(element.getAttribute('class') ?? ''))) out += escapeBrackets(alt)
      return
    }
    const block = BLOCK.has(tag)
    if (block) newline()
    // 表格的格子之间隔一个空格
    if (tag === 'td' || tag === 'th') out += ' '
    for (const child of element.childNodes) walk(child)
    if (block) newline()
  }

  walk(root)
  return tidy(out)
}

/** 每行去掉头尾的半角空格，空行最多留一行，整篇去掉头尾的空行 */
export function tidy(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/^ +| +$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** 去掉注音和零宽空格以后的字数 */
export function plainLength(text: string): number {
  return text.replace(/\[[^[\]]*\]/g, '').replace(/[\s​]/g, '').length
}

/** XML（EPUB 里的 OPF、XHTML）解析失败就当 HTML 再解析一次：有的书 XHTML 写得不严 */
export function parseMarkup(source: string, type: DOMParserSupportedType): Document {
  const parser = new DOMParser()
  if (type !== 'text/html') {
    const doc = parser.parseFromString(source, type)
    if (!doc.querySelector('parsererror')) return doc
  }
  return parser.parseFromString(source, 'text/html')
}

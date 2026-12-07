import JSZip from 'jszip'
import { annotate, appendRuby, domToText, escapeBrackets, parseMarkup, tidy } from './markup'
import { BookError, baseName, numbered } from './parse'
import type { ParsedBook, ParsedChapter } from './parse'

/**
 * 纯文字的书：TXT、青空文庫（TXT 和它打包下载的 ZIP）、HTML。
 *
 * 青空文庫的 TXT 是 Shift_JIS，注音写成「東京《とうきょう》」「｜東京駅《とうきょうえき》」，
 * 编辑注释写在［＃…］里；开头是题目、作者和一段记号说明，结尾从「底本：」起是出处。
 */

/** 先按 UTF-8 读，不是 UTF-8 就按 Shift_JIS（青空文庫和老的日文 TXT 都是） */
function decode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  for (const encoding of ['utf-8', 'shift_jis', 'euc-jp']) {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/^﻿/, '')
    } catch {
      // 换下一种
    }
  }
  return new TextDecoder('utf-8').decode(bytes)
}

export async function parseTxt(file: File): Promise<ParsedBook> {
  return fromText(decode(await file.arrayBuffer()), file.name)
}

/** 青空文庫下载下来是 ZIP，里面一个 TXT */
export async function parseZip(file: File): Promise<ParsedBook> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new BookError('这个 ZIP 打不开，文件可能坏了')
  }
  const txt = Object.values(zip.files).find((entry) => !entry.dir && /\.txt$/i.test(entry.name))
  if (!txt) throw new BookError('ZIP 里没有 TXT。青空文庫的书请下载「テキストファイル(ルビあり)」那个 ZIP')
  return fromText(decode(await txt.async('arraybuffer')), txt.name.split('/').pop() ?? file.name)
}

export async function parseHtml(file: File): Promise<ParsedBook> {
  const doc = parseMarkup(decode(await file.arrayBuffer()), 'text/html')
  const title = doc.querySelector('h1.title, title')?.textContent?.trim() || baseName(file.name)
  const author = doc.querySelector('h2.author')?.textContent?.trim() || null
  // 青空文庫的 HTML：正文在 .main_text 里，前后的书目信息不要
  const main = doc.querySelector('.main_text') ?? doc.body
  return { title, author, format: 'html', chapters: byHeadings(domToText(main), title) }
}

function fromText(source: string, fileName: string): ParsedBook {
  const text = source.replace(/\r\n?/g, '\n')
  const aozora = /《[^》\n]+》/.test(text) || text.includes('［＃')
  if (!aozora) {
    const body = tidy(escapeBrackets(text))
    return { title: baseName(fileName), author: null, format: 'txt', chapters: byHeadings(body, baseName(fileName)) }
  }
  return aozoraBook(text, fileName)
}

function aozoraBook(text: string, fileName: string): ParsedBook {
  let lines = text.split('\n')

  // 结尾的出处
  const colophon = lines.findIndex((line) => line.startsWith('底本：'))
  if (colophon > 0) lines = lines.slice(0, colophon)

  // 开头：题目、作者，然后一段被横线夹着的记号说明
  const title = lines[0]?.trim() || baseName(fileName)
  const author = lines[1]?.trim() || null
  const rules = lines.map((line, i) => (/^-{10,}/.test(line) ? i : -1)).filter((i) => i >= 0)
  let start = 2
  if (rules.length >= 2 && rules[0] < 30) start = rules[1] + 1
  lines = lines.slice(start)

  const chapters: ParsedChapter[] = []
  let current: ParsedChapter | null = null
  for (const raw of lines) {
    const heading = headingOf(raw)
    const line = aozoraLine(raw)
    if (heading !== null) {
      if (current && current.text.trim() !== '') chapters.push(current)
      current = { title: heading, text: '' }
    }
    if (!current) current = { title: numbered(0), text: '' }
    current.text += (current.text === '' ? '' : '\n') + line
  }
  if (current && current.text.trim() !== '') chapters.push(current)

  return {
    title: aozoraLine(title),
    author: author && aozoraLine(author),
    format: 'txt',
    chapters: chapters.map((chapter) => ({ title: chapter.title, text: tidy(chapter.text) })),
  }
}

/** 青空文庫标的见出し：「第一章［＃「第一章」は大見出し］」，或者夹在［＃大見出し］…［＃大見出し終わり］里 */
function headingOf(line: string): string | null {
  const named = line.match(/［＃「(.+?)」は(?:大|中)見出し］/)
  if (named) return stripRuby(named[1])
  const wrapped = line.match(/［＃(?:ここから)?(?:大|中)見出し］(.+?)［＃(?:大|中)見出し終わり］/)
  return wrapped ? stripRuby(aozoraLine(wrapped[1]).replace(/\[[^\]]*\]/g, '')) : null
}

function stripRuby(text: string): string {
  return text.replace(/《[^》]*》/g, '').replace(/[｜|]/g, '').trim()
}

/**
 * 一行青空文庫的记法换成正文记法：注音换成方括号，编辑注释、外字记号去掉。
 * 「※［＃…］」是印不出来的字，原文里就是个缺口，只好去掉。
 */
function aozoraLine(line: string): string {
  let text = escapeBrackets(line)
    .replace(/※［＃[^］]*］/g, '')
    .replace(/［＃[^］]*］/g, '')
    .replace(/〔|〕/g, '')

  let out = ''
  // ｜底字《读音》或者 汉字《读音》
  const pattern = /｜([^｜《]+)《([^》]+)》|([一-鿿々〆ヶ]+)《([^》]+)》|《[^》]*》/g
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    out += text.slice(cursor, match.index)
    if (match[1] !== undefined) out = appendRuby(out, annotate(match[1], match[2]))
    else if (match[3] !== undefined) out = appendRuby(out, annotate(match[3], match[4]))
    cursor = match.index + match[0].length
  }
  text = out + text.slice(cursor)
  return text.replace(/｜/g, '')
}

/**
 * 没有标出章节的 TXT、HTML：认「第一章」「第3話」「プロローグ」这样单独一行的标题；
 * 一个也没有就整本一节（太长的 parse.ts 会再拆）
 */
function byHeadings(text: string, title: string): ParsedChapter[] {
  const heading = /^\s*(?:第[一二三四五六七八九十百千〇零\d０-９]+[章話回部編節幕]|プロローグ|エピローグ|序章|終章|序|あとがき)(?:[\s　].{0,30})?$/
  const chapters: ParsedChapter[] = []
  let current: ParsedChapter = { title, text: '' }
  for (const line of text.split('\n')) {
    if (heading.test(line) && line.trim().length <= 40) {
      if (current.text.trim() !== '') chapters.push(current)
      current = { title: line.trim().replace(/\[[^\]]*\]/g, ''), text: '' }
    }
    current.text += (current.text === '' ? '' : '\n') + line
  }
  if (current.text.trim() !== '') chapters.push(current)
  return chapters.map((chapter) => ({ ...chapter, text: tidy(chapter.text) }))
}

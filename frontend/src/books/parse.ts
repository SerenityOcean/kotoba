import { plainLength } from './markup'
import type { BookFormat, BookMeta, BookTint } from './store'

/**
 * 读一个文件，拆成一章一章的正文。EPUB、PDF、TXT（含青空文庫的注音记法）、青空文庫的 ZIP、HTML。
 * 全在浏览器里做：原文件不出这台设备，传到账号里的只有解析出来的正文。各格式的解析器按需加载，不导书的人不用下载它们。
 */

export interface ParsedChapter {
  title: string
  text: string
}

export interface ParsedBook {
  title: string
  author: string | null
  format: BookFormat
  chapters: ParsedChapter[]
}

/** 读不了的原因，写给人看的 */
export class BookError extends Error {}

/** 读到哪了：PDF 是第几页，EPUB 是第几个文件 */
export type Progress = (done: number, total: number) => void

/** 能导的文件，给 <input accept> 用 */
export const ACCEPT = '.epub,.pdf,.txt,.zip,.html,.htm,.xhtml,application/epub+zip,application/pdf,text/plain'

/** 太大的文件浏览器读起来吃力 */
export const MAX_BYTES = 200 * 1024 * 1024

/** 一章最多这么多字，再长就拆成几节：一页里放太多振り仮名，手机上滚起来会卡 */
const CHAPTER_MAX = 12_000

export async function parseBook(file: File, onProgress: Progress): Promise<ParsedBook> {
  if (file.size > MAX_BYTES) throw new BookError('文件太大了（超过 200 MB）')
  const name = file.name.toLowerCase()
  const ext = name.slice(name.lastIndexOf('.') + 1)
  let book: ParsedBook
  if (ext === 'epub' || file.type === 'application/epub+zip') {
    book = await (await import('./epub')).parseEpub(file, onProgress)
  } else if (ext === 'pdf' || file.type === 'application/pdf') {
    book = await (await import('./pdf')).parsePdf(file, onProgress)
  } else if (ext === 'zip') {
    book = await (await import('./plain')).parseZip(file)
  } else if (ext === 'html' || ext === 'htm' || ext === 'xhtml') {
    book = await (await import('./plain')).parseHtml(file)
  } else if (ext === 'txt' || file.type.startsWith('text/')) {
    book = await (await import('./plain')).parseTxt(file)
  } else {
    throw new BookError('这种文件读不了。能导的是 EPUB、PDF、TXT，还有青空文庫的 ZIP')
  }

  const chapters = splitLong(book.chapters.filter((chapter) => plainLength(chapter.text) > 0))
  const total = chapters.reduce((sum, chapter) => sum + plainLength(chapter.text), 0)
  if (total < 20) {
    throw new BookError(
      book.format === 'pdf'
        ? '这个 PDF 里没有文字层（多半是扫描的图片），读不出字来'
        : '这本书里几乎没有文字（漫画、图片版的书读不了）',
    )
  }
  return { ...book, chapters }
}

/** 太长的章在段落之间拆开：「第一章（2）」 */
function splitLong(chapters: ParsedChapter[]): ParsedChapter[] {
  return chapters.flatMap((chapter) => {
    if (plainLength(chapter.text) <= CHAPTER_MAX) return [chapter]
    const parts: string[] = []
    let current = ''
    for (const line of chapter.text.split('\n')) {
      if (current !== '' && plainLength(current) + plainLength(line) > CHAPTER_MAX) {
        parts.push(current)
        current = ''
      }
      current += (current === '' ? '' : '\n') + line
    }
    if (current.trim() !== '') parts.push(current)
    return parts.map((text, i) => ({ title: `${chapter.title}（${i + 1}）`, text: text.trim() }))
  })
}

/** 没有章名时，按书里的位置起一个 */
export function numbered(index: number): string {
  return `第 ${index + 1} 节`
}

const TINTS: BookTint[] = ['sakura', 'take', 'ai', 'kin']

/** 封面颜色按书名定：同一本书每次导进来都是同一个颜色 */
function tintOf(title: string): BookTint {
  let hash = 0
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return TINTS[hash % TINTS.length]
}

export function toMeta(book: ParsedBook, file: File): BookMeta {
  const id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const chapters = book.chapters.map((chapter) => ({ title: chapter.title, length: plainLength(chapter.text) }))
  return {
    id,
    title: book.title,
    author: book.author,
    format: book.format,
    fileName: file.name,
    size: file.size,
    addedAt: Date.now(),
    openedAt: null,
    length: chapters.reduce((sum, chapter) => sum + chapter.length, 0),
    chapters,
    position: { chapter: 0, ratio: 0 },
    finishedAt: null,
    tint: tintOf(book.title),
    ruby: book.chapters.some((chapter) => /[一-鿿々〆ヶ]\[[^[\]]+\]/.test(chapter.text)),
  }
}

/** 文件名去掉扩展名，当书名用 */
export function baseName(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return (dot > 0 ? fileName.slice(0, dot) : fileName).trim() || '无题'
}

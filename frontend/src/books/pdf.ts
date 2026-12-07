import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { escapeBrackets, tidy } from './markup'
import { BookError, baseName } from './parse'
import type { ParsedBook, ParsedChapter, Progress } from './parse'

/**
 * PDF：用 pdf.js 一页一页取文字层。扫描的 PDF 没有文字层，parse.ts 会说读不了。
 *
 * PDF 里存的是排好的一行一行，不是段落：同一段里的换行要接回去，不然一句话断成几截，
 * 选中拆解时也只拿得到半句。句号、引号收尾，或者下一行以全角空格、「开头，才算换段。
 *
 * 用 legacy 版：老一点的 iPhone、Safari 也能跑。日文字体常用 Adobe 的 CMap，
 * 那些文件在 /pdfjs/cmaps/（vite.config.ts 从 pdfjs-dist 里拷过去）。
 */
// worker 用 new Worker(new URL(...)) 的写法交给 Vite 打包：出来的是 .js 文件。
// 直接引 .mjs 的话，nginx 按 application/octet-stream 发，带着 nosniff，浏览器不肯当脚本跑
pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url), {
  type: 'module',
})

/** 一节大概这么多字：没有书签（目录）的 PDF 按页凑 */
const SECTION = 8_000

export async function parsePdf(file: File, onProgress: Progress): Promise<ParsedBook> {
  const data = new Uint8Array(await file.arrayBuffer())
  let doc: PDFDocumentProxy
  try {
    doc = await pdfjs.getDocument({
      data,
      cMapUrl: new URL('/pdfjs/cmaps/', location.href).href,
      cMapPacked: true,
      useWasm: false,
      disableFontFace: true,
      useSystemFonts: false,
    }).promise
  } catch (e) {
    if (e instanceof Error && e.name === 'PasswordException') throw new BookError('这个 PDF 有密码，读不了')
    throw new BookError('这个 PDF 打不开，文件可能坏了')
  }

  try {
    const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined
    const pages: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      onProgress(n - 1, doc.numPages)
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      let raw = ''
      for (const item of content.items) {
        if (!('str' in item)) continue
        raw += item.str
        if (item.hasEOL) raw += '\n'
      }
      pages.push(joinLines(raw.split('\n')))
      page.cleanup()
    }
    onProgress(doc.numPages, doc.numPages)

    const marks = await bookmarks(doc)
    const chapters = marks.length >= 2 ? byBookmarks(pages, marks) : byLength(pages)
    return {
      title: info?.Title?.trim() || baseName(file.name),
      author: info?.Author?.trim() || null,
      format: 'pdf',
      chapters,
    }
  } finally {
    void doc.destroy()
  }
}

/** 一页的行接成段落 */
function joinLines(lines: string[]): string {
  let out = ''
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')
    // 只有页码的一行不要
    if (line.trim() === '' || /^\s*[-–—]?\s*[\d０-９]+\s*[-–—]?\s*$/.test(line)) {
      if (out !== '' && !out.endsWith('\n')) out += '\n'
      continue
    }
    if (out === '' || out.endsWith('\n')) {
      out += line
    } else if (/[。．！？!?」』）)]$/.test(out) || /^[　「『（(]/.test(line)) {
      out += `\n${line}`
    } else {
      // 英文的两行之间补个空格，日文直接接上
      out += /[A-Za-z0-9,;]$/.test(out) && /^[A-Za-z0-9]/.test(line) ? ` ${line}` : line
    }
  }
  return tidy(escapeBrackets(out))
}

interface Mark {
  /** 从 0 数的页 */
  page: number
  title: string
}

/** 顶层书签：哪一章从哪一页开始 */
async function bookmarks(doc: PDFDocumentProxy): Promise<Mark[]> {
  try {
    const outline = (await doc.getOutline()) ?? []
    const marks: Mark[] = []
    for (const item of outline) {
      const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest
      const ref = dest?.[0]
      if (ref === undefined || ref === null) continue
      const page = typeof ref === 'number' ? ref : await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0])
      if (item.title?.trim()) marks.push({ page, title: item.title.trim() })
    }
    return marks.sort((a, b) => a.page - b.page)
  } catch {
    return []
  }
}

function byBookmarks(pages: string[], marks: Mark[]): ParsedChapter[] {
  const chapters: ParsedChapter[] = []
  // 第一个书签之前的页（封面、前言）单独一节
  if (marks[0].page > 0) chapters.push({ title: '卷首', text: pages.slice(0, marks[0].page).join('\n') })
  marks.forEach((mark, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].page : pages.length
    chapters.push({ title: mark.title, text: pages.slice(mark.page, Math.max(end, mark.page + 1)).join('\n') })
  })
  return chapters.filter((chapter) => chapter.text.trim() !== '')
}

/** 没有书签：按页凑够字数就是一节，章名写页码 */
function byLength(pages: string[]): ParsedChapter[] {
  const chapters: ParsedChapter[] = []
  let from = 0
  let text = ''
  pages.forEach((page, i) => {
    text += (text === '' ? '' : '\n') + page
    if (text.length >= SECTION || i === pages.length - 1) {
      chapters.push({ title: from === i ? `第 ${from + 1} 页` : `第 ${from + 1}–${i + 1} 页`, text })
      from = i + 1
      text = ''
    }
  })
  return chapters
}

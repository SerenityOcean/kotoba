import JSZip from 'jszip'
import { domToText, parseMarkup } from './markup'
import { BookError, baseName, numbered } from './parse'
import type { ParsedBook, ParsedChapter, Progress } from './parse'

/**
 * EPUB：一个 ZIP。META-INF/container.xml 指向 OPF，OPF 里的 spine 是阅读顺序，
 * 目录（EPUB 3 的 nav、EPUB 2 的 NCX）给章名。
 *
 * 一章常被拆成好几个文件（p-001.xhtml、p-002.xhtml……），目录只指向第一个 ——
 * 目录里没有的文件接在上一章后面。整本书没有目录时，每个文件各算一节。
 */
export async function parseEpub(file: File, onProgress: Progress): Promise<ParsedBook> {
  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch {
    throw new BookError('这个 EPUB 打不开，文件可能坏了')
  }

  await refuseDrm(zip)

  const container = await read(zip, 'META-INF/container.xml')
  const opfPath = parseMarkup(container, 'application/xml').querySelector('rootfile')?.getAttribute('full-path')
  if (!opfPath) throw new BookError('这个 EPUB 缺了目录文件，读不了')
  const opf = parseMarkup(await read(zip, opfPath), 'application/xml')
  const dir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : ''

  const title = textOf(opf, 'title') || baseName(file.name)
  const author = textOf(opf, 'creator') || null

  const manifest = new Map<string, { path: string; type: string; properties: string }>()
  for (const item of opf.getElementsByTagNameNS('*', 'item')) {
    const id = item.getAttribute('id')
    const href = item.getAttribute('href')
    if (!id || !href) continue
    manifest.set(id, {
      path: resolve(dir, href),
      type: item.getAttribute('media-type') ?? '',
      properties: item.getAttribute('properties') ?? '',
    })
  }

  const spine = opf.getElementsByTagNameNS('*', 'spine')[0]
  const order = [...opf.getElementsByTagNameNS('*', 'itemref')]
    .filter((ref) => ref.getAttribute('linear') !== 'no')
    .map((ref) => manifest.get(ref.getAttribute('idref') ?? ''))
    .filter((item): item is { path: string; type: string; properties: string } => !!item && /html|xml/.test(item.type))

  const toc = await tableOfContents(zip, manifest, spine?.getAttribute('toc') ?? null)

  const chapters: ParsedChapter[] = []
  for (const [i, item] of order.entries()) {
    onProgress(i, order.length)
    const source = await zip.file(item.path)?.async('string')
    if (source === undefined) continue
    const doc = parseMarkup(source, item.type.includes('xhtml') ? 'application/xhtml+xml' : 'text/html')
    const body = doc.body ?? doc.documentElement
    const text = domToText(body)
    const named = toc.get(item.path)
    if (named !== undefined || toc.size === 0 || chapters.length === 0) {
      const heading = body.querySelector('h1, h2, h3')?.textContent?.trim()
      chapters.push({ title: named || heading || numbered(chapters.length), text })
    } else {
      const last = chapters[chapters.length - 1]
      last.text = text === '' ? last.text : `${last.text}\n${text}`
    }
  }
  onProgress(order.length, order.length)

  return { title, author, format: 'epub', chapters }
}

/**
 * 有 DRM 的书（文件是加密的）读不出字。encryption.xml 里只加密了字体的不算：
 * 那是 EPUB 规范里的字体混淆，正文是明文
 */
async function refuseDrm(zip: JSZip) {
  const encryption = zip.file('META-INF/encryption.xml')
  if (!encryption) return
  const xml = await encryption.async('string')
  const uris = [...xml.matchAll(/URI="([^"]+)"/g)].map((m) => m[1])
  if (uris.some((uri) => !/\.(otf|ttf|woff2?)$/i.test(uri))) {
    throw new BookError('这本书有版权保护（DRM），读不出文字。只能导没加密的 EPUB')
  }
}

/** 目录：文件路径 → 章名 */
async function tableOfContents(
  zip: JSZip,
  manifest: Map<string, { path: string; type: string; properties: string }>,
  ncxId: string | null,
): Promise<Map<string, string>> {
  const toc = new Map<string, string>()
  const add = (base: string, href: string | null, label: string | null | undefined) => {
    const name = label?.replace(/\s+/g, ' ').trim()
    if (!href || !name) return
    const path = resolve(base, href.split('#')[0])
    if (!toc.has(path)) toc.set(path, name)
  }

  // EPUB 3：nav 文档里 epub:type="toc" 的那一个
  const nav = [...manifest.values()].find((item) => item.properties.split(/\s+/).includes('nav'))
  if (nav) {
    const source = await zip.file(nav.path)?.async('string')
    if (source) {
      const doc = parseMarkup(source, 'application/xhtml+xml')
      const navs = [...doc.getElementsByTagName('nav')]
      const tocNav = navs.find((n) => (n.getAttribute('epub:type') ?? n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') ?? '').includes('toc')) ?? navs[0]
      const base = nav.path.slice(0, nav.path.lastIndexOf('/') + 1)
      tocNav?.querySelectorAll('a').forEach((a) => add(base, a.getAttribute('href'), a.textContent))
    }
  }

  // EPUB 2：NCX
  if (toc.size === 0) {
    const ncx = (ncxId ? manifest.get(ncxId) : undefined) ?? [...manifest.values()].find((item) => item.type === 'application/x-dtbncx+xml')
    const source = ncx ? await zip.file(ncx.path)?.async('string') : undefined
    if (ncx && source) {
      const doc = parseMarkup(source, 'application/xml')
      const base = ncx.path.slice(0, ncx.path.lastIndexOf('/') + 1)
      for (const point of doc.getElementsByTagNameNS('*', 'navPoint')) {
        const label = point.getElementsByTagNameNS('*', 'text')[0]?.textContent
        const src = point.getElementsByTagNameNS('*', 'content')[0]?.getAttribute('src') ?? null
        add(base, src, label)
      }
    }
  }
  return toc
}

async function read(zip: JSZip, path: string): Promise<string> {
  const entry = zip.file(path)
  if (!entry) throw new BookError('这个 EPUB 缺了文件，读不了')
  return entry.async('string')
}

function textOf(doc: Document, tag: string): string {
  return doc.getElementsByTagNameNS('*', tag)[0]?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
}

/** 相对路径接到目录上：OEBPS/text/ + ../images/a.png → OEBPS/images/a.png */
function resolve(dir: string, href: string): string {
  let path: string
  try {
    path = decodeURIComponent(href)
  } catch {
    path = href
  }
  const parts = (path.startsWith('/') ? path.slice(1) : dir + path).split('/')
  const out: string[] = []
  for (const part of parts) {
    if (part === '..') out.pop()
    else if (part !== '.' && part !== '') out.push(part)
  }
  return out.join('/')
}

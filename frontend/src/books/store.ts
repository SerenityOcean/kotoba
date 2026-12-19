import {
  fetchBook,
  fetchBookChapter,
  fetchBooks,
  patchBook,
  putBook,
  putBookChapters,
  removeBook,
} from '../api'

/**
 * 自己导入的书，跟着账号存在服务器上：电脑上放进来，手机上同一个账号也能读，读到哪也跟着走。
 * 只存解析出来的正文，不存原文件；只有自己的账号读得到。
 *
 * 以前书只存在导入它的那台设备的 IndexedDB 里。那些老书，书架打开时用 {@link uploadLocalBooks}
 * 传到账号里，传完把本机那份删掉。
 *
 * 函数还收 userId：正文的缓存按人分开，同一台电脑换个账号不串。
 */

export type BookFormat = 'epub' | 'pdf' | 'txt' | 'html'

export type BookTint = 'sakura' | 'take' | 'ai' | 'kin'

export interface BookChapter {
  title: string
  /** 字数（不算注音） */
  length: number
}

export interface BookMeta {
  id: string
  title: string
  author: string | null
  format: BookFormat
  fileName: string
  /** 文件多大，字节 */
  size: number
  addedAt: number
  openedAt: number | null
  /** 全书字数（不算注音） */
  length: number
  chapters: BookChapter[]
  /** 读到哪：第几章，这一章里滚到了几成（0～1） */
  position: { chapter: number; ratio: number }
  finishedAt: number | null
  /** 封面的底色 */
  tint: BookTint
  /** 正文里有没有振り仮名：有才显示切换的那个钮 */
  ruby: boolean
}

/** 正文一批最多这么多字节：nginx 一次只收 2 MB，留点余量 */
const BATCH_BYTES = 1_200_000

/** 一批最多这么多章（后端也是这个数） */
const BATCH_CHAPTERS = 400

/** 书架：最近读过、加进来的在前（后端排好了） */
export async function listBooks(userId: number): Promise<BookMeta[]> {
  void userId
  return fetchBooks()
}

/** 没有这本（删了、还没传齐）是 null */
export async function getBook(userId: number, id: string): Promise<BookMeta | null> {
  void userId
  return fetchBook(id)
}

/** 读过的章留在内存里：翻回上一章不用再取一次 */
const chapters = new Map<string, string>()

export async function getChapter(userId: number, id: string, index: number): Promise<string> {
  const key = `${userId}/${id}/${index}`
  const cached = chapters.get(key)
  if (cached !== undefined) return cached
  const text = await fetchBookChapter(id, index)
  chapters.set(key, text)
  return text
}

/**
 * 放进一本书：先传信息和目录，再把正文按章分批传上去。done、total 是传了几章、一共几章。
 * 半路失败了这本书不会上书架（后端要等正文传齐），再放一次就是整本重来。
 */
export async function saveBook(
  userId: number,
  meta: BookMeta,
  texts: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  void userId
  await putBook(meta)
  const encoder = new TextEncoder()
  let from = 0
  while (from < texts.length) {
    const batch: string[] = []
    let bytes = 0
    while (from + batch.length < texts.length && batch.length < BATCH_CHAPTERS) {
      const size = encoder.encode(texts[from + batch.length]).length + 8
      // 单独一章就超过一批的也得发：章节在解析时已经切成一万来字，到不了 2 MB
      if (batch.length > 0 && bytes + size > BATCH_BYTES) break
      batch.push(texts[from + batch.length])
      bytes += size
    }
    await putBookChapters(meta.id, from, batch)
    from += batch.length
    onProgress?.(from, texts.length)
  }
}

/** 读到哪、打开时间、读完时间（null 是撤掉读完）。别的字段不在服务器上改 */
export async function updateBook(
  userId: number,
  id: string,
  patch: Partial<Pick<BookMeta, 'position' | 'openedAt' | 'finishedAt'>>,
): Promise<void> {
  void userId
  await patchBook(id, {
    ...(patch.position ? { position: patch.position } : {}),
    ...(patch.openedAt ? { openedAt: patch.openedAt } : {}),
    ...('finishedAt' in patch ? { finishedAt: patch.finishedAt ?? 0 } : {}),
  })
}

export async function deleteBook(userId: number, id: string): Promise<void> {
  await removeBook(id)
  for (const key of chapters.keys()) {
    if (key.startsWith(`${userId}/${id}/`)) chapters.delete(key)
  }
}

/** 读到全书的几成 */
export function progressOf(book: BookMeta): number {
  if (book.finishedAt) return 1
  if (book.length === 0) return 0
  const before = book.chapters.slice(0, book.position.chapter).reduce((sum, c) => sum + c.length, 0)
  const here = (book.chapters[book.position.chapter]?.length ?? 0) * book.position.ratio
  return Math.min(1, (before + here) / book.length)
}

// ---- 以前存在这台设备上的书 ----------------------------------------------------

const legacyName = (userId: number) => `kotoba-books-${userId}`

/** 这台设备上有没有以前存的书库。没有就别去开：一开就建出一个空库来 */
async function hasLegacy(userId: number): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false
  if (typeof indexedDB.databases !== 'function') return true
  const all = await indexedDB.databases().catch(() => [])
  return all.some((db) => db.name === legacyName(userId))
}

function openLegacy(userId: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(legacyName(userId), 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('text')) db.createObjectStore('text', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('打不开这台设备上的书架'))
  })
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('书架读写失败'))
  })
}

/**
 * 把这台设备上以前存的书传到账号里（账号里已经有的跳过），传完一本删掉本机的一本，
 * 都传完把本机的书库整个删掉。onBook 在每本开始传时报一次：第几本、一共几本、书名。
 * 返回传上去的几本。哪一本传不上（比如书架满了）就停下，把原因抛出来，没传的留在本机。
 */
export async function uploadLocalBooks(
  userId: number,
  onAccount: Set<string>,
  onBook?: (index: number, total: number, title: string) => void,
): Promise<number> {
  if (!(await hasLegacy(userId))) return 0
  const db = await openLegacy(userId)
  try {
    const metas = await done(db.transaction('meta').objectStore('meta').getAll() as IDBRequest<BookMeta[]>)
    const pending = metas.filter((meta) => !onAccount.has(meta.id))
    for (const [i, meta] of pending.entries()) {
      onBook?.(i + 1, pending.length, meta.title)
      const text = await done(
        db.transaction('text').objectStore('text').get(meta.id) as IDBRequest<{ chapters: string[] } | undefined>,
      )
      if (text) await saveBook(userId, meta, text.chapters)
      const tx = db.transaction(['meta', 'text'], 'readwrite')
      tx.objectStore('meta').delete(meta.id)
      tx.objectStore('text').delete(meta.id)
    }
    // 账号里已经有的那几本，本机这份也不用留了
    const tx = db.transaction(['meta', 'text'], 'readwrite')
    for (const meta of metas) {
      if (onAccount.has(meta.id)) {
        tx.objectStore('meta').delete(meta.id)
        tx.objectStore('text').delete(meta.id)
      }
    }
    const left = await done(db.transaction('meta').objectStore('meta').count())
    db.close()
    if (left === 0) indexedDB.deleteDatabase(legacyName(userId))
    return pending.length
  } catch (e) {
    db.close()
    throw e
  }
}

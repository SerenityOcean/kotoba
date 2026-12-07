/**
 * 自己导入的书，存在这台设备浏览器的 IndexedDB 里，不上传：书是你的，版权也是出版社的，
 * 服务器不该存一份。换了设备、清了浏览器数据就没了 —— 书架上写着这一句。
 *
 * 每个账号一个库（名字里带用户 id）：两个人共用一台电脑，书架不会混在一起。
 * 书的信息（meta）和正文（text）分两张表：书架只读 meta，打开一本书才读正文。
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

interface BookText {
  id: string
  /** 每章的正文，注音用方括号记法 */
  chapters: string[]
}

const VERSION = 1

let opened: { name: string; db: Promise<IDBDatabase> } | null = null

function database(userId: number): Promise<IDBDatabase> {
  const name = `kotoba-books-${userId}`
  if (opened?.name === name) return opened.db
  const db = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('这个浏览器存不了书（没有 IndexedDB）'))
      return
    }
    const request = indexedDB.open(name, VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('text')) db.createObjectStore('text', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('打不开书架'))
  })
  opened = { name, db }
  // 打不开（无痕模式之类）别记着这个失败，下次再试
  db.catch(() => {
    if (opened?.db === db) opened = null
  })
  return db
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('书架读写失败'))
  })
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('书架读写失败'))
    tx.onabort = () => reject(tx.error ?? new Error('存不下：设备空间可能不够了'))
  })
}

/** 书架：最近读过、加进来的在前 */
export async function listBooks(userId: number): Promise<BookMeta[]> {
  const db = await database(userId)
  const all = await done(db.transaction('meta').objectStore('meta').getAll() as IDBRequest<BookMeta[]>)
  return all.sort((a, b) => (b.openedAt ?? b.addedAt) - (a.openedAt ?? a.addedAt))
}

export async function getBook(userId: number, id: string): Promise<BookMeta | null> {
  const db = await database(userId)
  return (await done(db.transaction('meta').objectStore('meta').get(id) as IDBRequest<BookMeta | undefined>)) ?? null
}

/** 正文按书缓存一份：翻章不用每次从库里把整本读出来 */
let cachedText: { key: string; chapters: string[] } | null = null

export async function getChapter(userId: number, id: string, index: number): Promise<string> {
  const key = `${userId}/${id}`
  if (cachedText?.key !== key) {
    const db = await database(userId)
    const text = await done(db.transaction('text').objectStore('text').get(id) as IDBRequest<BookText | undefined>)
    if (!text) throw new Error('这本书的正文不见了，删掉重新导入一次吧')
    cachedText = { key, chapters: text.chapters }
  }
  return cachedText.chapters[index] ?? ''
}

export async function saveBook(userId: number, meta: BookMeta, chapters: string[]): Promise<void> {
  const db = await database(userId)
  const tx = db.transaction(['meta', 'text'], 'readwrite')
  tx.objectStore('meta').put(meta)
  tx.objectStore('text').put({ id: meta.id, chapters } satisfies BookText)
  await finished(tx)
  // 请浏览器别在空间紧的时候把书清掉。不给也照样能用
  navigator.storage?.persist?.().catch(() => {})
}

export async function updateBook(userId: number, id: string, patch: Partial<BookMeta>): Promise<void> {
  const db = await database(userId)
  const tx = db.transaction('meta', 'readwrite')
  const store = tx.objectStore('meta')
  const before = await done(store.get(id) as IDBRequest<BookMeta | undefined>)
  if (before) store.put({ ...before, ...patch })
  await finished(tx)
}

export async function deleteBook(userId: number, id: string): Promise<void> {
  const db = await database(userId)
  const tx = db.transaction(['meta', 'text'], 'readwrite')
  tx.objectStore('meta').delete(id)
  tx.objectStore('text').delete(id)
  await finished(tx)
  if (cachedText?.key === `${userId}/${id}`) cachedText = null
}

/** 读到全书的几成 */
export function progressOf(book: BookMeta): number {
  if (book.finishedAt) return 1
  if (book.length === 0) return 0
  const before = book.chapters.slice(0, book.position.chapter).reduce((sum, c) => sum + c.length, 0)
  const here = (book.chapters[book.position.chapter]?.length ?? 0) * book.position.ratio
  return Math.min(1, (before + here) / book.length)
}

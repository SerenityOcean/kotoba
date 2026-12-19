import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth-context'
import { ACCEPT, parseBook, toMeta } from '../books/parse'
import { listBooks, progressOf, saveBook, uploadLocalBooks } from '../books/store'
import type { BookMeta } from '../books/store'

/**
 * 阅读页上的一排：自己放进来的书。EPUB、PDF、TXT（青空文庫的注音也认），
 * 在这台设备上解析，正文传到账号里 —— 电脑上放进来，手机上同一个账号也能读，读到哪也跟着走。
 * 读的时候和存下的文章一样能选中拆解、翻译、提问。
 *
 * 以前的书只存在导入它的那台设备上：打开书架时把这台设备上的老书传到账号里，传完本机那份就删了。
 *
 * 封面是按书名配的色块，书名竖着排，像书脊；下面一道细线是读到哪了。
 * 宽屏上也能把文件直接拖到这一排上。
 */
export default function Bookshelf() {
  const { user } = useAuth()
  const [books, setBooks] = useState<BookMeta[] | null>(null)
  // 正在读文件（读文件、传正文两段，label 说是哪一段）
  const [importing, setImporting] = useState<{ name: string; done: number; total: number; label: string } | null>(null)
  // 正在把这台设备上的老书传到账号里
  const [moving, setMoving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const userId = user?.id

  useEffect(() => {
    if (userId === undefined) return
    let live = true
    ;(async () => {
      try {
        const list = await listBooks(userId)
        if (!live) return
        setBooks(list)
        // 这台设备上以前存的书：传到账号里
        const moved = await uploadLocalBooks(userId, new Set(list.map((book) => book.id)), (index, total, title) => {
          if (live) setMoving(`把这台设备上的书传到账号里（${index} / ${total}）：${title}`)
        })
        if (live && moved > 0) setBooks(await listBooks(userId))
      } catch (e) {
        if (!live) return
        setBooks((now) => now ?? [])
        setError(e instanceof Error ? e.message : '书架打不开')
      } finally {
        if (live) setMoving(null)
      }
    })()
    return () => {
      live = false
    }
  }, [userId])

  async function add(file: File) {
    if (userId === undefined || importing) return
    setError(null)
    setImporting({ name: file.name, done: 0, total: 0, label: '読込中' })
    try {
      const book = await parseBook(file, (done, total) => setImporting({ name: file.name, done, total, label: '読込中' }))
      const meta = toMeta(book, file)
      setImporting({ name: file.name, done: 0, total: book.chapters.length, label: '保存中' })
      await saveBook(userId, meta, book.chapters.map((chapter) => chapter.text), (done, total) =>
        setImporting({ name: file.name, done, total, label: '保存中' }),
      )
      setBooks((before) => [meta, ...(before ?? [])])
    } catch (e) {
      setError(e instanceof Error ? e.message : '这个文件读不了')
    } finally {
      setImporting(null)
    }
  }

  const empty = books !== null && books.length === 0 && !importing

  return (
    <section
      aria-label="我的书"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files[0]
        if (file) void add(file)
      }}
      className={`mt-6 rounded-[10px] transition ${dragging ? 'bg-ai/5 outline outline-1 outline-offset-8 outline-ai/40' : ''}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-xs tracking-[0.3em] text-hai">我的书</h2>
        <p className="text-[11px] text-hai">EPUB · PDF · TXT · 青空文庫 —— 跟着账号走，手机上也能读，只有你自己看得到</p>
      </div>

      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void add(file)
        }}
      />

      <ul className="-mx-4 mt-3 flex gap-4 overflow-x-auto px-4 pt-1 pb-3 sm:-mx-8 sm:gap-5 sm:px-8">
        <li className="shrink-0">
          {importing ? (
            <Importing {...importing} />
          ) : (
            <button
              onClick={() => input.current?.click()}
              className="grid aspect-[3/4] w-[7.25rem] place-items-center rounded-[6px] border border-dashed border-hai/50 text-hai transition hover:border-sumi hover:text-sumi focus-visible:outline-2 focus-visible:outline-ai"
            >
              <span className="text-center">
                <span aria-hidden className="block font-mincho text-3xl leading-none">
                  ＋
                </span>
                <span className="mt-3 block text-xs tracking-[0.2em]">放一本书</span>
              </span>
            </button>
          )}
        </li>
        {empty && (
          // 不能 shrink-0：手机上「放一本书」占掉一截之后，这段字会伸到屏幕外面去
          <li className="flex min-w-[9rem] max-w-xs flex-1 items-center text-xs leading-relaxed text-hai">
            把自己的书放进来读：EPUB、PDF、TXT 都行，青空文庫下载的 ZIP 也行。读的时候一样能选中拆解、翻译、提问。
          </li>
        )}
        {books?.map((book) => (
          <li key={book.id} className="shrink-0">
            <BookTile book={book} />
          </li>
        ))}
      </ul>

      {moving && (
        <p role="status" className="mt-1 text-xs text-hai">
          {moving}
        </p>
      )}
      {error && <p className="mt-1 text-xs text-shu">{error}</p>}
    </section>
  )
}

/** 封面角上压的字：书名里第一个汉字，没有就第一个字 */
function glyphOf(title: string): string {
  return title.match(/[一-鿿]/)?.[0] ?? [...title][0] ?? '本'
}

function BookTile({ book }: { book: BookMeta }) {
  const progress = progressOf(book)
  const percent = Math.round(progress * 100)
  const status = book.finishedAt ? '読了' : book.openedAt === null ? '还没读' : `读到 ${percent}%`

  return (
    <Link to={`/reading/books/${book.id}`} className="group block w-[7.25rem] outline-offset-4" title={book.title}>
      <div
        className={`tint-${book.tint} relative aspect-[3/4] overflow-hidden rounded-[6px] border border-[var(--edge)] bg-[var(--tint)] text-[var(--ink)] shadow-[0_1px_2px_rgb(0_0_0/0.05)] transition duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-y-1 group-hover:shadow-[0_14px_26px_-14px_rgb(0_0_0/0.35)]`}
      >
        <span aria-hidden className="pack-glyph absolute -right-[0.08em] -bottom-[0.26em] font-mincho text-[5.5rem] leading-none opacity-[0.12]">
          {glyphOf(book.title)}
        </span>
        {/* 装订线 */}
        <span aria-hidden className="absolute inset-y-0 left-[9px] w-px bg-[var(--edge)]" />
        <p lang="ja" className="absolute top-3 right-3 bottom-3 overflow-hidden font-mincho text-[0.95rem] leading-[1.35] tracking-[0.14em] [writing-mode:vertical-rl]">
          {book.title}
        </p>
        {book.author && (
          <p lang="ja" className="absolute top-3 left-4 max-h-[70%] overflow-hidden text-[10px] tracking-[0.2em] opacity-70 [writing-mode:vertical-rl]">
            {book.author}
          </p>
        )}
      </div>
      <div className="mt-2.5 h-px bg-usu">
        <div className="h-px bg-ai transition-[width] duration-700" style={{ width: `${percent}%` }} />
      </div>
      <p className={`mt-1.5 text-[11px] tabular-nums ${book.finishedAt ? 'tracking-[0.2em] text-ai' : 'text-hai'}`}>{status}</p>
    </Link>
  )
}

function Importing({ name, done, total, label }: { name: string; done: number; total: number; label: string }) {
  const percent = total > 0 ? Math.round((done / total) * 100) : null
  return (
    <div role="status" className="flex aspect-[3/4] w-[7.25rem] flex-col justify-end rounded-[6px] border border-usu bg-kami px-3 pb-3">
      <p className="font-mincho text-sm tracking-[0.3em] text-hai">{label}</p>
      <p className="mt-1 truncate text-[11px] text-hai" title={name}>
        {name}
      </p>
      <div className="mt-2.5 h-px bg-usu">
        <div className={`h-px bg-ai transition-[width] ${percent === null ? 'w-1/3 animate-pulse' : ''}`} style={percent === null ? undefined : { width: `${percent}%` }} />
      </div>
    </div>
  )
}

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth-context'
import { deleteBook, getBook, getChapter, progressOf, updateBook } from '../books/store'
import type { BookMeta } from '../books/store'
import AnalysisPanel from '../components/AnalysisPanel'
import Furigana from '../components/Furigana'
import Loading from '../components/Loading'
import SentenceBar from '../components/SentenceBar'
import { FURIGANA_CLASS, FURIGANA_LABEL, useFuriganaMode } from '../furigana'
import { useSelectionAnalysis } from '../selection'
import { minutes } from '../tadoku/shelf'
import { useDocumentTitle } from '../title'

/**
 * 读自己导入的书。一次一章，排法和多読的文章一样；选中一段照样拆解、翻译、提问、朗读。
 * 读到哪（第几章、滚到几成）随时记到账号里，下次打开接着读，换一台设备也接得上。
 * 屏幕最上面一道细线是全书读到了几成。
 */
export default function BookPage() {
  const { id } = useParams()
  const userId = useAuth().user?.id
  const navigate = useNavigate()
  const [book, setBook] = useState<BookMeta | null>(null)
  const [chapter, setChapter] = useState<number | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [toc, setToc] = useState(false)
  const selection = useSelectionAnalysis()
  const { showPanel, close } = selection
  const [furigana, cycleFurigana] = useFuriganaMode('kotoba:book-furigana', 'all')
  useDocumentTitle(book?.title)
  /** 正文出来以后滚到哪（这一章的几成）；null = 不动 */
  const restore = useRef<number | null>(null)
  const fin = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (userId === undefined || !id) return
    let live = true
    getBook(userId, id)
      .then((meta) => {
        if (!live) return
        if (!meta) {
          setError('书架上没有这本书：可能在别的设备上删掉了')
          return
        }
        setBook(meta)
        restore.current = meta.position.ratio
        setChapter(Math.min(meta.position.chapter, meta.chapters.length - 1))
        updateBook(userId, id, { openedAt: Date.now() }).catch(() => {})
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : '打不开这本书'))
    return () => {
      live = false
    }
  }, [userId, id])

  useEffect(() => {
    if (userId === undefined || !id || chapter === null) return
    let live = true
    close()
    getChapter(userId, id, chapter)
      .then((body) => live && setText(body))
      .catch((e) => live && setError(e instanceof Error ? e.message : '这一章读不出来'))
    return () => {
      live = false
    }
  }, [userId, id, chapter, close])

  // 正文排好、浏览器画出来之前就滚到上次的位置，不会先闪一下开头
  useLayoutEffect(() => {
    if (text === null) return
    const ratio = restore.current ?? 0
    restore.current = null
    const max = document.documentElement.scrollHeight - window.innerHeight
    window.scrollTo(0, ratio * Math.max(0, max))
  }, [text])

  // 读到哪随时记下来：停下来 0.4 秒记一次
  useEffect(() => {
    if (userId === undefined || !id || chapter === null || text === null) return
    let timer = 0
    const ratio = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
    }
    const save = () => {
      const position = { chapter, ratio: ratio() }
      setBook((now) => now && { ...now, position })
      updateBook(userId, id, { position }).catch(() => {})
    }
    const onScroll = () => {
      clearTimeout(timer)
      timer = window.setTimeout(save, 400)
    }
    // 换了一章先记一笔，没滚也算翻到了这一章
    updateBook(userId, id, { position: { chapter, ratio: ratio() } }).catch(() => {})
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', onScroll)
    }
  }, [userId, id, chapter, text])

  // 最后一章的「終」进了屏幕：这本读完了
  const last = book !== null && chapter === book.chapters.length - 1
  const unfinished = !!book && !book.finishedAt
  useEffect(() => {
    const mark = fin.current
    if (!last || !unfinished || !mark || userId === undefined || !id || text === null) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      const finishedAt = Date.now()
      setBook((now) => now && { ...now, finishedAt })
      updateBook(userId, id, { finishedAt }).catch(() => {})
    })
    observer.observe(mark)
    return () => observer.disconnect()
  }, [last, unfinished, userId, id, text])

  // 目录开着时 Esc 关上
  useEffect(() => {
    if (!toc) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setToc(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toc])

  if (error) {
    return (
      <div className="py-20 text-center">
        <p className="font-mincho text-xl">{error}</p>
        <Link to="/reading" className="mt-6 inline-block text-sm text-ai hover:underline">
          回到阅读
        </Link>
      </div>
    )
  }
  if (!book || chapter === null) return <Loading />

  function go(index: number) {
    if (!book || index < 0 || index >= book.chapters.length) return
    setToc(false)
    if (index === chapter) return
    restore.current = 0
    setText(null)
    setChapter(index)
  }

  async function remove() {
    if (!book || userId === undefined) return
    if (!window.confirm(`从书架上拿掉「${book.title}」？\n所有设备上都会删掉，要读得重新导入。`)) return
    await deleteBook(userId, book.id)
    navigate('/reading')
  }

  const current = book.chapters[chapter]
  const next = book.chapters[chapter + 1]
  const progress = Math.round(progressOf(book) * 100)

  return (
    <div className={showPanel ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start xl:gap-12' : ''}>
      {/* 全书读到几成 */}
      <div aria-hidden className="fixed inset-x-0 top-0 z-20 h-0.5">
        <div className="h-full bg-ai/60 transition-[width] duration-500" style={{ width: `${progress}%` }} />
      </div>

      <div className={showPanel ? 'pb-[72vh] xl:pb-0' : ''}>
        <Link to="/reading" className="text-xs text-hai transition hover:text-sumi">
          ← 阅读
        </Link>

        <article className={`mx-auto mt-8 max-w-[40rem] ${FURIGANA_CLASS[furigana]}`}>
          <p lang="ja" className="text-[11px] tracking-[0.3em] text-ai">
            {book.title}
          </p>
          <h1 lang="ja" data-quotable className="mt-3 font-mincho text-2xl leading-[1.8] tracking-[0.06em] sm:text-3xl">
            {current.title}
          </h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-hai tabular-nums">
            {book.author && <span lang="ja">{book.author}</span>}
            <span>
              {chapter + 1} / {book.chapters.length}
            </span>
            <span>
              {current.length.toLocaleString()} 字 · {minutes(current.length)} 分钟
            </span>
            <span>全书 {progress}%</span>
            <button onClick={() => setToc(true)} className="transition hover:text-ai">
              目录
            </button>
            {book.ruby && (
              <button onClick={cycleFurigana} title="点一下换一档" className="transition hover:text-ai">
                振り仮名：{FURIGANA_LABEL[furigana]}
              </button>
            )}
          </p>

          <div className="mt-9 mb-10 h-px w-10 bg-sumi/50" />

          {text === null ? (
            <Loading />
          ) : (
            <div lang="ja" data-quotable className="font-mincho text-lg leading-[2.4] whitespace-pre-wrap sm:text-xl">
              <Furigana text={text} />
            </div>
          )}

          {text !== null &&
            (next ? (
              <button
                onClick={() => go(chapter + 1)}
                className="group mt-16 block w-full rounded-[10px] border border-usu px-6 py-5 text-left transition hover:border-hai"
              >
                <span className="text-[11px] tracking-[0.3em] text-hai">下一章</span>
                <span lang="ja" className="mt-1 flex items-baseline justify-between gap-4 font-mincho text-lg">
                  {next.title}
                  <span aria-hidden className="text-hai transition group-hover:translate-x-1 group-hover:text-ai">
                    →
                  </span>
                </span>
              </button>
            ) : (
              <p ref={fin} className="mt-14 text-center font-mincho text-sm tracking-[1em] text-hai">
                終
              </p>
            ))}

          <nav aria-label="翻章" className="mt-10 flex items-center justify-between border-t border-usu pt-5 text-sm text-hai">
            <button onClick={() => go(chapter - 1)} disabled={chapter === 0} className="transition hover:text-sumi disabled:opacity-30">
              ← 上一章
            </button>
            <button onClick={() => setToc(true)} className="transition hover:text-sumi">
              目录
            </button>
            <button
              onClick={() => go(chapter + 1)}
              disabled={!next}
              className="transition hover:text-sumi disabled:opacity-30"
            >
              下一章 →
            </button>
          </nav>
          <p className="mt-6 text-center text-xs text-hai">读到看不懂的，选中它：拆解 · 翻译 · 提问 · 朗读</p>
        </article>
      </div>

      {showPanel && <AnalysisPanel selection={selection} />}
      <SentenceBar selection={selection} />

      {toc && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-sumi/25 backdrop-blur-[2px] sm:items-center" onClick={() => setToc(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="目录"
            onClick={(e) => e.stopPropagation()}
            className="animate-rise-sm max-h-[82vh] w-full max-w-md overflow-y-auto rounded-t-[14px] border border-usu bg-washi px-6 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[14px]"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2 lang="ja" className="font-mincho text-lg leading-relaxed">
                {book.title}
              </h2>
              <button onClick={() => setToc(false)} className="shrink-0 text-xs text-hai transition hover:text-sumi">
                关上
              </button>
            </div>
            <ol className="mt-4 divide-y divide-usu">
              {book.chapters.map((c, i) => (
                <li key={i}>
                  <button
                    onClick={() => go(i)}
                    aria-current={i === chapter ? 'true' : undefined}
                    className={`flex w-full items-baseline gap-3 py-3 text-left transition hover:text-ai ${i === chapter ? 'text-ai' : ''}`}
                  >
                    <span className="w-7 shrink-0 text-[11px] text-hai tabular-nums">{i + 1}</span>
                    <span lang="ja" className="min-w-0 flex-1 font-mincho">
                      {c.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-hai tabular-nums">{c.length.toLocaleString()} 字</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-wrap items-baseline justify-between gap-2 border-t border-usu pt-4 text-[11px] text-hai">
              <span className="truncate" title={book.fileName}>
                {book.fileName} · {(book.size / 1024 / 1024).toFixed(1)} MB · {book.length.toLocaleString()} 字
              </span>
              <button onClick={remove} className="transition hover:text-shu">
                从书架拿掉
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

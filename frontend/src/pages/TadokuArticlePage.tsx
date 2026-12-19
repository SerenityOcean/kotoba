import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { copyTadoku, fetchTadokuArticle, markTadokuRead, setTadokuSaved } from '../api'
import type { TadokuArticle } from '../api'
import { useAuth } from '../auth-context'
import AnalysisPanel from '../components/AnalysisPanel'
import Furigana from '../components/Furigana'
import SentenceBar from '../components/SentenceBar'
import { FURIGANA_CLASS, FURIGANA_LABEL, useFuriganaMode } from '../furigana'
import { genreOf, logInput } from '../media/log'
import { useSelectionAnalysis } from '../selection'
import { levelName, minutes, patchShelf } from '../tadoku/shelf'
import Loading from '../components/Loading'
import { useDocumentTitle } from '../title'
import { stripFurigana } from '../reading'

/**
 * 读多読里的一篇。和读自己存的文章一样：选中一段弹出浮条，拆解、翻译、提问、朗读；
 * 振り仮名三档。读到最后（「終」进了屏幕）才算读过 —— 点开看一眼不算。
 * 喜欢的可以存一份到自己的「阅读」里，在那边归集、改。
 */
export default function TadokuArticlePage() {
  const { id } = useParams()
  const [article, setArticle] = useState<TadokuArticle | null>(null)
  useDocumentTitle(article ? stripFurigana(article.title) : null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<number | 'copying' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const selection = useSelectionAnalysis()
  const { showPanel, close } = selection
  const [furigana, cycleFurigana] = useFuriganaMode('kotoba:tadoku-furigana', 'hard')
  const fin = useRef<HTMLParagraphElement>(null)
  const { user } = useAuth()
  const userId = user?.id

  useEffect(() => {
    if (!id) return
    setArticle(null)
    setCopied(null)
    close()
    window.scrollTo(0, 0)
    fetchTadokuArticle(Number(id))
      .then(setArticle)
      .catch((e) => setError(e instanceof Error ? e.message : '加载失败'))
  }, [id, close])

  // 读到「終」才算读过。日本語の地図那边另记一笔（以前读过的，再读到底时补记上）
  useEffect(() => {
    const mark = fin.current
    if (!mark || !article) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      logInput(userId, { key: `read:${article.id}`, medium: 'read', genre: genreOf(article.kind), amount: article.length })
      if (article.read) return
      setArticle((now) => now && { ...now, read: true })
      patchShelf(article.id, { read: true })
      // 体验账号是只读的，记不上就算了
      markTadokuRead(article.id).catch(() => {})
    })
    observer.observe(mark)
    return () => observer.disconnect()
  }, [article, userId])

  if (error) return <p className="text-sm text-shu">{error}</p>
  if (!article) return <Loading />

  function toggleSaved() {
    if (!article) return
    const next = !article.saved
    setArticle({ ...article, saved: next })
    patchShelf(article.id, { saved: next })
    setTadokuSaved(article.id, next).catch((e) => {
      setArticle((now) => now && { ...now, saved: !next })
      patchShelf(article.id, { saved: !next })
      setNotice(e instanceof Error ? e.message : '存不上')
    })
  }

  function copy() {
    if (!article) return
    setCopied('copying')
    setNotice(null)
    copyTadoku(article.id)
      .then(setCopied)
      .catch((e) => {
        setCopied(null)
        setNotice(e instanceof Error ? e.message : '存不上')
      })
  }

  return (
    <div className={showPanel ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start xl:gap-12' : ''}>
      {/* 弹层盖住底部时给正文留出余量。侧栏模式不需要 */}
      <div className={showPanel ? 'pb-[72vh] xl:pb-0' : ''}>
        <Link to="/tadoku" state={{ restore: true }} className="text-xs text-hai transition hover:text-sumi">
          ← 多読
        </Link>

        <article className={`mx-auto mt-8 max-w-[40rem] ${FURIGANA_CLASS[furigana]}`}>
          <p className="text-[11px] tracking-[0.3em] text-ai">{article.kind}</p>
          <h1 lang="ja" data-quotable className="mt-3 font-mincho text-3xl leading-[1.8] tracking-[0.06em] sm:text-4xl">
            <Furigana text={article.title} />
          </h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-hai tabular-nums">
            <span className="rounded-[2px] border px-1.5">{levelName(article.level)}</span>
            <span>
              {article.length.toLocaleString()} 字 · {minutes(article.length)} 分钟
            </span>
            <span>
              {article.author && `${article.author} · `}
              {article.source}
            </span>
            {article.sourceUrl && (
              <a href={article.sourceUrl} target="_blank" rel="noreferrer" className="text-ai hover:underline">
                原文 ↗
              </a>
            )}
            <button onClick={cycleFurigana} title="点一下换一档" className="transition hover:text-ai">
              振り仮名：{FURIGANA_LABEL[furigana]}
            </button>
          </p>

          <div className="mt-9 mb-10 h-px w-10 bg-sumi/50" />

          <div lang="ja" data-quotable className="font-mincho text-lg leading-[2.4] whitespace-pre-wrap sm:text-xl">
            <Furigana text={article.body} />
          </div>

          <p ref={fin} className="mt-14 text-center font-mincho text-sm tracking-[1em] text-hai">
            終
          </p>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-3 text-sm">
            {typeof copied === 'number' ? (
              <Link to={`/reading/${copied}`} className="rounded-sm border border-ai px-4 py-2 text-ai transition hover:bg-ai hover:text-washi">
                已存到我的阅读 →
              </Link>
            ) : (
              <button
                onClick={copy}
                disabled={copied === 'copying'}
                className="rounded-sm border border-sumi px-4 py-2 transition hover:bg-sumi hover:text-washi disabled:opacity-50"
              >
                {copied === 'copying' ? '存着…' : '存到我的阅读'}
              </button>
            )}
            <button
              onClick={toggleSaved}
              aria-pressed={article.saved}
              className={`rounded-sm border px-4 py-2 transition ${
                article.saved ? 'border-shu text-shu' : 'border-usu text-hai hover:border-hai hover:text-sumi'
              }`}
            >
              {article.saved ? '已在稍后读' : '稍后读'}
            </button>
            <Link to="/tadoku" state={{ restore: true }} className="rounded-sm border border-usu px-4 py-2 text-hai transition hover:border-hai hover:text-sumi">
              回到多読
            </Link>
          </div>
          {notice && <p className="mt-3 text-center text-xs text-shu">{notice}</p>}
          <p className="mt-6 text-center text-xs text-hai">
            读到看不懂的，选中它：拆解 · 翻译 · 提问 · 朗读
          </p>
        </article>
      </div>

      {showPanel && <AnalysisPanel selection={selection} />}
      <SentenceBar selection={selection} />
    </div>
  )
}

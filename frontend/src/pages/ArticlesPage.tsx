import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  UNFILED,
  createArticle,
  deleteArticle,
  fetchArticleStats,
  fetchArticles,
  fetchFolders,
  fileImportedArticles,
  markArticlesRead,
  moveArticles,
} from '../api'
import type { ArticleList, ArticleStats, ArticleSummary, FolderListing } from '../api'
import ArticleBatchImport from '../components/ArticleBatchImport'
import ArticleForm from '../components/ArticleForm'
import FolderBar from '../components/FolderBar'
import Furigana from '../components/Furigana'
import MoveBar from '../components/MoveBar'
import Pagination from '../components/Pagination'
import { rememberListSearch, stripFurigana } from '../reading'
import Loading from '../components/Loading'
import { useMasonry } from '../self/masonry'
import Bookshelf from '../tadoku/Bookshelf'
import { minutes } from '../tadoku/shelf'

const PAGE_SIZE = 20

/** 搜索框停手这么久才去查，免得每敲一个字发一次请求。 */
const SEARCH_DELAY = 300

/**
 * 读过的文章列表。翻页和搜索都交给后端，页码、搜索词和选中的集放在地址栏里
 * （`?folder=2&page=3&q=…`）—— 点进一篇再回来，还停在原来那一页。
 * folder 不写是全部，0 是没进任何集的。
 */
export default function ArticlesPage() {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  // 地址栏里的页码从 1 数，人看着顺；后端从 0 数
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const q = params.get('q') ?? ''
  const folderParam = params.get('folder')
  const scope = folderParam !== null && /^\d+$/.test(folderParam) ? Number(folderParam) : null
  // 选中的是某个真的集：新存的文章进它；全部、未归档就不归档
  // read=1 只看读过的，read=0 只看没读的，不写是都要
  const readParam = params.get('read')
  const readFilter = readParam === '1' ? true : readParam === '0' ? false : null
  const targetFolder = scope !== null && scope !== UNFILED ? scope : undefined

  const [list, setList] = useState<ArticleList | null>(null)
  const [stats, setStats] = useState<ArticleStats | null>(null)
  const [folders, setFolders] = useState<FolderListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 存、删之后加一，列表和统计跟着重新取
  const [version, setVersion] = useState(0)

  const [query, setQuery] = useState(q)
  // 正在存一篇，还是在批量导入
  const [adding, setAdding] = useState<'one' | 'batch' | null>(null)
  // 正在确认删除的那篇。删除要点两下：第一下只是问一句
  const [confirming, setConfirming] = useState<number | null>(null)
  // 多选挪集：null 是没在选，否则是选中的文章 id
  const [picked, setPicked] = useState<Set<number> | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    rememberListSearch(location.search)
  }, [location.search])

  // 从多読的「带进来」过来（?add=1）：直接打开存一篇的表单
  useEffect(() => {
    if (params.get('add') !== '1') return
    setAdding('one')
    const next = new URLSearchParams(params)
    next.delete('add')
    setParams(next, { replace: true })
  }, [params, setParams])

  useEffect(() => {
    // 搜索词变得快，先发的请求可能后回来 —— 过时的结果直接扔掉
    let stale = false
    fetchArticles(page - 1, q, PAGE_SIZE, scope ?? undefined, readFilter ?? undefined)
      .then((result) => {
        if (stale) return
        setList(result)
        setError(null)
      })
      .catch((e) => {
        if (!stale) setError(e instanceof Error ? e.message : '加载失败')
      })
    return () => {
      stale = true
    }
  }, [page, q, scope, readFilter, version])

  useEffect(() => {
    fetchArticleStats(scope ?? undefined)
      .then(setStats)
      .catch(() => {})
  }, [scope, version])

  useEffect(() => {
    fetchFolders('ARTICLE')
      .then(setFolders)
      .catch(() => {})
  }, [version])

  // 地址栏的搜索词被前进/后退改了，输入框跟上。是自己刚写进去的就别动，
  // 不然打到一半的空格会被吃掉
  useEffect(() => {
    setQuery((current) => (current.trim() === q ? current : q))
  }, [q])

  // 停手一会儿才把搜索词写进地址栏；换了搜索词从第一页看起
  useEffect(() => {
    const keyword = query.trim()
    if (keyword === q) return
    const timer = setTimeout(
      () => setParams(withScope(scope, readFilter, keyword === '' ? {} : { q: keyword }), { replace: true }),
      SEARCH_DELAY,
    )
    return () => clearTimeout(timer)
  }, [query, q, scope, readFilter, setParams])

  // 页码超出了（比如删光了最后一页，或者手改了地址栏）就落到最后一页
  useEffect(() => {
    if (list && list.totalPages > 0 && page > list.totalPages) {
      setParams(pageParams(params, list.totalPages), { replace: true })
    }
  }, [list, page, params, setParams])

  function togglePick(id: number) {
    setPicked((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  async function setRead(ids: number[], read: boolean) {
    try {
      await markArticlesRead(ids, read)
      setError(null)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '标记失败')
    }
  }

  async function handleFileImported() {
    try {
      const filed = await fileImportedArticles()
      setNotice(filed > 0 ? `整理了 ${filed} 篇，按资料包归进了对应的集` : '没有可整理的：没进集的文章都对不上已导入的资料包')
      setError(null)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '整理失败')
    }
  }

  async function handleDelete(id: number) {
    try {
      await deleteArticle(id)
      setConfirming(null)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败')
    }
  }

  const folderNames = new Map(folders?.folders.map((f) => [f.id, f.name]))
  const grid = useMasonry<HTMLDivElement>([list, folders, picked, confirming])

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-mincho text-2xl tracking-[0.08em]">わたしの本棚</h1>
        {stats && stats.count > 0 && (
          <p className="text-xs tabular-nums text-hai">
            <span className="font-mincho text-base text-ai">{stats.count.toLocaleString('zh-CN')}</span> 篇 ·{' '}
            <span className="font-mincho text-base text-sumi">{stats.chars.toLocaleString('zh-CN')}</span> 字
            {stats.latest && (
              <>
                {' '}
                · 最近保存{' '}
                {new Date(stats.latest).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
              </>
            )}
          </p>
        )}
      </div>

      <Bookshelf />

      <div className="mt-10 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="text-xs tracking-[0.3em] text-hai">文章</h2>
        <p className="text-[11px] text-hai">存下来的文章，保存时会加上振假名</p>
      </div>

      {folders && (folders.total > 0 || folders.folders.length > 0) && (
        <div className="mt-3">
          <FolderBar
            kind="ARTICLE"
            listing={folders}
            scope={scope}
            onSelect={(next) => {
              setQuery('')
              setParams(withScope(next, readFilter, {}))
            }}
            onChanged={() => setVersion((v) => v + 1)}
            onError={setError}
          />
        </div>
      )}

      {adding !== null && (
        <section className="mt-4 mb-6 rounded-[10px] border border-usu bg-kami p-5">
          {adding === 'batch' ? (
            <ArticleBatchImport
              folderId={targetFolder}
              onImported={(count, plain) => {
                setError(plain > 0 ? `导入了 ${count} 篇，但有 ${plain} 段没能注音，那几段是原样存的` : null)
                setQuery('')
                setParams(withScope(scope, readFilter, {}))
                setVersion((v) => v + 1)
              }}
              onCancel={() => setAdding(null)}
            />
          ) : (
            <ArticleForm
              submitLabel="保存"
              hint="保存时会给全文加上振假名，长文章要等一会儿"
              onSave={async (draft, plain) => {
                await createArticle(draft.title, draft.body, draft.sourceUrl, targetFolder)
                setAdding(null)
                setError(plain > 0 ? `存好了，但有 ${plain} 段没能注音，那几段是原样存的` : null)
                // 新存的排在最前面：回第一页、清掉搜索，才看得到它
                setQuery('')
                setParams(withScope(scope, readFilter, {}))
                setVersion((v) => v + 1)
              }}
              onCancel={() => setAdding(null)}
            />
          )}
        </section>
      )}

      {/* 和多読一样的一条筛选，钉在顶上 */}
      <div className="sticky top-0 z-10 -mx-4 mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-usu bg-washi/90 px-4 py-3 text-xs text-hai backdrop-blur-sm sm:-mx-8 sm:px-8">
        {stats && stats.count > 0 && (
          <div className="flex items-center gap-1.5">
            {([['全部', null], ['未读', false], ['已读', true]] as const).map(([label, value]) => (
              <Pill
                key={label}
                on={readFilter === value}
                onClick={() => {
                  setQuery('')
                  setParams(withScope(scope, value, {}))
                }}
              >
                {label}
              </Pill>
            ))}
          </div>
        )}
        {stats && stats.count > 1 && (
          <label className="flex min-w-[10rem] flex-1 items-baseline gap-2 border-b border-transparent pb-0.5 focus-within:border-ai sm:max-w-xs">
            <span aria-hidden>⌕</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="按标题搜索"
              className="min-w-0 flex-1 bg-transparent text-sm text-sumi placeholder:text-hai/50 focus:outline-none"
            />
            {q !== '' && list && list.total > 0 && <span className="shrink-0 tabular-nums">{list.total} 篇</span>}
          </label>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
          <button
            onClick={() => {
              setAdding(adding === 'one' ? null : 'one')
              setError(null)
            }}
            className="rounded-full border border-sumi bg-sumi px-3 py-1 text-washi transition hover:opacity-85"
          >
            ＋ 存一篇
          </button>
          <button
            onClick={() => {
              setAdding(adding === 'batch' ? null : 'batch')
              setError(null)
            }}
            className="transition hover:text-sumi"
          >
            批量导入
          </button>
          {folders && folders.unfiled > 0 && (
            <button
              onClick={handleFileImported}
              className="transition hover:text-sumi"
              title="把导入过的资料包里的文章，按包归进集里"
            >
              按资料包整理
            </button>
          )}
          {list && list.articles.length > 0 && folders && picked === null && (
            <button onClick={() => setPicked(new Set())} className="transition hover:text-sumi">
              多选
            </button>
          )}
        </div>
      </div>

      {/* 筛选条下面至少留一屏高：点「已读」后只剩几篇（或一篇没有）时，页面不会一下变矮，
          浏览器也就不会把滚动位置往回收、整页跳到顶上 —— 筛选条还停在原处 */}
      <div className="min-h-svh">
      {notice && <p className="mt-3 text-sm text-hai">{notice}</p>}
      {error && <p className="mt-3 text-sm text-shu">{error}</p>}

      {picked !== null && list && folders && (
        <div className="mt-4">
          <MoveBar
            kind="ARTICLE"
            listing={folders}
            count={picked.size}
            pageSize={list.articles.length}
            onSelectAll={() => setPicked(new Set(list.articles.map((a) => a.id)))}
            onMove={async (folderId) => {
              try {
                await moveArticles([...picked], folderId)
                setPicked(null)
                setNotice(null)
                setError(null)
                setVersion((v) => v + 1)
              } catch (e) {
                setError(e instanceof Error ? e.message : '挪动失败')
              }
            }}
            onCancel={() => setPicked(null)}
            extra={
              <>
                <button
                  onClick={() => picked.size > 0 && setRead([...picked], true).then(() => setPicked(null))}
                  className="text-xs text-hai transition hover:text-ai"
                >
                  标为已读
                </button>
                <button
                  onClick={() => picked.size > 0 && setRead([...picked], false).then(() => setPicked(null))}
                  className="text-xs text-hai transition hover:text-ai"
                >
                  标为未读
                </button>
              </>
            }
          />
        </div>
      )}

      {!list ? (
        <Loading />
      ) : stats?.count === 0 ? (
        <p className="py-14 text-center text-sm text-hai">
          {scope === null ? '还没有文章。把你最近读的那篇存进来。' : '这个集里还没有文章。'}
        </p>
      ) : list.articles.length === 0 && readFilter !== null && q === '' ? (
        <p className="py-14 text-center text-sm text-hai">{readFilter ? '还没有读过的文章。' : '都读过了。'}</p>
      ) : list.articles.length === 0 && q !== '' ? (
        <p className="py-14 text-center text-sm text-hai">没有标题包含「{q}」的文章。</p>
      ) : (
        <div ref={grid} className="tadoku-masonry mt-7">
          {list.articles.map((article, i) => (
            <ArticleCard
              key={article.id}
              article={article}
              delay={Math.min(i, 8) * 50}
              folder={
                article.folderId !== null && folderNames.has(article.folderId)
                  ? { id: article.folderId, name: folderNames.get(article.folderId)! }
                  : null
              }
              picking={picked !== null}
              picked={picked?.has(article.id) ?? false}
              confirming={confirming === article.id}
              onPick={() => togglePick(article.id)}
              onToggleRead={() => setRead([article.id], !article.read)}
              onAskDelete={() => setConfirming(article.id)}
              onDelete={() => handleDelete(article.id)}
              onCancelDelete={() => setConfirming(null)}
            />
          ))}
        </div>
      )}

      {list && (
        <Pagination
          page={page}
          totalPages={list.totalPages}
          onSelect={(n) => {
            setParams(pageParams(params, n))
            // 换页时回到顶上，不然新的一页是从底部开始看的
            window.scrollTo(0, 0)
          }}
        />
      )}
      </div>
    </div>
  )
}

const TINTS = ['ai', 'take', 'kin', 'sakura'] as const

/** 封面角上压的字：标题里第一个汉字，没有就第一个字 */
function glyphOf(title: string): string {
  const plain = stripFurigana(title)
  return plain.match(/[一-鿿]/)?.[0] ?? [...plain][0] ?? '文'
}

/**
 * 一篇文章一张卡，和多読的卡片同一套样子。进了集的带色块封面，颜色跟着集走，
 * 一眼看得出哪几篇是一起的；没进集的是纯文字卡。读过的变淡、标「読了」。
 */
function ArticleCard({
  article,
  delay,
  folder,
  picking,
  picked,
  confirming,
  onPick,
  onToggleRead,
  onAskDelete,
  onDelete,
  onCancelDelete,
}: {
  article: ArticleSummary
  delay: number
  folder: { id: number; name: string } | null
  picking: boolean
  picked: boolean
  confirming: boolean
  onPick: () => void
  onToggleRead: () => void
  onAskDelete: () => void
  onDelete: () => void
  onCancelDelete: () => void
}) {
  const navigate = useNavigate()
  const open = () => (picking ? onPick() : navigate(`/reading/${article.id}`))
  const tint = folder ? TINTS[folder.id % TINTS.length] : null

  const title = (
    <h2 lang="ja" className={`font-mincho leading-relaxed tracking-[0.03em] [&_rt]:text-[0.45em] ${tint ? 'mt-2 text-xl' : 'mt-1.5 text-lg'}`}>
      <Furigana text={article.title} />
    </h2>
  )

  return (
    <div
      role={picking ? 'checkbox' : 'link'}
      aria-checked={picking ? picked : undefined}
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || (picking && e.key === ' ')) {
          e.preventDefault()
          open()
        }
      }}
      style={{ animationDelay: `${delay}ms` }}
      className={`tadoku-card group animate-rise relative cursor-pointer overflow-hidden rounded-[10px] border bg-kami transition focus-visible:outline-2 focus-visible:outline-ai ${
        picked ? 'border-ai ring-1 ring-ai' : 'border-usu'
      } ${article.read && !picking ? 'opacity-55 hover:opacity-90' : ''}`}
    >
      {tint ? (
        <div className={`tint-${tint} relative overflow-hidden border-b border-[var(--edge)] bg-[var(--tint)] px-5 pt-5 pb-4 text-[var(--ink)]`}>
          <span aria-hidden className="pack-glyph absolute -right-[0.08em] -bottom-[0.28em] font-mincho text-[6.5rem] leading-none opacity-[0.11]">
            {glyphOf(article.title)}
          </span>
          <span className="relative text-[11px] tracking-[0.3em]">{folder!.name}</span>
          <div className="relative">{title}</div>
        </div>
      ) : (
        <div className="px-5 pt-4">
          <span className="text-[11px] tracking-[0.3em] text-ai">未归档</span>
          {title}
        </div>
      )}

      <div className={`px-5 pb-4 ${tint ? 'pt-3' : 'pt-0'}`}>
        {confirming ? (
          <div className="mt-2" onClick={(e) => e.stopPropagation()}>
            <p className="text-sm text-shu">删除「{stripFurigana(article.title)}」？删了就找不回来了。</p>
            <div className="mt-2.5 flex gap-3 text-xs">
              <button onClick={onDelete} className="rounded-sm bg-shu px-2.5 py-1 text-washi transition hover:opacity-85">
                确认删除
              </button>
              <button onClick={onCancelDelete} className="text-hai transition hover:text-sumi">
                取消
              </button>
            </div>
          </div>
        ) : (
          <p
            lang="ja"
            className="mt-2 line-clamp-3 font-mincho text-[0.95rem] leading-[2] text-sumi/75"
          >
            {article.excerpt}
          </p>
        )}
        <div className="mt-3.5 flex items-center gap-2.5 border-t border-usu pt-2.5 text-[11px] tabular-nums text-hai">
          <span>
            {article.length.toLocaleString()} 字 · {minutes(article.length)} 分钟
          </span>
          <span className="ml-auto truncate">{new Date(article.createdAt).toLocaleDateString('zh-CN')}</span>
          {article.read && <span className="shrink-0 tracking-[0.2em] text-ai">読了</span>}
        </div>
      </div>

      {picking ? (
        <span
          aria-hidden
          className={`absolute top-2.5 right-2.5 grid h-6 w-6 place-items-center rounded-full border text-xs ${
            picked ? 'border-ai bg-ai text-washi' : 'border-hai/60 bg-kami/80'
          }`}
        >
          {picked && '✓'}
        </span>
      ) : (
        !confirming && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-2.5 right-2.5 flex gap-0.5 rounded-full bg-kami/90 px-1 text-[11px] text-hai shadow-[0_1px_3px_rgb(0_0_0/0.08)] transition sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100"
          >
            <CardAction onClick={onToggleRead}>{article.read ? '未读' : '已读'}</CardAction>
            <Link to={`/reading/${article.id}/edit`} className="rounded-full px-2 py-1 transition hover:text-ai">
              编辑
            </Link>
            <CardAction onClick={onAskDelete} danger>
              删除
            </CardAction>
          </div>
        )
      )}
    </div>
  )
}

function CardAction({ onClick, danger = false, children }: { onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-2 py-1 transition ${danger ? 'hover:text-shu' : 'hover:text-ai'}`}
    >
      {children}
    </button>
  )
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-2.5 py-1 transition ${
        on ? 'border-sumi bg-sumi text-washi' : 'border-usu hover:border-hai hover:text-sumi'
      }`}
    >
      {children}
    </button>
  )
}

/** 带上选中的集和已读筛选。全部（null）不写进地址栏。 */
function withScope(
  scope: number | null,
  read: boolean | null,
  rest: Record<string, string>,
): Record<string, string> {
  return {
    ...(scope === null ? {} : { folder: String(scope) }),
    ...(read === null ? {} : { read: read ? '1' : '0' }),
    ...rest,
  }
}

/** 换页码、留着搜索词。第 1 页不写进地址栏，`/reading` 就是第一页。 */
function pageParams(params: URLSearchParams, page: number): URLSearchParams {
  const next = new URLSearchParams(params)
  if (page <= 1) next.delete('page')
  else next.set('page', String(page))
  return next
}

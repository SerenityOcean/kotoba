import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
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
import type { ArticleList, ArticleStats, ArticleSummary, FolderListing, Tint } from '../api'
import { useAuth } from '../auth-context'
import ArticleBatchImport from '../components/ArticleBatchImport'
import ArticleForm from '../components/ArticleForm'
import {
  BulkDelete,
  ContinueStrip,
  Fact,
  Facts,
  GlyphMark,
  Menu,
  MenuItem,
  MenuRule,
  Meter,
  MoreButton,
  PillSelect,
  SearchField,
  Seal,
  SectionRule,
  Segmented,
  Toolbar,
} from '../components/collection'
import FolderBar from '../components/FolderBar'
import Furigana from '../components/Furigana'
import MoveBar from '../components/MoveBar'
import Pagination from '../components/Pagination'
import Loading from '../components/Loading'
import { rememberListSearch, stripFurigana } from '../reading'
import { FINISHED, articlePosition, lastRead } from '../reading-progress'
import Bookshelf from '../tadoku/Bookshelf'
import { minutes } from '../tadoku/shelf'

const PAGE_SIZE = 20

/** 搜索框停手这么久才去查，免得每敲一个字发一次请求。 */
const SEARCH_DELAY = 300

/** 集的颜色：按集的 id 轮着来，同一个集永远是同一个颜色 */
const TINTS: readonly Tint[] = ['ai', 'take', 'kin', 'sakura']

const tintOf = (folderId: number | null): Tint | null => (folderId === null ? null : TINTS[folderId % TINTS.length])

/** 小下拉里「整理集」那一项的值：不是一个集，是打开集的管理 */
const MANAGE_FOLDERS = 'manage'

/**
 * 读过的文章。最上面一条「接着读」（这台设备上最近一篇读了一半的，没有就是最新一篇没读的），
 * 旁边是篇数、字数、读过几篇；下面是吸顶的工具条和一页卡片。
 *
 * 卡片一样高、一个样子：集的颜色只在左边一道细边和角上一个淡淡的大字上，不再有的带色块头、有的没有。
 * 按存进来的时间分成「这周 / 上周 / 更早」。没读的标题前一个朱点，读了一半底边一道进度线，读完盖「読了」。
 *
 * 翻页和搜索交给后端，页码、搜索词、选中的集和已读筛选放在地址栏里
 * （`?folder=2&page=3&q=…&read=0`）—— 点进一篇再回来，还停在原来那一页。folder 0 是没进任何集的。
 */
export default function ArticlesPage() {
  const location = useLocation()
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  // 地址栏里的页码从 1 数，人看着顺；后端从 0 数
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const q = params.get('q') ?? ''
  const folderParam = params.get('folder')
  const scope = folderParam !== null && /^\d+$/.test(folderParam) ? Number(folderParam) : null
  // read=1 只看读过的，read=0 只看没读的，不写是都要
  const readParam = params.get('read')
  const readFilter = readParam === '1' ? true : readParam === '0' ? false : null
  // 选中的是某个真的集：新存的文章进它；全部、未归档就不归档
  const targetFolder = scope !== null && scope !== UNFILED ? scope : undefined

  const [list, setList] = useState<ArticleList | null>(null)
  const [stats, setStats] = useState<ArticleStats | null>(null)
  const [readCount, setReadCount] = useState<number | null>(null)
  const [folders, setFolders] = useState<FolderListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // 存、删之后加一，列表和统计跟着重新取
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState(q)
  // 正在存一篇，还是在批量导入
  const [adding, setAdding] = useState<'one' | 'batch' | null>(null)
  const [managingFolders, setManagingFolders] = useState(false)
  // 管理（多选）：null 是没在选，否则是选中的文章 id
  const [picked, setPicked] = useState<Set<number> | null>(null)
  // 「⋯」开着的那张卡片
  const [menuFor, setMenuFor] = useState<number | null>(null)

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
    // 读过几篇：只要个总数，取一条就够
    fetchArticles(0, '', 1, scope ?? undefined, true)
      .then((result) => setReadCount(result.total))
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

  async function move(ids: number[], folderId: number | null) {
    try {
      await moveArticles(ids, folderId)
      setNotice(null)
      setError(null)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '挪动失败')
    }
  }

  async function remove(ids: number[]) {
    try {
      await Promise.all(ids.map((id) => deleteArticle(id)))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败')
    } finally {
      // 删到一半出错也要重取：删掉的不该还挂在列表上
      setVersion((v) => v + 1)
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

  const folderNames = new Map(folders?.folders.map((f) => [f.id, f.name]))
  const total = stats?.count ?? 0
  const unread = readCount === null ? undefined : Math.max(0, total - readCount)

  // 接着读：这台设备上最近一篇读了一半的；没有就是这一页最新一篇没读的
  const resume = lastRead(user?.id)
  const fresh = resume ? null : (list?.articles.find((a) => !a.read) ?? null)

  return (
    <div>
      {(resume || fresh || total > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
          {resume ? (
            <ContinueStrip
              to={`/reading/${resume.id}`}
              tint="sakura"
              mark={<GlyphMark glyph={glyphOf(resume.title)} />}
              eyebrow="続きから"
              title={resume.title}
              excerpt={resume.excerpt}
              line={
                <>
                  <Meter value={resume.position} tone="shu" className="w-28" />
                  {Math.round(resume.position * 100)}% · 还剩 {Math.max(1, minutes(resume.length * (1 - resume.position)))} 分钟
                </>
              }
              action="接着读"
            />
          ) : fresh ? (
            <ContinueStrip
              to={`/reading/${fresh.id}`}
              tint={tintOf(fresh.folderId) ?? 'sakura'}
              mark={<GlyphMark glyph={glyphOf(fresh.title)} />}
              eyebrow={`还没读　·　${fresh.folderId !== null ? (folderNames.get(fresh.folderId) ?? '未归档') : '未归档'}`}
              title={fresh.title}
              excerpt={fresh.excerpt}
              line={<>{fresh.length.toLocaleString()} 字 · 大约 {minutes(fresh.length)} 分钟</>}
              action="开始读"
            />
          ) : (
            <span />
          )}
          {total > 0 && (
            <Facts>
              <Fact value={total.toLocaleString('zh-CN')} label="篇" />
              <Fact value={(stats?.chars ?? 0).toLocaleString('zh-CN')} label="字" />
              {readCount !== null && <Fact value={readCount.toLocaleString('zh-CN')} label="读过" />}
            </Facts>
          )}
        </div>
      )}

      <Toolbar>
        {picked !== null && folders ? (
          <div className="w-full">
            <MoveBar
              kind="ARTICLE"
              listing={folders}
              count={picked.size}
              pageSize={list?.articles.length ?? 0}
              onSelectAll={() => setPicked(new Set(list?.articles.map((a) => a.id)))}
              onMove={async (folderId) => {
                await move([...picked], folderId)
                setPicked(null)
              }}
              onCancel={() => setPicked(null)}
              extra={
                <>
                  <button
                    onClick={() => picked.size > 0 && setRead([...picked], true).then(() => setPicked(null))}
                    className="text-xs text-hai transition hover:text-ai"
                  >
                    标成读过
                  </button>
                  <button
                    onClick={() => picked.size > 0 && setRead([...picked], false).then(() => setPicked(null))}
                    className="text-xs text-hai transition hover:text-ai"
                  >
                    标成没读
                  </button>
                  <BulkDelete count={picked.size} onDelete={() => remove([...picked]).then(() => setPicked(null))} />
                </>
              }
            />
          </div>
        ) : (
          <>
            <Segmented
              label="读没读过"
              value={readFilter}
              onChange={(value) => {
                setQuery('')
                setParams(withScope(scope, value, {}))
              }}
              options={[
                { value: null, label: '全部', count: total || undefined },
                { value: false, label: '未读', count: unread },
                { value: true, label: '已读', count: readCount ?? undefined },
              ]}
            />
            {total > 1 && (
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder="搜标题"
                hint={q !== '' && list ? `${list.total} 篇` : undefined}
              />
            )}
            {folders && (folders.folders.length > 0 || folders.total > 0) && (
              <PillSelect
                label="集"
                value={scope === null ? '' : String(scope)}
                onChange={(value) => {
                  if (value === MANAGE_FOLDERS) {
                    setManagingFolders((on) => !on)
                    return
                  }
                  setQuery('')
                  setParams(withScope(value === '' ? null : Number(value), readFilter, {}))
                }}
              >
                <option value="">全部的集</option>
                {folders.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
                <option value={String(UNFILED)}>未归档</option>
                <option value={MANAGE_FOLDERS}>{managingFolders ? '收起整理' : '整理集…'}</option>
              </PillSelect>
            )}
            <span className="ml-auto flex items-center gap-4">
              {folders && folders.unfiled > 0 && (
                <button onClick={handleFileImported} title="把导入过的资料包里的文章，按包归进集里" className="hidden transition hover:text-sumi md:inline">
                  按资料包整理
                </button>
              )}
              {list && list.articles.length > 0 && folders && (
                <button onClick={() => setPicked(new Set())} className="transition hover:text-sumi">
                  管理
                </button>
              )}
              <button
                onClick={() => {
                  setAdding(adding === 'batch' ? null : 'batch')
                  setError(null)
                }}
                className="transition hover:text-sumi"
              >
                批量导入
              </button>
              <button
                onClick={() => {
                  setAdding(adding === 'one' ? null : 'one')
                  setError(null)
                }}
                className="inline-flex items-center gap-1 rounded-full bg-sumi px-3.5 py-1.5 text-washi transition hover:opacity-85"
              >
                ＋ 存一篇
              </button>
            </span>
          </>
        )}
      </Toolbar>

      {managingFolders && folders && (
        <div className="mt-4">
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
        <section className="mt-5 rounded-[12px] border border-usu bg-kami p-5">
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

      {/* 工具条下面至少留一屏高：点「已读」后只剩几篇（或一篇没有）时，页面不会一下变矮，
          浏览器也就不会把滚动位置往回收、整页跳到顶上 —— 工具条还停在原处 */}
      <div className="min-h-svh">
        {notice && <p className="mt-4 text-sm text-hai">{notice}</p>}
        {error && <p className="mt-4 text-sm text-shu">{error}</p>}

        {!list ? (
          <Loading />
        ) : stats?.count === 0 ? (
          <p className="py-16 text-center text-sm leading-relaxed text-hai">
            {scope === null ? '还没有文章。把你最近读的那篇存进来，保存时会给全文加上振假名。' : '这个集里还没有文章。'}
          </p>
        ) : list.articles.length === 0 && readFilter !== null && q === '' ? (
          <p className="py-16 text-center text-sm text-hai">{readFilter ? '还没有读过的文章。' : '都读过了。'}</p>
        ) : list.articles.length === 0 && q !== '' ? (
          <p className="py-16 text-center text-sm text-hai">没有标题包含「{q}」的文章。</p>
        ) : (
          <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-4">
            {groupByWeek(list.articles).map(([label, articles]) => [
              <SectionRule key={label} label={label} />,
              ...articles.map((article, i) => (
                <ArticleCard
                  key={article.id}
                  article={article}
                  delay={Math.min(i, 8) * 45}
                  folderName={article.folderId !== null ? (folderNames.get(article.folderId) ?? null) : null}
                  position={articlePosition(user?.id, article.id)}
                  folders={folders}
                  picking={picked !== null}
                  picked={picked?.has(article.id) ?? false}
                  menuOpen={menuFor === article.id}
                  onMenu={(open) => setMenuFor(open ? article.id : null)}
                  onPick={() => togglePick(article.id)}
                  onToggleRead={() => setRead([article.id], !article.read)}
                  onMove={(folderId) => move([article.id], folderId)}
                  onDelete={() => remove([article.id])}
                />
              )),
            ])}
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

        {/* 自己放进来的书（EPUB、PDF、TXT），只存在这台设备上 */}
        <div className="mt-16">
          <Bookshelf />
        </div>
      </div>
    </div>
  )
}

/** 封面角上压的字：标题里第一个汉字，没有就第一个字 */
function glyphOf(title: string): string {
  const plain = stripFurigana(title)
  return plain.match(/[一-鿿]/)?.[0] ?? [...plain][0] ?? '文'
}

/** 这周（从周一算）、上周、更早。列表本来就是新的在前，分段不改顺序 */
function groupByWeek(articles: ArticleSummary[]): [string, ArticleSummary[]][] {
  const today = new Date()
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7))
  const lastMonday = new Date(monday.getTime() - 7 * 86400000)
  const groups: [string, ArticleSummary[]][] = []
  for (const article of articles) {
    const at = new Date(article.createdAt)
    const label = at >= monday ? '这周' : at >= lastMonday ? '上周' : '更早'
    const last = groups[groups.length - 1]
    if (last && last[0] === label) last[1].push(article)
    else groups.push([label, [article]])
  }
  return groups
}

/**
 * 一篇文章一张卡。一样高，一个样子：集名（没读的前面一个朱点）、标题两行、开头三行、字数和日期。
 * 集的颜色只在左边一道细边和角上一个淡淡的大字。读了一半，底边一道进度线；读完盖「読了」。
 * 右上角「⋯」：打开、编辑、挪到哪个集、标成读过 / 没读、删除（再点一下才删）。
 */
function ArticleCard({
  article,
  delay,
  folderName,
  position,
  folders,
  picking,
  picked,
  menuOpen,
  onMenu,
  onPick,
  onToggleRead,
  onMove,
  onDelete,
}: {
  article: ArticleSummary
  delay: number
  folderName: string | null
  /** 这台设备上读到哪儿，没读过是 null */
  position: number | null
  folders: FolderListing | null
  picking: boolean
  picked: boolean
  menuOpen: boolean
  onMenu: (open: boolean) => void
  onPick: () => void
  onToggleRead: () => void
  onMove: (folderId: number | null) => void
  onDelete: () => void
}) {
  const navigate = useNavigate()
  const [menu, setMenu] = useState<'main' | 'move' | 'delete'>('main')
  const tint = tintOf(article.folderId)
  const open = () => (picking ? onPick() : navigate(`/reading/${article.id}`))
  const halfway = position !== null && position < FINISHED
  // 读完：这台设备上读到了底；没在这台设备上读过的，就看后端记的「打开过」
  const finished = position !== null ? position >= FINISHED : article.read
  const close = () => {
    onMenu(false)
    setMenu('main')
  }

  return (
    <div
      role={picking ? 'checkbox' : 'link'}
      aria-checked={picking ? picked : undefined}
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || (picking && e.key === ' ')) {
          e.preventDefault()
          open()
        }
      }}
      style={{ animationDelay: `${delay}ms` }}
      className={`${tint ? `tint-${tint}` : ''} group animate-rise relative flex h-[15.5rem] cursor-pointer flex-col rounded-[12px] border bg-kami pt-4 pr-5 pb-3.5 pl-6 transition duration-500 hover:-translate-y-[3px] hover:shadow-[0_18px_36px_-20px_rgb(0_0_0/0.34)] focus-visible:outline-2 focus-visible:outline-ai ${
        picked ? 'border-ai ring-1 ring-ai' : 'border-usu hover:border-hai/50'
      } ${finished && !picking && !menuOpen ? 'opacity-70 hover:opacity-100' : ''} ${menuOpen ? 'z-10' : ''}`}
    >
      {/* 左边一道细边（集的颜色）、角上的大字、底边的进度线都裁在卡片里；菜单不裁，能伸出卡片外 */}
      <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[11px]">
        <span className={`absolute inset-y-0 left-0 w-1 ${tint ? 'bg-[var(--ink)] opacity-55' : 'bg-usu'}`} />
        <span
          className={`absolute -right-[0.05em] -bottom-[0.28em] font-mincho text-[6rem] leading-none opacity-[0.06] transition duration-700 group-hover:-translate-y-1 group-hover:-rotate-3 group-hover:opacity-10 ${
            tint ? 'text-[var(--ink)]' : 'text-sumi'
          }`}
        >
          {glyphOf(article.title)}
        </span>
        {halfway && (
          <span className="absolute right-0 bottom-0 left-1 h-[2px]">
            <span className="block h-full bg-ai/80" style={{ width: `${Math.round(position * 100)}%` }} />
          </span>
        )}
      </span>

      <span className={`flex items-center gap-2 text-[10px] tracking-[0.28em] ${tint ? 'text-[var(--ink)]' : 'text-hai'}`}>
        {!article.read && <span title="还没读" className="h-1.5 w-1.5 rounded-full bg-shu" />}
        {folderName ?? '未归档'}
      </span>
      <h2
        lang="ja"
        className="mt-2 line-clamp-2 pr-7 font-mincho text-[1.15rem] leading-[1.75] tracking-[0.04em] text-sumi [&_rt]:text-[0.45em]"
      >
        <Furigana text={article.title} />
      </h2>
      <p lang="ja" className="mt-1.5 line-clamp-3 font-mincho text-[0.9rem] leading-[1.95] text-sumi/70">
        {article.excerpt}
      </p>
      <div className="mt-auto flex items-center gap-2.5 border-t border-usu pt-2.5 text-[11px] tabular-nums text-hai">
        <span>{article.length.toLocaleString()} 字</span>
        <span>{minutes(article.length)} 分钟</span>
        {halfway && <span className="text-ai">读到 {Math.round(position * 100)}%</span>}
        <span className="ml-auto">{new Date(article.createdAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</span>
      </div>
      {picking ? (
        <span
          aria-hidden
          className={`absolute top-3 right-3 grid h-5 w-5 place-items-center rounded-full border-[1.5px] text-[11px] ${
            picked ? 'border-ai bg-ai text-washi' : 'border-hai bg-kami'
          }`}
        >
          {picked && '✓'}
        </span>
      ) : (
        <>
          {finished && (
            // 宽屏上朱印压着「⋯」，指过来时淡出露出菜单；手机没有「指过来」，朱印让到「⋯」左边
            <Seal className={`absolute top-3.5 right-3.5 transition [@media(hover:none)]:right-12 ${menuOpen ? 'opacity-0' : 'group-hover:opacity-0'}`}>
              読<br />了
            </Seal>
          )}
          <span className="absolute top-2.5 right-2.5">
            <MoreButton open={menuOpen} onClick={() => (menuOpen ? close() : onMenu(true))} label={`「${stripFurigana(article.title)}」的更多操作`} />
          </span>
          {menuOpen && (
            <Menu onClose={close}>
              {menu === 'main' && (
                <>
                  <MenuItem onClick={() => navigate(`/reading/${article.id}`)}>打开</MenuItem>
                  <MenuItem onClick={() => navigate(`/reading/${article.id}/edit`)}>编辑</MenuItem>
                  {folders && (
                    <MenuItem onClick={() => setMenu('move')}>
                      挪到… <span className="text-hai">›</span>
                    </MenuItem>
                  )}
                  <MenuItem
                    onClick={() => {
                      close()
                      onToggleRead()
                    }}
                  >
                    {article.read ? '标成没读' : '标成读过'}
                  </MenuItem>
                  <MenuRule />
                  <MenuItem danger onClick={() => setMenu('delete')}>
                    删除
                  </MenuItem>
                </>
              )}
              {menu === 'move' && folders && (
                <>
                  <MenuItem onClick={() => setMenu('main')}>
                    <span className="text-xs text-hai">‹ 挪到哪个集</span>
                  </MenuItem>
                  {folders.folders.map((f) => (
                    <MenuItem
                      key={f.id}
                      disabled={f.id === article.folderId}
                      onClick={() => {
                        close()
                        onMove(f.id)
                      }}
                    >
                      <span className="truncate">{f.name}</span>
                      {f.id === article.folderId && <span className="text-xs">在这儿</span>}
                    </MenuItem>
                  ))}
                  <MenuItem
                    disabled={article.folderId === null}
                    onClick={() => {
                      close()
                      onMove(null)
                    }}
                  >
                    未归档
                  </MenuItem>
                </>
              )}
              {menu === 'delete' && (
                <div className="px-3.5 py-1.5">
                  <p className="text-xs leading-relaxed text-hai">删了就找不回来了。</p>
                  <div className="mt-2.5 flex items-baseline gap-3 text-xs">
                    <button
                      onClick={() => {
                        close()
                        onDelete()
                      }}
                      className="rounded-sm bg-shu px-2.5 py-1 text-washi transition hover:opacity-85"
                    >
                      确认删除
                    </button>
                    <button onClick={() => setMenu('main')} className="text-hai transition hover:text-sumi">
                      不删了
                    </button>
                  </div>
                </div>
              )}
            </Menu>
          )}
        </>
      )}
    </div>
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

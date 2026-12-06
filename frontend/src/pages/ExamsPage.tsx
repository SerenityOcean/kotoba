import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { UNFILED, deleteExam, fetchExams, fetchFolders, moveExams, setExamReviewed } from '../api'
import type { ExamSummary, FolderListing } from '../api'
import { useAuth } from '../auth-context'
import ExamImport from '../components/ExamImport'
import FolderBar from '../components/FolderBar'
import MoveBar from '../components/MoveBar'
import ReviewedStamp from '../components/ReviewedStamp'
import { Chip } from '../components/chips'
import { answeredLocally, draftKey, readDraft } from '../exam-draft'
import Loading from '../components/Loading'

/** 「2015年7月」排在「2015年12月」前面：数字按大小比，不按字符 */
const byTitle = new Intl.Collator('zh-CN', { numeric: true })

type Status = 'todo' | 'done' | 'wrong' | 'review'

const STATUS_FILTERS: [string, Status | null][] = [
  ['全部', null],
  ['未做', 'todo'],
  ['做过', 'done'],
  ['有错题', 'wrong'],
  ['待复习', 'review'],
]

/**
 * 盖过「复习过」戳，而且盖完没再做完过：戳是新的。又做完一遍，戳就淡下去。
 * 时间要解析了再比：后端给的小数位数不定（.1Z 和 .117447Z），按字符串比会比错
 */
function reviewedFresh(exam: ExamSummary): boolean {
  return (
    exam.reviewedAt !== null &&
    (exam.lastAttempt === null ||
      Date.parse(exam.lastAttempt.submittedAt) <= Date.parse(exam.reviewedAt))
  )
}

/** 有错题：最近一次做完还有没答对的。待复习：做完过，但没盖戳或戳是旧的 */
function matches(exam: ExamSummary, status: Status | null): boolean {
  switch (status) {
    case 'todo':
      return exam.attemptCount === 0
    case 'done':
      return exam.attemptCount > 0
    case 'wrong':
      return exam.lastAttempt !== null && exam.lastAttempt.correct < exam.lastAttempt.graded
    case 'review':
      return exam.attemptCount > 0 && !reviewedFresh(exam)
    default:
      return true
  }
}

/** 列表里难的排前面：最该回头看的是它们 */
const LEVEL_NAMES: [string, string][] = [
  ['3', '难'],
  ['2', '一般'],
  ['1', '简单'],
]

/**
 * 应试：导进来的真题。排版和阅读列表一个样 —— 一份一行，标题、题数，
 * 下面一行是做到哪儿、标了几道难题，再下面是导入日期。
 * 按标题排：一套真题按年份月份排下来，比按导入时间好找。
 * 选中的集和做题状态放在地址栏里（`?folder=2&status=wrong`，folder 0 是未归档）。卷子不多，按集筛在前端做。
 */
export default function ExamsPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const folderParam = params.get('folder')
  const scope = folderParam !== null && /^\d+$/.test(folderParam) ? Number(folderParam) : null
  const statusParam = params.get('status')
  const status = STATUS_FILTERS.find(([, value]) => value === statusParam)?.[1] ?? null
  // 选中的是某个真的集：新导入的卷子进它；全部、未归档就不归档
  const targetFolder = scope !== null && scope !== UNFILED ? scope : undefined
  const [exams, setExams] = useState<ExamSummary[] | null>(null)
  const [folders, setFolders] = useState<FolderListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 导入完的提醒（有几块没注上音）。单放：导入完列表会重新取，取成功会清掉 error
  const [notice, setNotice] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  // 正在确认删除的那份。删除要点两下：第一下只是问一句
  const [confirming, setConfirming] = useState<number | null>(null)
  // 多选挪集：null 是没在选，否则是选中的卷子 id
  const [picked, setPicked] = useState<Set<number> | null>(null)
  // 存、删之后加一，列表重新取
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  // 刚盖上戳的那份：只有它播一下按下去的动画，列表刚打开时已有的戳不动
  const [stamped, setStamped] = useState<number | null>(null)

  useEffect(() => {
    fetchExams()
      .then((list) => {
        setExams(list.toSorted((a, b) => byTitle.compare(a.title, b.title)))
        setError(null)
      })
      .catch((e) => setError(e instanceof Error ? e.message : '加载失败'))
  }, [version])

  useEffect(() => {
    fetchFolders('EXAM')
      .then(setFolders)
      .catch(() => {})
  }, [version])

  const titles = useMemo(() => new Set(exams?.map((exam) => exam.title)), [exams])

  function togglePick(id: number) {
    setPicked((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function patchExam(id: number, reviewedAt: string | null) {
    setExams((list) => list?.map((exam) => (exam.id === id ? { ...exam, reviewedAt } : exam)) ?? null)
  }

  /** 盖戳、撤戳先在页面上改，后端没存上再改回去 */
  async function toggleReviewed(exam: ExamSummary) {
    const reviewing = exam.reviewedAt === null
    patchExam(exam.id, reviewing ? new Date().toISOString() : null)
    setStamped(reviewing ? exam.id : null)
    try {
      patchExam(exam.id, await setExamReviewed(exam.id, reviewing))
    } catch (e) {
      patchExam(exam.id, exam.reviewedAt)
      setError(e instanceof Error ? e.message : '保存失败')
    }
  }

  async function handleDelete(id: number) {
    try {
      await deleteExam(id)
      setConfirming(null)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败')
    }
  }

  const keyword = query.trim()
  // 当前集里的卷子：统计、搜索都只看它们
  const inScope = exams?.filter(
    (exam) =>
      scope === null || (scope === UNFILED ? exam.folderId === null : exam.folderId === scope),
  )
  const shown =
    inScope?.filter((exam) => matches(exam, status) && exam.title.includes(keyword)) ?? []
  const folderNames = new Map(folders?.folders.map((f) => [f.id, f.name]))
  const latest = inScope?.reduce<string | null>(
    (max, exam) => (max === null || exam.createdAt > max ? exam.createdAt : max),
    null,
  )

  return (
    <div>
      {folders && (folders.total > 0 || folders.folders.length > 0) && (
        <FolderBar
          kind="EXAM"
          listing={folders}
          scope={scope}
          onSelect={(next) => {
            setQuery('')
            setParams({
              ...(next === null ? {} : { folder: String(next) }),
              ...(status === null ? {} : { status }),
            })
          }}
          onChanged={() => setVersion((v) => v + 1)}
          onError={setError}
        />
      )}

      {inScope && inScope.length > 0 && (
        <section className="mb-8 border-b border-usu pb-6">
          <div className="flex items-end gap-10">
            <Stat label="卷子" value={inScope.length} accent />
            <Stat label="题目" value={inScope.reduce((sum, exam) => sum + exam.questionCount, 0)} />
            {latest && (
              <div>
                <div className="font-mincho text-2xl tabular-nums text-sumi">
                  {new Date(latest).toLocaleDateString('zh-CN', {
                    month: 'numeric',
                    day: 'numeric',
                  })}
                </div>
                <div className="mt-1 text-xs tracking-wider text-hai">最近导入</div>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="mb-8 border-b border-usu pb-8">
        {importing ? (
          <ExamImport
            existingTitles={titles}
            folderId={targetFolder}
            onImported={(count, plain) => {
              setNotice(
                plain > 0 ? `导入了 ${count} 份，但有 ${plain} 块没能注音，那几块是原样存的` : null,
              )
              setVersion((v) => v + 1)
            }}
            onCancel={() => setImporting(false)}
          />
        ) : (
          <button
            onClick={() => {
              setImporting(true)
              setError(null)
              setNotice(null)
            }}
            className="rounded-sm border border-sumi px-5 py-2.5 text-sm transition hover:bg-sumi hover:text-washi"
          >
            导入真题
          </button>
        )}
        {!importing && picked === null && exams && exams.length > 0 && folders && (
          <button
            onClick={() => setPicked(new Set())}
            className="ml-4 text-sm text-hai transition hover:text-sumi"
          >
            多选挪集
          </button>
        )}

        {notice && <p className="mt-3 text-sm text-shu">{notice}</p>}
        {error && <p className="mt-3 text-sm text-shu">{error}</p>}
      </section>

      {inScope && inScope.length > 0 && (
        <div className="mb-4 flex gap-5">
          {STATUS_FILTERS.map(([label, value]) => (
            <Chip
              key={label}
              active={status === value}
              onClick={() => {
                const next = new URLSearchParams(params)
                if (value === null) next.delete('status')
                else next.set('status', value)
                setParams(next)
              }}
            >
              {label}
            </Chip>
          ))}
        </div>
      )}

      {inScope && inScope.length > 1 && (
        <div className="mb-2 flex items-baseline gap-4 border-b border-usu pb-1.5 focus-within:border-ai">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="按标题搜索"
            className="min-w-0 flex-1 bg-transparent text-sm placeholder:text-hai/40 focus:outline-none"
          />
          {keyword !== '' && shown.length > 0 && (
            <span className="shrink-0 text-xs tabular-nums text-hai">找到 {shown.length} 份</span>
          )}
        </div>
      )}

      {picked !== null && folders && (
        <MoveBar
          kind="EXAM"
          listing={folders}
          count={picked.size}
          pageSize={shown.length}
          onSelectAll={() => setPicked(new Set(shown.map((e) => e.id)))}
          onMove={async (folderId) => {
            try {
              await moveExams([...picked], folderId)
              setPicked(null)
              setError(null)
              setVersion((v) => v + 1)
            } catch (e) {
              setError(e instanceof Error ? e.message : '挪动失败')
            }
          }}
          onCancel={() => setPicked(null)}
        />
      )}

      {!exams ? (
        !error && <Loading />
      ) : exams.length === 0 ? (
        <p className="py-10 text-center text-sm leading-relaxed text-hai">
          还没有卷子。把读解、言語知識真题的 .docx
          导进来，就能逐题练：选完马上对答案，还能给每道题标难度。
        </p>
      ) : inScope?.length === 0 ? (
        <p className="py-10 text-center text-sm text-hai">这个集里还没有卷子。</p>
      ) : shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-hai">
          {keyword !== '' ? `没有标题包含「${keyword}」的卷子。` : '没有符合的卷子。'}
        </p>
      ) : (
        <ul>
          {shown.map((exam) => (
            <li key={exam.id} className="group relative border-b border-usu py-4">
              <div className="flex items-baseline gap-3">
                {picked !== null && (
                  <input
                    type="checkbox"
                    checked={picked.has(exam.id)}
                    onChange={() => togglePick(exam.id)}
                    aria-label={`选中「${exam.title}」`}
                    className="shrink-0 accent-ai"
                  />
                )}
                <Link
                  to={`/exam/${exam.id}`}
                  className="min-w-0 flex-1 font-mincho text-lg transition hover:text-ai"
                >
                  {exam.title}
                </Link>
                <span className="shrink-0 text-xs tabular-nums text-hai">
                  {exam.questionCount} 题
                </span>
                {confirming === exam.id ? (
                  <span className="flex shrink-0 items-baseline gap-3 text-xs">
                    <button
                      onClick={() => handleDelete(exam.id)}
                      className="rounded-sm bg-shu px-2.5 py-1 text-washi transition hover:opacity-85"
                    >
                      确认删除
                    </button>
                    <button
                      onClick={() => setConfirming(null)}
                      className="text-hai transition hover:text-sumi"
                    >
                      取消
                    </button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirming(exam.id)}
                    className="shrink-0 text-xs text-hai transition hover:text-shu sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                  >
                    删除
                  </button>
                )}
              </div>
              {confirming === exam.id ? (
                <p className="mt-1 text-sm text-shu">
                  删除「{exam.title}」？做过的记录也一起删掉，找不回来。
                </p>
              ) : (
                <p className="mt-1 truncate pr-28 text-sm text-hai">
                  {progress(exam, readDraft(draftKey(user?.id, exam.id)))}
                </p>
              )}
              {confirming !== exam.id && user && (
                <button
                  onClick={() => toggleReviewed(exam)}
                  title={stampTitle(exam)}
                  aria-label={exam.reviewedAt === null ? '盖上复习过的戳' : '撤掉复习过的戳'}
                  aria-pressed={exam.reviewedAt !== null}
                  className="absolute right-12 bottom-3 rounded-sm"
                >
                  {exam.reviewedAt === null ? (
                    <span className="flex h-10 w-[104px] items-center justify-center rounded-sm border border-dashed border-hai/40 text-xs text-hai transition hover:border-shu hover:text-shu sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100">
                      盖章
                    </span>
                  ) : (
                    <ReviewedStamp
                      name={user.username}
                      fresh={reviewedFresh(exam)}
                      animate={stamped === exam.id}
                    />
                  )}
                </button>
              )}
              <p className="mt-1 pr-28 text-xs text-hai/70">
                {new Date(exam.createdAt).toLocaleDateString('zh-CN')}
                {scope === null && exam.folderId !== null && folderNames.has(exam.folderId) && (
                  <span className="ml-3">{folderNames.get(exam.folderId)}</span>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * 标题下面那一行：做到第几题、各档难度标了几题、做完过几遍。一样都没有就是「还没开始」。
 * 做到第几题看后端存的进度；本机接着后端那版做了还没存上去的，就看本机的。
 */
function progress(exam: ExamSummary, draft: ReturnType<typeof readDraft>): string {
  const parts: string[] = []
  const answered = (draft && answeredLocally(draft, exam.progressUpdatedAt)) ?? exam.answeredCount
  if (answered > 0) parts.push(`做到 ${answered} / ${exam.questionCount}`)
  const marked = LEVEL_NAMES.flatMap(([level, name]) =>
    exam.markCounts[level] ? [`${name} ${exam.markCounts[level]}`] : [],
  )
  if (marked.length > 0) parts.push(`标了 ${marked.join('、')}`)
  const last = exam.lastAttempt
  if (last) parts.push(`做完过 ${exam.attemptCount} 遍，上次 ${last.correct}/${last.graded}`)
  return parts.length > 0 ? parts.join(' · ') : '还没开始'
}

/** 戳上悬停的说明：哪天盖的，戳淡了是为什么，点一下会怎样 */
function stampTitle(exam: ExamSummary): string {
  if (exam.reviewedAt === null) return '复习完了就盖个章'
  const day = new Date(exam.reviewedAt).toLocaleDateString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
  })
  const stale = reviewedFresh(exam) ? '' : '，之后又做了一遍'
  return `${day} 复习过${stale}。点一下撤掉`
}

/** 和阅读页的统计块同一套观感 —— 大字号数字 + 小字标签。 */
function Stat({
  label,
  value,
  accent = false,
}: {
  label: string
  value: number
  accent?: boolean
}) {
  return (
    <div>
      <div className={`font-mincho text-4xl tabular-nums ${accent ? 'text-ai' : 'text-sumi'}`}>
        {value.toLocaleString('zh-CN')}
      </div>
      <div className="mt-1 text-xs tracking-wider text-hai">{label}</div>
    </div>
  )
}

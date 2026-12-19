import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  UNFILED,
  deleteExam,
  fetchExams,
  fetchFolders,
  moveExams,
  renameExam,
  setExamReviewed,
} from '../api'
import type { ExamSummary, FolderListing, Tint } from '../api'
import { useAuth } from '../auth-context'
import ExamImport from '../components/ExamImport'
import FolderBar from '../components/FolderBar'
import MoveBar from '../components/MoveBar'
import ReviewedStamp from '../components/ReviewedStamp'
import {
  BulkDelete,
  ContinueStrip,
  Fact,
  Facts,
  Menu,
  MenuItem,
  MenuRule,
  Meter,
  MoreButton,
  PillSelect,
  RingMark,
  SearchField,
  SectionRule,
  Segmented,
  Toolbar,
} from '../components/collection'
import { SORTS, groupBySession } from '../exam-groups'
import type { ExamGroup, ExamSort } from '../exam-groups'
import { answeredLocally, draftKey, readDraft } from '../exam-draft'
import Loading from '../components/Loading'

type Status = 'todo' | 'doing' | 'wrong' | 'review'

const STATUS_LABELS: [Status | null, string][] = [
  [null, '全部'],
  ['todo', '没做'],
  ['doing', '做到一半'],
  ['wrong', '有错题'],
  ['review', '待复习'],
]

/** 排法记在本机：换个设备回到默认的按考期 */
const SORT_KEY = 'kotoba:exam-sort'

/** 小下拉里「整理集」那一项的值：不是一个集，是打开集的管理 */
const MANAGE_FOLDERS = 'manage'

function readSort(): ExamSort {
  try {
    const stored = localStorage.getItem(SORT_KEY)
    return SORTS.some(([value]) => value === stored) ? (stored as ExamSort) : 'session'
  } catch {
    return 'session'
  }
}

/**
 * 盖过「复习过」戳，而且盖完没再做完过：戳是新的。又做完一遍，戳就淡下去。
 * 时间要解析了再比：后端给的小数位数不定（.1Z 和 .117447Z），按字符串比会比错
 */
function reviewedFresh(exam: ExamSummary): boolean {
  return (
    exam.reviewedAt !== null &&
    (exam.lastAttempt === null || Date.parse(exam.lastAttempt.submittedAt) <= Date.parse(exam.reviewedAt))
  )
}

/** 做到第几题：本机接着后端那版做了还没存上去的看本机，不然看后端存的进度 */
function answeredOf(exam: ExamSummary, userId: number | undefined): number {
  const draft = readDraft(draftKey(userId, exam.id))
  return (draft && answeredLocally(draft, exam.progressUpdatedAt)) ?? exam.answeredCount
}

function wrongOf(exam: ExamSummary): number {
  return exam.lastAttempt ? exam.lastAttempt.graded - exam.lastAttempt.correct : 0
}

/** 有错题：最近一次做完还有没答对的。待复习：有错题，但没盖戳或戳是旧的 */
function matches(exam: ExamSummary, status: Status | null, answered: number): boolean {
  switch (status) {
    case 'todo':
      return exam.attemptCount === 0 && answered === 0
    case 'doing':
      return answered > 0 && answered < exam.questionCount
    case 'wrong':
      return wrongOf(exam) > 0
    case 'review':
      return exam.attemptCount > 0 && wrongOf(exam) > 0 && !reviewedFresh(exam)
    default:
      return true
  }
}

/** 一期考试的季节：卡片的颜色和角上的字跟着它 */
function seasonOf(period: string | null): { glyph: string; tint: Tint } {
  const month = period ? Number(period.split('.')[1]) : 0
  if (month >= 3 && month <= 5) return { glyph: '春', tint: 'sakura' }
  if (month >= 6 && month <= 8) return { glyph: '夏', tint: 'take' }
  if (month >= 9 && month <= 11) return { glyph: '秋', tint: 'kin' }
  if (month === 12 || month === 1 || month === 2) return { glyph: '冬', tint: 'ai' }
  return { glyph: '試', tint: 'kin' }
}

/** 「言語知識（問題1–9）」→ 名字「言語知識」和括号里那截「問題1–9」 */
function splitLabel(label: string): [string, string] {
  const match = /^(.*?)\s*[（(](.*)[）)]\s*$/.exec(label)
  return match ? [match[1], match[2]] : [label, '']
}

/**
 * 应试：导进来的真题。最上面一条「接着做」（做到一半的那份，没有就是最新一期没做的），
 * 旁边是卷子数、最近正确率、错题、待复习；下面一期考试一张卡片 ——
 * 同一期的言語知識、読解在一张卡里各一行，各自一根进度条、一个分数。卡片的颜色和角上的字跟着季节。
 *
 * 默认按考期排、按年份分段；也能按最近导入、最近做过排。行尾「⋯」改标题、挪集、盖章、删除；
 * 「管理」多选后一起挪或删。选中的集和做题状态放在地址栏里（`?folder=2&status=wrong`，folder 0 是未归档）。
 */
export default function ExamsPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const folderParam = params.get('folder')
  const scope = folderParam !== null && /^\d+$/.test(folderParam) ? Number(folderParam) : null
  const statusParam = params.get('status')
  const status = STATUS_LABELS.find(([value]) => value === statusParam)?.[0] ?? null
  // 选中的是某个真的集：新导入的卷子进它；全部、未归档就不归档
  const targetFolder = scope !== null && scope !== UNFILED ? scope : undefined
  const [exams, setExams] = useState<ExamSummary[] | null>(null)
  const [folders, setFolders] = useState<FolderListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 导入完的提醒（有几块没注上音）。单放：导入完列表会重新取，取成功会清掉 error
  const [notice, setNotice] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [managingFolders, setManagingFolders] = useState(false)
  // 管理（多选）：null 是没在选，否则是选中的卷子 id
  const [picked, setPicked] = useState<Set<number> | null>(null)
  // 存、删之后加一，列表重新取
  const [version, setVersion] = useState(0)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<ExamSort>(readSort)
  // 刚盖上戳的那期：只有它播一下按下去的动画，列表刚打开时已有的戳不动
  const [stamped, setStamped] = useState<string | null>(null)
  // 「⋯」开着的那一行
  const [menuFor, setMenuFor] = useState<number | null>(null)

  useEffect(() => {
    fetchExams()
      .then((list) => {
        setExams(list)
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
  const answered = useMemo(
    () => new Map(exams?.map((exam) => [exam.id, answeredOf(exam, user?.id)])),
    [exams, user?.id],
  )

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params)
    if (value === null) next.delete(key)
    else next.set(key, value)
    setParams(next)
  }

  function changeSort(next: ExamSort) {
    setSort(next)
    try {
      localStorage.setItem(SORT_KEY, next)
    } catch {
      // 存不了就只管这一次
    }
  }

  function togglePick(id: number) {
    setPicked((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function patchExam(id: number, patch: Partial<ExamSummary>) {
    setExams((list) => list?.map((exam) => (exam.id === id ? { ...exam, ...patch } : exam)) ?? null)
  }

  /** 盖戳、撤戳先在页面上改，后端没存上再改回去 */
  async function toggleReviewed(exam: ExamSummary, groupKey: string) {
    const reviewing = exam.reviewedAt === null
    patchExam(exam.id, { reviewedAt: reviewing ? new Date().toISOString() : null })
    setStamped(reviewing ? groupKey : null)
    try {
      patchExam(exam.id, { reviewedAt: await setExamReviewed(exam.id, reviewing) })
    } catch (e) {
      patchExam(exam.id, { reviewedAt: exam.reviewedAt })
      setError(e instanceof Error ? e.message : '保存失败')
    }
  }

  async function rename(exam: ExamSummary, title: string) {
    patchExam(exam.id, { title })
    try {
      await renameExam(exam.id, title)
      setError(null)
    } catch (e) {
      patchExam(exam.id, { title: exam.title })
      setError(e instanceof Error ? e.message : '改不了标题')
    }
  }

  async function move(ids: number[], folderId: number | null) {
    try {
      await moveExams(ids, folderId)
      setError(null)
      setVersion((v) => v + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : '挪动失败')
    }
  }

  async function remove(ids: number[]) {
    try {
      await Promise.all(ids.map((id) => deleteExam(id)))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败')
    } finally {
      // 删到一半出错也要重取：已经删掉的不该还挂在列表上
      setVersion((v) => v + 1)
    }
  }

  const keyword = query.trim()
  // 当前集里的卷子：统计、筛选的数都只看它们
  const inScope =
    exams?.filter(
      (exam) => scope === null || (scope === UNFILED ? exam.folderId === null : exam.folderId === scope),
    ) ?? []
  const done = (exam: ExamSummary) => answered.get(exam.id) ?? 0
  const counts = new Map(
    STATUS_LABELS.map(([value]) => [value, inScope.filter((exam) => matches(exam, value, done(exam))).length]),
  )
  const shown = inScope.filter((exam) => matches(exam, status, done(exam)) && exam.title.includes(keyword))
  const groups = orderGroups(groupBySession(shown), sort)

  // 接着做：做到一半、最近碰过的那份；没有就是最新一期里还没做的
  const doing = inScope
    .filter((exam) => done(exam) > 0 && done(exam) < exam.questionCount)
    .sort((a, b) => Date.parse(b.progressUpdatedAt ?? '0') - Date.parse(a.progressUpdatedAt ?? '0'))[0]
  const untouched = doing
    ? undefined
    : groupBySession(inScope)
        .flatMap((group) => group.items)
        .find(({ exam }) => exam.attemptCount === 0 && done(exam) === 0)?.exam
  const next = doing ?? untouched
  const nextGroup = next ? groupBySession([next])[0] : null

  // 旁边那几个数
  const recent = inScope
    .flatMap((exam) => (exam.lastAttempt ? [exam.lastAttempt] : []))
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
    .slice(0, 5)
  const graded = recent.reduce((sum, a) => sum + a.graded, 0)
  const rate = graded > 0 ? Math.round((recent.reduce((sum, a) => sum + a.correct, 0) / graded) * 100) : null
  const wrongTotal = inScope.reduce((sum, exam) => sum + wrongOf(exam), 0)

  let lastYear: string | null = null

  return (
    <div>
      {inScope.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
          {next && nextGroup ? (
            <ContinueStrip
              to={`/exam/${next.id}`}
              tint={seasonOf(nextGroup.period).tint}
              mark={<RingMark value={done(next)} total={next.questionCount} />}
              eyebrow={`${doing ? '接着做' : '还没做'}　·　${[nextGroup.series, nextGroup.period].filter(Boolean).join('　')}`}
              title={splitLabel(nextGroup.items[0].label)[0]}
              aside={splitLabel(nextGroup.items[0].label)[1] || undefined}
              line={
                doing ? (
                  <>
                    {done(next)} / {next.questionCount} · 下一题是第 {done(next) + 1} 题
                  </>
                ) : (
                  <>{next.questionCount} 题</>
                )
              }
              action={doing ? '继续答题' : '开始做'}
            />
          ) : (
            <span />
          )}
          <Facts>
            <Fact value={inScope.length} label="份卷子" />
            {rate !== null && <Fact value={`${rate}%`} label="最近正确率" />}
            {wrongTotal > 0 && <Fact value={wrongTotal} label="道错题" tone="shu" />}
            <Fact value={counts.get('review') ?? 0} label="待复习" />
          </Facts>
        </div>
      )}

      <Toolbar>
        {picked !== null && folders ? (
          <div className="w-full">
            <MoveBar
              kind="EXAM"
              listing={folders}
              count={picked.size}
              pageSize={shown.length}
              onSelectAll={() => setPicked(new Set(shown.map((e) => e.id)))}
              onMove={async (folderId) => {
                await move([...picked], folderId)
                setPicked(null)
              }}
              onCancel={() => setPicked(null)}
              extra={<BulkDelete count={picked.size} onDelete={() => remove([...picked]).then(() => setPicked(null))} />}
            />
          </div>
        ) : (
          <>
            {inScope.length > 0 && (
              <Segmented
                label="做题情况"
                value={status}
                onChange={(value) => setParam('status', value)}
                options={STATUS_LABELS.map(([value, label]) => ({ value, label, count: counts.get(value) }))}
              />
            )}
            {inScope.length > 1 && (
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder="搜卷子"
                hint={keyword !== '' ? `${shown.length} 份` : undefined}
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
                  setParam('folder', value === '' ? null : value)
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
            {inScope.length > 1 && (
              <PillSelect label="排序" value={sort} onChange={(value) => changeSort(value as ExamSort)}>
                {SORTS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </PillSelect>
            )}
            <span className="ml-auto flex items-center gap-4">
              {exams && exams.length > 0 && folders && (
                <button onClick={() => setPicked(new Set())} className="transition hover:text-sumi">
                  管理
                </button>
              )}
              <button
                onClick={() => {
                  setImporting((on) => !on)
                  setError(null)
                  setNotice(null)
                }}
                className="inline-flex items-center gap-1 rounded-full bg-sumi px-3.5 py-1.5 text-washi transition hover:opacity-85"
              >
                ＋ 导入真题
              </button>
            </span>
          </>
        )}
      </Toolbar>

      {managingFolders && folders && (
        <div className="mt-4">
          <FolderBar
            kind="EXAM"
            listing={folders}
            scope={scope}
            onSelect={(nextScope) => {
              setQuery('')
              setParam('folder', nextScope === null ? null : String(nextScope))
            }}
            onChanged={() => setVersion((v) => v + 1)}
            onError={setError}
          />
        </div>
      )}

      {importing && (
        <section className="mt-5 rounded-[12px] border border-usu bg-kami p-5">
          <ExamImport
            existingTitles={titles}
            folderId={targetFolder}
            onImported={(count, plain) => {
              setNotice(plain > 0 ? `导入了 ${count} 份，但有 ${plain} 块没能注音，那几块是原样存的` : null)
              setVersion((v) => v + 1)
            }}
            onCancel={() => setImporting(false)}
          />
        </section>
      )}

      <div className="min-h-svh">
        {notice && <p className="mt-4 text-sm text-shu">{notice}</p>}
        {error && <p className="mt-4 text-sm text-shu">{error}</p>}

        {!exams ? (
          !error && <Loading />
        ) : exams.length === 0 ? (
          <p className="py-16 text-center text-sm leading-relaxed text-hai">
            还没有卷子。把读解、言語知識真题的 .docx 导进来，就能逐题练：选完马上对答案，还能给每道题标难度。
          </p>
        ) : inScope.length === 0 ? (
          <p className="py-16 text-center text-sm text-hai">这个集里还没有卷子。</p>
        ) : shown.length === 0 ? (
          <p className="py-16 text-center text-sm text-hai">
            {keyword !== '' ? `没有标题包含「${keyword}」的卷子。` : '没有符合的卷子。'}
          </p>
        ) : (
          <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] items-start gap-5">
            {groups.flatMap((group, i) => {
              const year = sort === 'session' ? (group.period?.split('.')[0] ?? '其他') : null
              const rule = year !== null && year !== lastYear ? <SectionRule key={`y-${year}`} label={year} /> : null
              lastYear = year
              return [
                rule,
                <SessionCard
                  key={group.key || `other-${group.items[0].exam.id}`}
                  group={group}
                  delay={Math.min(i, 8) * 40}
                  username={user?.username ?? null}
                  stamped={stamped === group.key}
                  answeredOf={done}
                  folders={folders}
                  folderName={(id) => folders?.folders.find((f) => f.id === id)?.name ?? null}
                  picking={picked !== null}
                  picked={picked}
                  menuFor={menuFor}
                  onMenu={setMenuFor}
                  onPick={togglePick}
                  onRename={rename}
                  onMove={(exam, folderId) => move([exam.id], folderId)}
                  onReview={(exam) => toggleReviewed(exam, group.key)}
                  onDelete={(exam) => remove([exam.id])}
                />,
              ]
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * 卡片怎么排。按考期：新的在前（groupBySession 已经排好）；最近导入、最近做过：
 * 看这一期里最新的那份。认不出考期的卷子各自成一张卡，跟在后面。
 */
function orderGroups(groups: ExamGroup[], sort: ExamSort): ExamGroup[] {
  // 「其他」那组拆开，一份一张卡
  const split = groups.flatMap((group) =>
    group.period === null ? group.items.map((item) => ({ ...group, items: [item] })) : [group],
  )
  if (sort === 'session') return split
  const time = (group: ExamGroup) =>
    Math.max(
      ...group.items.map(({ exam }) =>
        sort === 'imported'
          ? Date.parse(exam.createdAt)
          : Math.max(
              exam.lastAttempt ? Date.parse(exam.lastAttempt.submittedAt) : 0,
              exam.progressUpdatedAt ? Date.parse(exam.progressUpdatedAt) : 0,
            ),
      ),
    )
  return split.toSorted((a, b) => time(b) - time(a))
}

/**
 * 一期考试一张卡。上面是季节色块：系列（JLPT N2）、大字的考期、一句做到哪儿，
 * 整期都复习过了右下角签上「复习过」的戳。下面每份卷子一行：名字、题数，右边分数或进度，
 * 一根进度条，错几题、做到第几题。点一行进那份卷子，行尾「⋯」管这一份。
 */
function SessionCard({
  group,
  delay,
  username,
  stamped,
  answeredOf,
  folders,
  folderName,
  picking,
  picked,
  menuFor,
  onMenu,
  onPick,
  onRename,
  onMove,
  onReview,
  onDelete,
}: {
  group: ExamGroup
  delay: number
  username: string | null
  stamped: boolean
  answeredOf: (exam: ExamSummary) => number
  folders: FolderListing | null
  folderName: (id: number) => string | null
  picking: boolean
  picked: Set<number> | null
  menuFor: number | null
  onMenu: (id: number | null) => void
  onPick: (id: number) => void
  onRename: (exam: ExamSummary, title: string) => void
  onMove: (exam: ExamSummary, folderId: number | null) => void
  onReview: (exam: ExamSummary) => void
  onDelete: (exam: ExamSummary) => void
}) {
  const { glyph, tint } = seasonOf(group.period)
  const exams = group.items.map((item) => item.exam)
  const finished = exams.filter((exam) => exam.attemptCount > 0).length
  const wrong = exams.reduce((sum, exam) => sum + wrongOf(exam), 0)
  const reviewed = finished > 0 && exams.filter((e) => e.attemptCount > 0).every((e) => e.reviewedAt !== null)
  const fresh = reviewed && exams.filter((e) => e.attemptCount > 0).every(reviewedFresh)
  const started = exams.some((exam) => answeredOf(exam) > 0 || exam.attemptCount > 0)
  const summary =
    finished === exams.length ? (exams.length > 1 ? '都做完了' : '做完了') : finished > 0 ? `做完 ${finished} 份` : started ? '做到一半' : '还没开始'
  const folders_ = [...new Set(exams.flatMap((e) => (e.folderId !== null ? [folderName(e.folderId)] : [])).filter(Boolean))]
  const imported = new Date(Math.max(...exams.map((e) => Date.parse(e.createdAt))))

  return (
    <article
      style={{ animationDelay: `${delay}ms` }}
      className={`animate-rise relative rounded-[14px] border border-usu bg-kami transition duration-500 hover:-translate-y-[3px] hover:shadow-[0_18px_36px_-20px_rgb(0_0_0/0.34)] ${
        menuFor !== null && exams.some((e) => e.id === menuFor) ? 'z-10' : ''
      }`}
    >
      <div className={`tint-${tint} relative overflow-hidden rounded-t-[13px] border-b border-[var(--edge)] bg-[var(--tint)] px-5 pt-4 pb-3.5 text-[var(--ink)]`}>
        <span aria-hidden className="pointer-events-none absolute top-[-0.35rem] right-1 font-mincho text-[5.5rem] leading-none opacity-[0.14]">
          {glyph}
        </span>
        <p className="text-[10px] tracking-[0.3em]">{group.series || (group.period ? 'JLPT' : '其他')}</p>
        {group.period ? (
          <p className="mt-1 font-mincho text-[2rem] leading-tight tracking-[0.04em] tabular-nums">
            {group.period.split('.')[0]}
            <span className="ml-0.5 text-[0.9rem]">.{group.period.split('.')[1]}</span>
          </p>
        ) : (
          <p className="mt-1.5 line-clamp-2 pr-10 font-mincho text-lg leading-snug">{group.items[0].label}</p>
        )}
        <p className="mt-1.5 text-[11px] opacity-85">
          {summary}
          {wrong > 0 && <span>　·　错 {wrong} 题</span>}
        </p>
        {reviewed && username && (
          <span className="absolute right-2 bottom-1" title={fresh ? '这一期都复习过了' : '复习过，之后又做了一遍'}>
            <ReviewedStamp name={username} fresh={fresh} animate={stamped} />
          </span>
        )}
      </div>

      {group.items.map(({ exam, label }) => (
        <PaperRow
          key={exam.id}
          exam={exam}
          label={group.period ? label : '这一份'}
          answered={answeredOf(exam)}
          folders={folders}
          picking={picking}
          picked={picked?.has(exam.id) ?? false}
          menuOpen={menuFor === exam.id}
          onMenu={(open) => onMenu(open ? exam.id : null)}
          onPick={() => onPick(exam.id)}
          onRename={(title) => onRename(exam, title)}
          onMove={(folderId) => onMove(exam, folderId)}
          onReview={() => onReview(exam)}
          onDelete={() => onDelete(exam)}
        />
      ))}

      <div className="flex justify-between gap-3 rounded-b-[13px] bg-usu/20 px-5 py-2.5 text-[11px] text-hai">
        <span className="tabular-nums">导入 {imported.toLocaleDateString('zh-CN')}</span>
        {folders_.length > 0 && <span className="truncate">{folders_.join('、')}</span>}
      </div>
    </article>
  )
}

function PaperRow({
  exam,
  label,
  answered,
  folders,
  picking,
  picked,
  menuOpen,
  onMenu,
  onPick,
  onRename,
  onMove,
  onReview,
  onDelete,
}: {
  exam: ExamSummary
  label: string
  answered: number
  folders: FolderListing | null
  picking: boolean
  picked: boolean
  menuOpen: boolean
  onMenu: (open: boolean) => void
  onPick: () => void
  onRename: (title: string) => void
  onMove: (folderId: number | null) => void
  onReview: () => void
  onDelete: () => void
}) {
  const navigate = useNavigate()
  const [menu, setMenu] = useState<'main' | 'move' | 'delete'>('main')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(exam.title)
  const [name, part] = splitLabel(label)
  const last = exam.lastAttempt
  const doing = answered > 0 && answered < exam.questionCount
  const wrong = wrongOf(exam)
  const close = () => {
    onMenu(false)
    setMenu('main')
  }
  const save = () => {
    const title = draft.trim()
    setEditing(false)
    if (title !== '' && title !== exam.title) onRename(title)
  }

  return (
    <div
      role={picking ? 'checkbox' : undefined}
      aria-checked={picking ? picked : undefined}
      onClick={() => {
        if (editing) return
        if (picking) onPick()
        else navigate(`/exam/${exam.id}`)
      }}
      className={`group relative grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-usu px-5 py-3.5 transition last-of-type:border-b-0 hover:bg-usu/30 ${
        picked ? 'bg-ai/[0.06]' : ''
      }`}
    >
      {editing ? (
        <input
          autoFocus
          value={draft}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') {
              setDraft(exam.title)
              setEditing(false)
            }
          }}
          maxLength={200}
          aria-label="卷子标题"
          className="col-span-2 min-w-0 border-b border-ai bg-transparent font-mincho text-base focus:outline-none"
        />
      ) : (
        <>
          <Link
            to={`/exam/${exam.id}`}
            onClick={(e) => {
              e.stopPropagation()
              if (picking) {
                e.preventDefault()
                onPick()
              }
            }}
            title={exam.title}
            lang="ja"
            className="flex min-w-0 items-baseline gap-2 font-mincho text-[1.05rem] tracking-[0.05em] text-sumi"
          >
            {picking && (
              <span
                aria-hidden
                className={`relative top-[0.1em] grid h-4 w-4 shrink-0 place-items-center self-center rounded-full border-[1.5px] font-ui text-[9px] ${
                  picked ? 'border-ai bg-ai text-washi' : 'border-hai'
                }`}
              >
                {picked && '✓'}
              </span>
            )}
            <span className="truncate">{name}</span>
            <span className="shrink-0 font-ui text-[11px] tracking-normal text-hai">
              {part && `${part} · `}
              {exam.questionCount} 题
            </span>
          </Link>
          <span className="flex items-center gap-1.5">
            {doing ? (
              <span className="font-mincho text-[1.05rem] tabular-nums text-ai">
                {answered}
                <span className="text-[0.7em] opacity-60"> / {exam.questionCount}</span>
              </span>
            ) : last ? (
              <span className={`font-mincho text-[1.05rem] tabular-nums ${last.correct / Math.max(1, last.graded) < 0.6 ? 'text-shu' : 'text-sumi'}`}>
                {last.correct}
                <span className="text-[0.7em] opacity-60"> / {last.graded}</span>
              </span>
            ) : (
              <span className="text-xs text-hai">没做</span>
            )}
            {!picking && (
              <span className="-mr-2">
                <MoreButton
                  open={menuOpen}
                  onClick={() => (menuOpen ? close() : onMenu(true))}
                  label={`「${exam.title}」的更多操作`}
                />
              </span>
            )}
          </span>
          <Meter
            value={doing ? answered / exam.questionCount : last ? 1 : 0}
            tone={doing ? 'ai' : 'take'}
            className="col-span-2 text-hai"
          />
          {(wrong > 0 || doing || exam.attemptCount > 1) && (
            <span className="col-span-2 flex flex-wrap gap-1.5 text-[11px] text-hai">
              {doing && (
                <span className="rounded-full border border-ai/35 px-2 text-ai">做到第 {answered} 题</span>
              )}
              {!doing && wrong > 0 && (
                <span className="rounded-full border border-shu/35 px-2 text-shu">错 {wrong}</span>
              )}
              {exam.attemptCount > 1 && <span className="rounded-full border border-usu px-2">做过 {exam.attemptCount} 遍</span>}
            </span>
          )}
        </>
      )}

      {menuOpen && (
        <Menu onClose={close}>
          {menu === 'main' && (
            <>
              <MenuItem
                onClick={() => {
                  close()
                  setDraft(exam.title)
                  setEditing(true)
                }}
              >
                改标题
              </MenuItem>
              {folders && (
                <MenuItem onClick={() => setMenu('move')}>
                  挪到… <span className="text-hai">›</span>
                </MenuItem>
              )}
              {exam.attemptCount > 0 && (
                <MenuItem
                  onClick={() => {
                    close()
                    onReview()
                  }}
                >
                  {exam.reviewedAt === null ? '盖「复习过」的章' : '撤掉复习章'}
                </MenuItem>
              )}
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
                  disabled={f.id === exam.folderId}
                  onClick={() => {
                    close()
                    onMove(f.id)
                  }}
                >
                  <span className="truncate">{f.name}</span>
                  {f.id === exam.folderId && <span className="text-xs">在这儿</span>}
                </MenuItem>
              ))}
              <MenuItem
                disabled={exam.folderId === null}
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
              <p className="text-xs leading-relaxed text-hai">做过的记录也一起删掉，找不回来。</p>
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
    </div>
  )
}

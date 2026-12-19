import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  createCard,
  deleteCard,
  fetchCards,
  fillReadings,
  fetchDecks,
  fetchStats,
  importCards,
  saveDailyNewLimit,
  parseImportText,
  updateCard,
} from '../api'
import type { Card, Deck, ImportResult, Stats } from '../api'
import DailyNew from '../components/DailyNew'
import QuoteBoard from '../components/QuoteBoard'
import AnkiImport from '../components/AnkiImport'
import { romajiToKana } from '../kana'
import Furigana from '../components/Furigana'
import DeckBar from '../components/DeckBar'
import Pagination from '../components/Pagination'
import { stripFurigana } from '../reading'
import Loading from '../components/Loading'

/**
 * 一页多少张。卡片一行很矮，给多一点，一屏翻得快。
 *
 * 分页只在前端切：卡片很短，几百上千张一次拉下来也不重；而搜索要剥掉
 * 注音、正反面一起比，留在前端做最简单，结果也和以前一模一样。
 */
const PAGE_SIZE = 50

/** 工具条下面展开的那块：新建一张、粘贴导入、Anki 导入，一次只开一个。 */
type Panel = 'new' | 'paste' | 'anki' | null

/** 列表上面那排按状态筛：全部 / 旧卡到期 / 新卡 / 学习中 / 难记。「今日」的待复习还算上今天的新词，这里的到期只数旧卡，所以写明 */
type Status = 'all' | 'due' | 'new' | 'learning' | 'hard'

const STATUS_LABELS: Record<Status, string> = {
  all: '全部',
  due: '旧卡到期',
  new: '新卡',
  learning: '学习中',
  hard: '难记',
}

/** 忘过这么多次就算难记 */
const HARD_LAPSES = 3

function isNew(card: Card) {
  return card.repetitions === 0 && card.lapses === 0
}

function matchesStatus(card: Card, status: Status, now: number): boolean {
  switch (status) {
    case 'all':
      return true
    case 'new':
      return isNew(card)
    case 'due':
      return !isNew(card) && new Date(card.dueAt).getTime() <= now
    case 'learning':
      return !isNew(card) && new Date(card.dueAt).getTime() > now
    case 'hard':
      return card.lapses >= HARD_LAPSES
  }
}

/**
 * 卡片页。列表每行只放认得出这张卡的东西：正面、读音、背面的第一段、
 * 什么时候该复习。其余的（完整背面、复习记录、编辑删除）点开这一行再看 ——
 * 几百张卡排在一起，每行都摊开就是一面墙。
 *
 * 原来首页上的复习统计也搬到了这里：左栏钉着「今日」（待复习、每天学几个新词、
 * 开始复习）和各个包的到期数，右栏是卡片。复习入口和要复习的那些卡在同一页。
 */
export default function CardsPage() {
  const [cards, setCards] = useState<Card[]>([])
  const [decks, setDecks] = useState<Deck[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [status, setStatus] = useState<Status>('all')
  // null = 看全部包
  const [deckId, setDeckId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const [panel, setPanel] = useState<Panel>(null)
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [importText, setImportText] = useState('')
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)

  const [query, setQuery] = useState('')
  // 从 1 数。换包、改搜索词都回到第一页
  const [page, setPage] = useState(1)
  // 换页后滚回列表开头（工具条那一行），不是回到页面最顶上
  const listTop = useRef<HTMLDivElement>(null)

  // 点开看详情的那张；编辑、确认删除都只发生在点开的那张上
  const [openId, setOpenId] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [editFront, setEditFront] = useState('')
  const [editBack, setEditBack] = useState('')
  const [editReading, setEditReading] = useState('')

  // 补读音：进行中时是已补张数，补完后换成一句结果
  const [filling, setFilling] = useState<number | null>(null)
  const [fillNote, setFillNote] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [nextDecks, nextCards, nextStats] = await Promise.all([
        fetchDecks(),
        fetchCards(deckId ?? undefined),
        fetchStats(),
      ])
      setDecks(nextDecks)
      setCards(nextCards)
      setStats(nextStats)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [deckId])

  useEffect(() => {
    load()
  }, [load])

  const selectedDeck = decks.find((d) => d.id === deckId) ?? null
  const deckNames = new Map(decks.map((d) => [d.id, d.name]))

  function togglePanel(next: Panel) {
    setPanel(panel === next ? null : next)
    setResult(null)
    setError(null)
  }

  async function handleCreate() {
    if (front.trim() === '') {
      setError('正面不能为空')
      return
    }
    try {
      await createCard(front, back, deckId ?? undefined)
      setFront('')
      setBack('')
      setError(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建失败')
    }
  }

  const parsed = parseImportText(importText)

  async function handleImport() {
    if (parsed.length === 0) return
    setImporting(true)
    setResult(null)
    try {
      setResult(await importCards(parsed, selectedDeck?.name))
      setImportText('')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败')
    } finally {
      setImporting(false)
    }
  }

  /**
   * 给还没读音的卡补读音（卡片自己带的读音优先，没有就查词典）。后端一次只做一批，
   * 这边接着往后翻，直到翻完，边翻边显示进度。
   */
  async function handleFillReadings() {
    setFilling(0)
    setFillNote(null)
    let filled = 0
    let missed = 0
    try {
      let afterId: number | undefined
      do {
        const batch = await fillReadings(afterId)
        filled += batch.filled
        missed += batch.missed
        setFilling(filled)
        afterId = batch.nextAfterId ?? undefined
      } while (afterId !== undefined)

      setFillNote(
        `补上了 ${filled} 张` +
          (missed > 0 ? `，${missed} 张词典里查不到，点开那张卡「编辑」手动填` : ''),
      )
      await load()
    } catch (e) {
      setFillNote(e instanceof Error ? `补读音失败：${e.message}` : '补读音失败')
    } finally {
      setFilling(null)
    }
  }

  /** 点开 / 收起一张。换一张时把编辑、确认删除都收回去。 */
  function toggleOpen(id: number) {
    setOpenId(openId === id ? null : id)
    setEditing(false)
    setConfirmingDelete(false)
  }

  function startEdit(card: Card) {
    setEditing(true)
    setConfirmingDelete(false)
    setEditFront(card.front)
    setEditBack(card.back ?? '')
    setEditReading(card.reading ?? '')
    setError(null)
  }

  async function saveEdit(id: number) {
    if (editFront.trim() === '') {
      setError('正面不能为空')
      return
    }
    try {
      await updateCard(id, editFront, editBack, editReading)
      setEditing(false)
      setError(null)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败')
    }
  }

  async function handleDelete(id: number) {
    try {
      await deleteCard(id)
      setOpenId(null)
      setConfirmingDelete(false)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败')
    }
  }

  // 打开页面那一刻的时间；到期、几天后都按它算，翻页时不会跳
  const [now] = useState(() => Date.now())

  const statusCounts = useMemo(() => {
    const counts: Record<Status, number> = { all: 0, due: 0, new: 0, learning: 0, hard: 0 }
    for (const card of cards) {
      for (const key of Object.keys(counts) as Status[]) {
        if (matchesStatus(card, key, now)) counts[key]++
      }
    }
    return counts
  }, [cards, now])

  const visible = useMemo(() => {
    let pool = cards.filter((c) => matchesStatus(c, status, now))
    // 看到期的卡时，最早到期的排前面
    if (status === 'due') {
      pool = [...pool].sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
    }
    const keyword = query.trim().toLowerCase()
    if (keyword === '') return pool
    // 剥掉注音再比：库里存的是「勉強[べんきょう]」，而你搜的是「勉強」
    const bare = (text: string | null) => stripFurigana(text ?? '').toLowerCase()
    return pool.filter(
      (c) =>
        bare(c.front).includes(keyword) ||
        bare(c.back).includes(keyword) ||
        (c.reading ?? '').includes(keyword),
    )
  }, [cards, query, status, now])

  // 删掉最后一页的最后一张之后，页码可能超出 —— 按现有的页数夹一下
  const totalPages = Math.ceil(visible.length / PAGE_SIZE)
  const currentPage = Math.min(page, Math.max(totalPages, 1))
  const shown = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  function selectDeck(id: number | null) {
    setDeckId(id)
    setPage(1)
    setOpenId(null)
  }

  const missingReadings = cards.filter((c) => c.readingMissing).length

  return (
    <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14">
      {/* 左栏：今日 + 包。宽屏时钉住，滚动列表时复习入口一直看得到 */}
      <aside className="mb-8 lg:sticky lg:top-6 lg:mb-0 lg:self-start">
        {stats && (
          <TodayCard
            stats={stats}
            deck={selectedDeck}
            onSaveLimit={async (limit) => {
              await saveDailyNewLimit(limit)
              await load()
            }}
          />
        )}
        {/* 宽屏：左栏里竖排，一行一个包、带到期数。手机上左栏排在列表上面，竖排的包会把卡片
            挤到第二屏以下，所以换成横着的一排 */}
        <div className="hidden lg:block">
          <h2 className="mt-8 mb-1 text-xs tracking-[0.3em] text-hai">包</h2>
          <DeckBar
            vertical
            decks={decks}
            deckId={deckId}
            allDue={stats?.dueToday}
            onSelect={selectDeck}
            onChanged={load}
            onError={setError}
          />
        </div>
        <div className="mt-6 lg:hidden">
          <DeckBar
            decks={decks}
            deckId={deckId}
            onSelect={selectDeck}
            onChanged={load}
            onError={setError}
          />
        </div>
      </aside>

      <div className="min-w-0">
        {/* 按状态筛 */}
        <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-sm">
          {(Object.keys(STATUS_LABELS) as Status[]).map((key) => (
            <button
              key={key}
              onClick={() => {
                setStatus(key)
                setPage(1)
                setOpenId(null)
              }}
              aria-pressed={status === key}
              className={`border-b pb-0.5 transition ${
                status === key
                  ? 'border-sumi text-sumi'
                  : 'border-transparent text-hai hover:text-sumi'
              }`}
            >
              {STATUS_LABELS[key]}
              <span className="ml-1 text-xs tabular-nums opacity-60">{statusCounts[key]}</span>
            </button>
          ))}
        </div>

        {/* 工具条：搜索在左，新建和导入在右 */}
        <div
          ref={listTop}
          className="flex scroll-mt-4 flex-wrap items-center gap-x-5 gap-y-3 border-b border-usu pb-3"
        >
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(1)
            }}
            placeholder="搜索正面、背面或读音"
            className="min-w-0 flex-1 basis-48 bg-transparent text-sm placeholder:text-hai/40 focus:outline-none"
          />
          <span className="shrink-0 text-xs tabular-nums text-hai">
            {query.trim() === '' && status === 'all'
              ? `${cards.length} 张`
              : `${visible.length} / ${cards.length} 张`}
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-4 text-sm">
            <button
              onClick={() => togglePanel('paste')}
              className={`transition hover:text-sumi ${panel === 'paste' || panel === 'anki' ? 'text-sumi' : 'text-hai'}`}
            >
              导入
            </button>
            <button
              onClick={() => togglePanel('new')}
              className={`rounded-sm border px-3 py-1 transition ${
                panel === 'new'
                  ? 'border-sumi bg-sumi text-washi'
                  : 'border-sumi hover:bg-sumi hover:text-washi'
              }`}
            >
              ＋ 新卡片
            </button>
          </span>
        </div>

        {panel === 'new' && (
          <section className="border-b border-usu py-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <label className="flex-1">
                <span className="mb-1 block text-xs tracking-wider text-hai">正面</span>
                <input
                  value={front}
                  onChange={(e) => setFront(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
                  placeholder="勉強"
                  autoFocus
                  className="w-full border-b border-usu bg-transparent pb-1.5 font-mincho text-xl placeholder:text-hai/40 focus:border-ai focus:outline-none"
                />
              </label>
              <label className="flex-1">
                <span className="mb-1 block text-xs tracking-wider text-hai">背面</span>
                <input
                  value={back}
                  onChange={(e) => setBack(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
                  placeholder="学习"
                  className="w-full border-b border-usu bg-transparent pb-1.5 text-lg placeholder:text-hai/40 focus:border-ai focus:outline-none"
                />
              </label>
              <button
                onClick={handleCreate}
                className="rounded-sm bg-ai px-5 py-2.5 text-sm text-washi transition hover:opacity-85"
              >
                添加
              </button>
            </div>
            <p className="mt-3 text-xs text-hai">
              存进「{selectedDeck?.name ?? '默认包'}」。正面写 勉強[べんきょう]
              就带注音，读音会自动填上
            </p>
          </section>
        )}

        {(panel === 'paste' || panel === 'anki') && (
          <section className="border-b border-usu py-5">
            <div className="mb-4 flex gap-5 text-sm">
              <PanelTab active={panel === 'paste'} onClick={() => setPanel('paste')}>
                粘贴文本
              </PanelTab>
              <PanelTab active={panel === 'anki'} onClick={() => setPanel('anki')}>
                Anki 牌组
              </PanelTab>
            </div>

            {panel === 'paste' ? (
              <>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={6}
                  placeholder={'勉強\t学习\n図書館\t图书馆\n静か\t安静'}
                  className="w-full resize-y border border-usu bg-transparent p-3 font-mono text-sm placeholder:text-hai/40 focus:border-ai focus:outline-none"
                />
                <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                  <button
                    onClick={handleImport}
                    disabled={parsed.length === 0 || importing}
                    className="rounded-sm bg-ai px-5 py-2.5 text-sm text-washi transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-30"
                  >
                    {importing ? '导入中…' : `导入 ${parsed.length} 张`}
                  </button>
                  <span className="text-xs text-hai">
                    一行一张，正面和背面用 Tab 或逗号分隔，存进「{selectedDeck?.name ?? '默认包'}」
                  </span>
                </div>
              </>
            ) : (
              <AnkiImport
                onImported={(imported) => {
                  // 导完直接切到那个包，省得还要自己找
                  selectDeck(imported.deckId)
                  setPanel(null)
                  load()
                }}
              />
            )}

            {result && (
              <p className="mt-3 text-sm">
                导入 <span className="text-ai">{result.imported}</span> 张到「{result.deckName}」
                {result.skipped > 0 && (
                  <span className="text-hai">
                    ，跳过 {result.skipped} 张（已存在）：
                    {result.skippedFronts.slice(0, 5).join('、')}
                    {result.skippedFronts.length > 5 && ' …'}
                  </span>
                )}
              </p>
            )}
          </section>
        )}

        {error && <p className="mt-3 text-sm text-shu">{error}</p>}

        {(missingReadings > 0 || filling !== null || fillNote) && (
          <p className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-hai">
            {filling !== null ? (
              <span>补读音中… 已补 {filling} 张</span>
            ) : (
              <>
                {fillNote && <span className="text-sumi">{fillNote}</span>}
                {missingReadings > 0 && (
                  <>
                    <span>{missingReadings} 张卡还没有读音，打字复习时会改成翻卡</span>
                    <button
                      onClick={handleFillReadings}
                      className="text-ai transition hover:underline"
                    >
                      补读音
                    </button>
                  </>
                )}
              </>
            )}
          </p>
        )}

        {loading ? (
          <Loading className="mt-6" />
        ) : cards.length === 0 ? (
          <p className="py-16 text-center text-sm text-hai">
            {selectedDeck
              ? `「${selectedDeck.name}」还是空的。`
              : '还没有卡片。读文章时选中一段拆解，勾一勾就能建卡；也可以点「＋ 新卡片」。'}
          </p>
        ) : visible.length === 0 ? (
          <p className="py-16 text-center text-sm text-hai">
            {query.trim() !== ''
              ? `没有包含「${query.trim()}」的卡片。`
              : status === 'due'
                ? '没有到期的旧卡。'
                : `没有${STATUS_LABELS[status]}的卡片。`}
          </p>
        ) : (
          <ul className="mt-1">
            {shown.map((card) => (
              <li key={card.id} className="border-b border-usu">
                <CardRow
                  card={card}
                  deckName={deckId === null ? deckNames.get(card.deckId) : undefined}
                  open={openId === card.id}
                  now={now}
                  onToggle={() => toggleOpen(card.id)}
                />

                {openId === card.id &&
                  (editing ? (
                    <EditForm
                      front={editFront}
                      back={editBack}
                      reading={editReading}
                      onFront={setEditFront}
                      onBack={setEditBack}
                      onReading={setEditReading}
                      onSave={() => saveEdit(card.id)}
                      onCancel={() => setEditing(false)}
                    />
                  ) : (
                    <CardDetail
                      card={card}
                      deckName={deckNames.get(card.deckId)}
                      confirmingDelete={confirmingDelete}
                      onEdit={() => startEdit(card)}
                      onAskDelete={() => setConfirmingDelete(true)}
                      onDelete={() => handleDelete(card.id)}
                      onCancelDelete={() => setConfirmingDelete(false)}
                    />
                  ))}
              </li>
            ))}
          </ul>
        )}

        <Pagination
          page={currentPage}
          totalPages={totalPages}
          onSelect={(n) => {
            setPage(n)
            setOpenId(null)
            listTop.current?.scrollIntoView()
          }}
        />
      </div>
    </div>
  )
}

/**
 * 左栏顶上那块「今日」。看全部时和原来的首页一样：待复习、其中旧卡新词、
 * 每天学几个新词（点数字改）、开始复习。选了某个包就只看这个包到期几张，
 * 按钮换成「复习这个包」—— 每天学几个是全局设置，那时不显示，免得以为是这个包的。
 * 全部清空之后，按钮的位置放一句话。
 */
function TodayCard({
  stats,
  deck,
  onSaveLimit,
}: {
  stats: Stats
  deck: Deck | null
  onSaveLimit: (limit: number | null) => Promise<void>
}) {
  const navigate = useNavigate()
  const due = deck ? deck.dueCount : stats.dueToday
  const allClear = stats.totalCards > 0 && stats.dueToday === 0

  return (
    <section className="rounded-sm border border-usu bg-kami p-5">
      <div className="flex items-baseline justify-between text-xs text-hai">
        <span className="tracking-[0.3em]">{deck ? '这个包' : '今日'}</span>
        <span>
          今天已复习 <span className="tabular-nums text-sumi">{stats.reviewedToday}</span>
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-3">
        <span className={`font-mincho text-5xl tabular-nums ${due > 0 ? 'text-ai' : 'text-sumi'}`}>
          {due}
        </span>
        <span className="text-xs tracking-wider text-hai">待复习</span>
      </div>

      {!deck && stats.totalCards > 0 && <DailyNew stats={stats} onSave={onSaveLimit} />}

      {stats.totalCards === 0 ? (
        <p className="mt-4 text-xs text-hai">还没有卡片，先在右边建几张。</p>
      ) : due > 0 ? (
        <button
          onClick={() => navigate(deck ? `/review?deck=${deck.id}` : '/review')}
          className="mt-5 block w-full rounded-sm bg-ai py-2.5 text-sm text-washi transition hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ai"
        >
          {deck ? '复习这个包' : '开始复习'}
        </button>
      ) : allClear ? (
        <div className="mt-5 border-t border-usu pt-4">
          <p className="mb-2 text-xs text-hai">今日已清空，明天再来。</p>
          <QuoteBoard compact />
        </div>
      ) : (
        <p className="mt-4 text-xs text-hai">这个包今天清空了。</p>
      )}
    </section>
  )
}

/** 只写着词性的一段：「名詞・サ変」「他動詞」「い形容詞」 */
const POS_ONLY =
  /^(?:(?:名詞|動詞|自動詞|他動詞|形容詞|い形容詞|な形容詞|形容動詞|副詞|連体詞|接続詞|感動詞|助詞|助動詞|代名詞|サ変|五段|一段|カ変|接尾辞|接頭辞|名|動|形)[・･、/／\s]*)+$/

/**
 * 背面常是「意思｜用法｜例句」一长串，列表里只露第一段。
 * Anki 词汇包的背面开头就是读音（「のぞく 他動詞 除去」），读音已经写在正面旁边了，
 * 这里再出现一次就是重复，去掉。
 */
function gist(back: string | null, reading: string | null): string {
  if (!back) return ''
  const readings = (reading?.split('／') ?? []).filter((r) => r !== '')
  // 一段就只是读音或者词性（「けいけん⏎名詞・サ変⏎经验，经历」）：跳过，露出意思那段
  for (const part of back.split(/[｜|\n]/)) {
    let text = stripFurigana(part).trim()
    if (POS_ONLY.test(text)) continue
    for (const r of readings) {
      if (text === r) {
        text = ''
        break
      }
      if (text.startsWith(r) && /^[\s　]/.test(text.slice(r.length))) {
        text = text.slice(r.length).trim()
        break
      }
    }
    if (text !== '') return text
  }
  return ''
}

/** 这张卡什么时候该复习：新卡 / 待复习 / 还有几天。 */
function dueLabel(card: Card, now: number): { text: string; due: boolean } {
  const due = new Date(card.dueAt).getTime()
  if (card.repetitions === 0 && card.lapses === 0) return { text: '新卡', due: false }
  if (due <= now) return { text: '待复习', due: true }
  const days = Math.ceil((due - now) / 86_400_000)
  return { text: days === 1 ? '明天' : `${days} 天后`, due: false }
}

/** 列表里的一行。整行都能点，点了展开详情。 */
function CardRow({
  card,
  deckName,
  open,
  now,
  onToggle,
}: {
  card: Card
  /** 看「全部」时才给，标出这张在哪个包 */
  deckName?: string
  open: boolean
  now: number
  onToggle: () => void
}) {
  const status = dueLabel(card, now)
  return (
    <button
      onClick={onToggle}
      aria-expanded={open}
      aria-label={`${stripFurigana(card.front)}${card.reading ? ` ${card.reading}` : ''}，${status.text}`}
      className="group flex w-full items-center gap-4 py-3.5 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2.5">
          <span
            lang="ja"
            className="font-mincho text-xl transition group-hover:text-ai sm:text-2xl"
          >
            {stripFurigana(card.front)}
          </span>
          {card.reading && (
            <span className="shrink-0 font-mincho text-sm text-hai">{card.reading}</span>
          )}
        </span>
        {/* 点开时下面的详情会把背面完整列出来，这一行就不重复了 */}
        {!open && (
          <span className="mt-0.5 block truncate text-sm text-hai">
            {gist(card.back, card.reading)}
          </span>
        )}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 text-xs">
        <span className={status.due ? 'text-ai' : 'text-hai'}>{status.text}</span>
        {deckName && (
          <span className="hidden max-w-[10em] truncate text-hai/60 sm:block">{deckName}</span>
        )}
      </span>
    </button>
  )
}

/** 点开之后：完整背面一段一行、读音、复习记录，还有编辑和删除。 */
function CardDetail({
  card,
  deckName,
  confirmingDelete,
  onEdit,
  onAskDelete,
  onDelete,
  onCancelDelete,
}: {
  card: Card
  deckName?: string
  confirmingDelete: boolean
  onEdit: () => void
  onAskDelete: () => void
  onDelete: () => void
  onCancelDelete: () => void
}) {
  const parts = (card.back ?? '').split(/[｜|\n]/).filter((p) => p.trim() !== '')
  return (
    <div className="mb-4 border-l-2 border-usu pl-4">
      {card.front.includes('[') && (
        <p lang="ja" className="mb-2 font-mincho text-lg leading-loose">
          <Furigana text={card.front} />
        </p>
      )}
      {parts.length > 0 ? (
        <ul className="space-y-1 text-sm leading-relaxed">
          {parts.map((part, i) => (
            <li key={i} className={i === 0 ? 'text-sumi' : 'text-hai'}>
              <Furigana text={part.trim()} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-hai">（无背面）</p>
      )}

      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-hai">
        {deckName && <span>{deckName}</span>}
        <span>读音 {card.reading ?? '—'}</span>
        <span>复习 {card.repetitions} 次</span>
        {card.lapses > 0 && <span>忘过 {card.lapses} 次</span>}
        <span>下次 {new Date(card.dueAt).toLocaleDateString('zh-CN')}</span>
      </p>

      <div className="mt-3 flex items-center gap-4 text-xs">
        {confirmingDelete ? (
          <>
            <span className="text-shu">删除这张卡？复习记录也会一起删掉</span>
            <button
              onClick={onDelete}
              className="rounded-sm bg-shu px-3 py-1 text-washi transition hover:opacity-85"
            >
              确认删除
            </button>
            <button onClick={onCancelDelete} className="text-hai transition hover:text-sumi">
              取消
            </button>
          </>
        ) : (
          <>
            <button onClick={onEdit} className="text-ai transition hover:underline">
              编辑
            </button>
            <button onClick={onAskDelete} className="text-hai transition hover:text-shu">
              删除
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/** 编辑：正面、背面、读音三栏竖着排，背面是多行的。 */
function EditForm({
  front,
  back,
  reading,
  onFront,
  onBack,
  onReading,
  onSave,
  onCancel,
}: {
  front: string
  back: string
  reading: string
  onFront: (v: string) => void
  onBack: (v: string) => void
  onReading: (v: string) => void
  onSave: () => void
  onCancel: () => void
}) {
  const field = 'mb-1 block text-xs tracking-wider text-hai'
  return (
    <div className="mb-4 flex flex-col gap-4 border-l-2 border-ai pl-4">
      <label>
        <span className={field}>正面</span>
        <input
          value={front}
          onChange={(e) => onFront(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onCancel()}
          autoFocus
          className="w-full border-b border-usu bg-transparent pb-1 font-mincho text-xl focus:border-ai focus:outline-none"
        />
      </label>
      <label>
        <span className={field}>读音（罗马字会变成假名，几个读音用 / 隔开，留空自动猜）</span>
        <input
          value={reading}
          onChange={(e) =>
            onReading(
              (e.nativeEvent as InputEvent).isComposing
                ? e.target.value
                : romajiToKana(e.target.value),
            )
          }
          onKeyDown={(e) => e.key === 'Escape' && onCancel()}
          lang="ja"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="w-full border-b border-usu bg-transparent pb-1 font-mincho text-base focus:border-ai focus:outline-none"
        />
      </label>
      <label>
        <span className={field}>背面（「｜」或换行分段，列表里只显示第一段）</span>
        <textarea
          value={back}
          onChange={(e) => onBack(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onCancel()}
          rows={4}
          className="w-full resize-y border border-usu bg-transparent p-2 text-sm leading-relaxed focus:border-ai focus:outline-none"
        />
      </label>
      <div className="flex gap-3">
        <button
          onClick={onSave}
          className="rounded-sm bg-ai px-4 py-1.5 text-xs text-washi transition hover:opacity-85"
        >
          保存
        </button>
        <button onClick={onCancel} className="text-xs text-hai transition hover:text-sumi">
          取消
        </button>
      </div>
    </div>
  )
}

function PanelTab({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={
        active
          ? 'border-b border-sumi pb-0.5 text-sumi'
          : 'border-b border-transparent pb-0.5 text-hai transition hover:text-sumi'
      }
    >
      {children}
    </button>
  )
}

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom'
import { askAboutSelection, createCard } from '../api'
import Furigana from '../components/Furigana'
import { GRAMMAR, WORDS } from '../dict/data'
import { conjugate } from '../dict/conjugate'
import {
  fetchSummary,
  fetchWord,
  isRemoteId,
  looksLikeChinese,
  mergeHits,
  searchRemote,
  translateRemote,
} from '../dict/remote'
import type { DictSummary, Translation } from '../dict/remote'
import {
  clearHistory,
  entryById,
  loadHistory,
  remember,
  search,
  sensesOf,
  titleOf,
  wordOfTheDay,
} from '../dict/search'
import type { Entry, Example, GrammarEntry, Hit, WordEntry } from '../dict/types'
import { stripFurigana } from '../reading'
import { canSpeak, speak, speaking, subscribeSpeech } from '../speech'
import { useDocumentTitle } from '../title'

/**
 * 辞書：查词、查语法。一页两种样子 —— /dict 是查（?q= 记着查的什么），/dict/:id 是一个条目。
 *
 * 样子照着一本印出来的日文辞典排：见出し下面一道粗线，品词是黑底白字的小方块（白抜き），
 * JLPT 级别是一枚朱印，句型的索引用点线连到意思，词按五十音分行。查的地方是一张纸卡，
 * 右边一枚朱色的「引」。手机上是主角：搜索卡钉在上面，结果一条一条，点进去是整页的条目。
 *
 * 词有两处：前端手写的精选条目和句型（data.ts），服务器上的大词库（JMdict 配中文维基词典的
 * 中文释义，见 dict/remote.ts）。两边一起查，结果合起来；同一个词留手写的那条。
 * 都查不到的问 AI：和读文章时「提问」走同一个接口、同一份额度。
 */

type Filter = 'all' | 'word' | 'grammar'

/** 上一次查的什么。从条目回到词典时带上，还是那一页结果 */
let lastQuery = ''

function dictPath(query: string): string {
  return query.trim() ? `/dict?q=${encodeURIComponent(query.trim())}` : '/dict'
}

export default function DictPage() {
  const { id } = useParams()
  return id ? <EntryView key={id} id={id} /> : <SearchView />
}

// ---- 查 ---------------------------------------------------------------------

function SearchView() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState(() => params.get('q') ?? '')
  const [filter, setFilter] = useState<Filter>('all')
  const [history, setHistory] = useState(loadHistory)
  const input = useRef<HTMLInputElement>(null)
  const local = useMemo(() => search(text), [text])
  const remote = useRemoteHits(text)
  const hits = useMemo(() => mergeHits(local, remote.hits), [local, remote.hits])
  const navigationType = useNavigationType()
  const fromUrl = params.get('q') ?? ''

  // 网址是从外面变的（点导航里的「辞書」、前进后退）：跟着网址走。
  // 自己边打边改网址用的是 replace，那种不算
  useEffect(() => {
    lastQuery = fromUrl
    if (navigationType !== 'REPLACE') setText(fromUrl)
  }, [fromUrl, navigationType])

  /** 打字：查的什么同时记进网址（从条目返回、刷新都还在），筛选回到「全部」 */
  function change(next: string) {
    setText(next)
    setFilter('all')
    const q = next.trim()
    lastQuery = q
    setParams(q ? { q } : {}, { replace: true })
  }

  const words = hits.filter((hit) => hit.entry.kind === 'word')
  const grammar = hits.filter((hit) => hit.entry.kind === 'grammar')
  const shown = filter === 'word' ? words : filter === 'grammar' ? grammar : hits
  const query = text.trim()
  // 打的是一句中文（四个字以上），或者词典里查不到的中文词：顺便译成日语
  const translating = looksLikeChinese(query) && (query.length >= 4 || (!remote.loading && hits.length === 0))
  const translation = useTranslation(query, translating)

  function open(hit: Hit) {
    setHistory(remember(query))
    navigate(`/dict/${hit.entry.id}`)
  }

  return (
    <div>
      <header className="flex items-center gap-5">
        <Seal size="lg">辞</Seal>
        <div>
          <h1 className="font-mincho text-[1.75rem] leading-none tracking-[0.35em]">辞書</h1>
          <p className="mt-2.5 text-[11px] tracking-[0.3em] text-hai">ことばを引く · 查词与句型</p>
        </div>
      </header>

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (hits[0]) open(hits[0])
        }}
        className="sticky top-3 z-10 mt-8"
      >
        <div className="dict-card flex items-center gap-2 rounded-[14px] border border-usu bg-kami/90 py-2 pr-2 pl-5 backdrop-blur-md transition focus-within:border-hai/60">
          <input
            ref={input}
            type="search"
            lang="ja"
            value={text}
            onChange={(e) => change(e.target.value)}
            autoFocus={text === ''}
            enterKeyHint="search"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="查词或句型"
            placeholder="ことばを入れて…"
            className="min-w-0 flex-1 bg-transparent py-2.5 font-mincho text-2xl tracking-[0.04em] outline-none placeholder:text-hai/40 sm:text-[1.7rem] [&::-webkit-search-cancel-button]:hidden"
          />
          {text !== '' && (
            <button
              type="button"
              onClick={() => {
                change('')
                input.current?.focus()
              }}
              aria-label="清空"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-hai transition hover:bg-sumi/5 hover:text-sumi"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden className="h-3.5 w-3.5">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
          <button
            type="submit"
            aria-label="查"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-[9px] bg-shu font-mincho text-xl text-washi shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)] transition hover:brightness-110 active:scale-95"
          >
            引
          </button>
        </div>
        <p className="mt-3 px-1 text-[11px] tracking-[0.15em] text-hai">
          漢字 · かな · romaji · 中文 · 活用形，都能查
        </p>
        {query !== '' && words.length > 0 && grammar.length > 0 && (
          <div className="mt-4 flex gap-1 text-xs" role="tablist">
            {(
              [
                ['all', '全部', hits.length],
                ['word', '語', words.length],
                ['grammar', '文型', grammar.length],
              ] as const
            ).map(([value, label, count]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={filter === value}
                onClick={() => setFilter(value)}
                className={`rounded-full px-3.5 py-1.5 tracking-wider transition ${
                  filter === value ? 'bg-sumi text-washi' : 'text-hai hover:bg-sumi/5 hover:text-sumi'
                }`}
              >
                {label} <span className="ml-0.5 tabular-nums opacity-60">{count}</span>
              </button>
            ))}
          </div>
        )}
      </form>

      {query === '' ? (
        <Browse
          history={history}
          onPick={(q) => {
            change(q)
            input.current?.focus()
          }}
          onClear={() => {
            clearHistory()
            setHistory([])
          }}
        />
      ) : (
        <>
          {translating && <TranslateCard state={translation} />}
          {shown.length === 0 && remote.loading ? (
            !translating && <p className="mt-10 text-center text-xs tracking-[0.3em] text-hai">引いています…</p>
          ) : shown.length > 0 ? (
            <ol className="mt-6">
              {shown.map((hit, i) => (
                <li key={hit.entry.id} className="animate-rise-sm" style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
                  <HitRow hit={hit} query={query} onOpen={() => open(hit)} />
                </li>
              ))}
            </ol>
          ) : (
            // 译出来了就不再说「没收录」
            !translating && <EmptyResult query={query} failed={remote.failed} />
          )}
        </>
      )}
    </div>
  )
}

function EmptyResult({ query, failed }: { query: string; failed: boolean }) {
  return (
        <div className="mt-14 text-center">
          <p className="font-mincho text-[4rem] leading-none text-usu" aria-hidden>
            空
          </p>
          <p className="mt-6 font-mincho text-lg">
            「<span lang="ja">{query}</span>」は、まだ載っていません
          </p>
          <p className="mt-2 text-xs leading-relaxed text-hai">
            {failed
              ? '服务器上的词库没连上，只查了手写的精选条目。'
              : '词库里没找到。可以先问问 AI，它照词典的样子讲给你。'}
          </p>
          <div className="mx-auto max-w-xl text-left">
            <AskAi
              key={query}
              text={query}
              label="问问 AI"
              question="我在查词典，查的是上面这个词或句型。像词典一样讲：读音、词性、中文意思、常见的用法和搭配，再举两个例句（日语后面跟中文意思）。"
            />
          </div>
        </div>
  )
}

/** 翻译的状态：还在翻（partial 是已经写出来的那截）、翻好了、没翻成（额度用完、没配模型之类） */
type TranslationState =
  | { status: 'loading'; partial: string }
  | { status: 'done'; result: Translation }
  | { status: 'failed'; message: string }

/**
 * 打字停一下（600ms）再翻，译文边写边显示；换了句子就断开还在路上的那次（服务器那边也跟着停），
 * 只交出和现在这句对得上的。停顿比查词长一点：每次没缓存的翻译都扣一次 AI 额度。
 */
function useTranslation(query: string, enabled: boolean): TranslationState {
  const [state, setState] = useState<{ query: string; value: TranslationState } | null>(null)
  useEffect(() => {
    if (!enabled || query === '') return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      translateRemote(
        query,
        (partial) => setState({ query, value: { status: 'loading', partial } }),
        controller.signal,
      )
        .then((result) => setState({ query, value: { status: 'done', result } }))
        .catch((e: unknown) => {
          if (controller.signal.aborted) return
          setState({ query, value: { status: 'failed', message: e instanceof Error ? e.message : '翻译失败' } })
        })
    }, 600)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query, enabled])
  return state?.query === query ? state.value : { status: 'loading', partial: '' }
}

/**
 * 译文卡片：注好读音的日语、读一下，下面把译文里的词一个个列出来，点了查辞书形。
 * AI 翻译会错，标一句「仅供参考」。
 */
function TranslateCard({ state }: { state: TranslationState }) {
  return (
    <section
      aria-label="译成日语"
      className="dict-card animate-rise-sm mt-6 rounded-[14px] border border-usu bg-kami/80 px-5 py-5 sm:px-6"
    >
      <p className="flex items-center gap-2.5 text-[11px] tracking-[0.3em] text-hai">
        <span
          aria-hidden
          className="grid h-6 w-6 place-items-center rounded-[4px] border border-shu/70 font-mincho text-xs tracking-normal text-shu"
        >
          訳
        </span>
        译成日语
      </p>
      {state.status === 'loading' ? (
        state.partial === '' ? (
          <p className="mt-4 text-xs tracking-[0.3em] text-hai">訳しています…</p>
        ) : (
          <p lang="ja" className="mt-4 font-mincho text-[1.45rem] leading-[2.2]">
            {state.partial}
            <span aria-hidden className="ml-0.5 animate-pulse text-hai">▍</span>
          </p>
        )
      ) : state.status === 'failed' ? (
        <p className="mt-4 text-sm text-hai">{state.message}，先看下面的词典结果。</p>
      ) : (
        <>
          <p lang="ja" className="mt-4 font-mincho text-[1.45rem] leading-[2.2] [&_rt]:text-[0.48em]">
            <Furigana text={state.result.annotated} />
            <SpeakText text={state.result.ja} label="读一下译文" className="ml-2 text-base" />
          </p>
          {state.result.words.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {state.result.words.map((word, i) => (
                <li key={`${word.surface}-${i}`}>
                  <Link
                    to={dictPath(word.baseForm)}
                    lang="ja"
                    title={word.reading ?? undefined}
                    className="inline-flex items-baseline gap-1.5 rounded-full border border-usu px-3 py-1 font-mincho text-sm transition hover:border-hai hover:text-ai"
                  >
                    {word.surface}
                    {word.baseForm !== word.surface && (
                      <span className="text-[11px] text-hai">{word.baseForm}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-[11px] tracking-wider text-hai">
            AI 翻译，仅供参考 · 点一个词去查它
          </p>
        </>
      )}
    </section>
  )
}

/**
 * 服务器词库的结果。打字停一下（180ms）再查，换了词就丢掉还在路上的那次；
 * 只交出和现在这个词对得上的结果，不会闪出上一个词的。
 */
function useRemoteHits(text: string): { hits: Hit[]; loading: boolean; failed: boolean } {
  const query = text.trim()
  const [state, setState] = useState<{ query: string; hits: Hit[]; failed: boolean }>({
    query: '',
    hits: [],
    failed: false,
  })

  useEffect(() => {
    if (query === '') return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      searchRemote(query, controller.signal)
        .then((hits) => setState({ query, hits, failed: false }))
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return
          setState({ query, hits: [], failed: true })
        })
    }, 180)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const current = state.query === query
  return {
    hits: current ? state.hits : EMPTY_HITS,
    loading: query !== '' && !current,
    failed: current && state.failed,
  }
}

const EMPTY_HITS: Hit[] = []

/** 列表里的一行意思：①… ②…；只有英文时前面标一个 EN */
function senseLine(entry: WordEntry): string {
  const { senses, english } = sensesOf(entry)
  const line = senses.map((s, i) => `${circled(i, senses.length)}${s}`).join('　')
  return english ? `EN　${line}` : line
}

/** 一条结果：像辞典里的一行 —— 读音、见出し、品词，意思跟在下面 */
function HitRow({ hit, query, onOpen }: { hit: Hit; query: string; onOpen: () => void }) {
  const { entry } = hit
  const word = entry.kind === 'word'
  return (
    <Link
      to={`/dict/${entry.id}`}
      onClick={(e) => {
        e.preventDefault()
        onOpen()
      }}
      className="group -mx-3 flex items-center gap-4 rounded-[12px] px-3 py-4 transition hover:bg-kami/70 sm:-mx-4 sm:px-4"
    >
      <div className="min-w-0 flex-1">
        {word && entry.reading !== entry.headword && (
          <p lang="ja" className="text-[11px] tracking-[0.3em] text-hai">
            {entry.reading}
          </p>
        )}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span lang="ja" className="font-mincho text-[1.6rem] leading-tight tracking-[0.04em] transition group-hover:text-ai">
            {titleOf(entry)}
          </span>
          <Mark tone={word ? 'ink' : 'ai'}>{word ? shortPos(entry) : '文型'}</Mark>
          {entry.level && <LevelSeal level={entry.level} />}
        </p>
        <p className={`mt-1.5 truncate text-sm ${word && sensesOf(entry).english ? 'text-hai' : 'text-sumi/70'}`}>
          {word ? senseLine(entry) : entry.meaning}
        </p>
        {hit.via && (
          <p className="mt-1.5 text-[11px] tracking-wider text-ai">
            ↳ 「<span lang="ja">{query}</span>」是{hit.via}
          </p>
        )}
      </div>
      <span aria-hidden className="shrink-0 text-hai/50 transition group-hover:translate-x-1 group-hover:text-ai">
        →
      </span>
    </Link>
  )
}

/** 五十音的行：词按读音的头一个假名分 */
const ROWS: [string, string][] = [
  ['あ', 'あいうえおぁぃぅぇぉゔ'],
  ['か', 'かきくけこがぎぐげご'],
  ['さ', 'さしすせそざじずぜぞ'],
  ['た', 'たちつてとだぢづでどっ'],
  ['な', 'なにぬねの'],
  ['は', 'はひふへほばびぶべぼぱぴぷぺぽ'],
  ['ま', 'まみむめも'],
  ['や', 'やゆよゃゅょ'],
  ['ら', 'らりるれろ'],
  ['わ', 'わをん'],
]

function byRow(words: WordEntry[]): [string, WordEntry[]][] {
  return ROWS.map(([row, kana]): [string, WordEntry[]] => [
    row,
    words.filter((w) => kana.includes(w.reading[0])).sort((a, b) => a.reading.localeCompare(b.reading, 'ja')),
  ]).filter(([, list]) => list.length > 0)
}

/** 什么都没查的时候：查过的、今天的一个词、句型的索引、五十音的词 */
function Browse({ history, onPick, onClear }: { history: string[]; onPick: (q: string) => void; onClear: () => void }) {
  const today = wordOfTheDay()
  const example = today.examples[0]
  const grammar = [...GRAMMAR].sort((a, b) => (b.level ?? 0) - (a.level ?? 0))

  return (
    <div className="mt-10 space-y-16">
      {history.length > 0 && (
        <section>
          <Heading ja="最近" zh="查过的" action={<button onClick={onClear} className="text-[11px] tracking-wider text-hai transition hover:text-shu">清空</button>} />
          <ul className="mt-4 flex flex-wrap gap-2">
            {history.map((q) => (
              <li key={q}>
                <button
                  onClick={() => onPick(q)}
                  lang="ja"
                  className="rounded-full bg-sumi/[0.05] px-3.5 py-1.5 font-mincho text-[0.95rem] transition hover:bg-sumi/10"
                >
                  {q}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 今日の一語：一张短册，见出し竖着排 */}
      <section>
        <Heading ja="今日の一語" zh="每天换一个" />
        <Link
          to={`/dict/${today.id}`}
          className="dict-card group relative mt-5 flex min-h-[17rem] overflow-hidden rounded-[16px] border border-usu bg-kami transition duration-500 hover:-translate-y-0.5"
        >
          <span aria-hidden className="pointer-events-none absolute inset-2.5 rounded-[10px] border border-usu/80" />
          <div className="relative flex min-w-0 flex-1 flex-col justify-between p-7 sm:p-9">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Mark tone="ink">{shortPos(today)}</Mark>
                {today.level && <LevelSeal level={today.level} />}
              </div>
              <p className="mt-5 font-mincho text-xl leading-relaxed sm:text-2xl">{today.senses[0]}</p>
            </div>
            {example && (
              <div className="mt-8">
                <p lang="ja" className="font-mincho text-[1.05rem] leading-[2.2] [&_rt]:text-[0.5em]">
                  <Furigana text={example.ja} />
                </p>
                <p className="text-xs text-hai">{example.zh}</p>
              </div>
            )}
          </div>
          <div className="relative flex shrink-0 items-start gap-3 border-l border-usu/80 px-6 py-8 sm:px-9">
            <p lang="ja" className="font-mincho text-[0.8rem] tracking-[0.5em] text-hai [writing-mode:vertical-rl]">
              {today.reading !== today.headword ? today.reading : ''}
            </p>
            <p lang="ja" className="font-mincho text-[3.4rem] leading-none tracking-[0.18em] transition group-hover:text-ai sm:text-[4rem] [writing-mode:vertical-rl]">
              {today.headword}
            </p>
          </div>
        </Link>
      </section>

      {/* 句型：目录一样，点线连到意思 */}
      <section>
        <Heading ja="文型" zh="句型索引" />
        <ul className="mt-4 grid gap-x-12 sm:grid-cols-2">
          {grammar.map((entry) => (
            <li key={entry.id}>
              <Link to={`/dict/${entry.id}`} className="group flex items-baseline gap-2 py-2.5">
                <span lang="ja" className="shrink-0 font-mincho text-[1.05rem] transition group-hover:text-ai">
                  {entry.pattern}
                </span>
                <span aria-hidden className="min-w-4 flex-1 translate-y-[-0.3em] border-b border-dotted border-hai/40" />
                <span className="max-w-[48%] truncate text-xs text-hai">{entry.meaning}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* 词：按五十音分行，左边一枚行名 */}
      <section>
        <Heading ja="語" zh="五十音" />
        <dl className="mt-4">
          {byRow(WORDS).map(([row, list]) => (
            <div key={row} className="flex items-baseline gap-5 border-t border-usu/70 py-3.5 first:border-t-0">
              <dt className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-usu font-mincho text-sm text-hai">{row}</dt>
              <dd className="flex flex-wrap gap-x-1 gap-y-1.5 font-mincho text-[1.05rem]">
                {list.map((entry, i) => (
                  <span key={entry.id}>
                    <Link to={`/dict/${entry.id}`} lang="ja" className="transition hover:text-ai">
                      {entry.headword}
                    </Link>
                    {i < list.length - 1 && <span className="mx-1.5 text-usu">・</span>}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <DictFooter />
    </div>
  )
}

// ---- 条目 -------------------------------------------------------------------

/** 服务器词库的条目（id 是 j 开头的）；手写的条目不用取，传 null */
function useRemoteEntry(id: string | null): { entry: WordEntry | null; loading: boolean } {
  const [state, setState] = useState<{ id: string; entry: WordEntry | null } | null>(null)
  useEffect(() => {
    if (!id || !isRemoteId(id)) return
    let live = true
    fetchWord(id)
      .then((entry) => live && setState({ id, entry }))
      .catch(() => live && setState({ id, entry: null }))
    return () => {
      live = false
    }
  }, [id])
  if (!id || !isRemoteId(id)) return { entry: null, loading: false }
  const current = state?.id === id
  return { entry: current ? state.entry : null, loading: !current }
}

function EntryView({ id }: { id: string }) {
  const local = entryById(id)
  const remote = useRemoteEntry(local ? null : id)
  const entry = local ?? remote.entry
  useDocumentTitle(entry ? titleOf(entry) : null)

  return (
    <div>
      <EntryBar />
      {!entry && remote.loading ? (
        <p className="py-20 text-center text-xs tracking-[0.3em] text-hai">引いています…</p>
      ) : !entry ? (
        <div className="py-20 text-center">
          <p className="font-mincho text-2xl">この項目はありません</p>
          <Link to="/dict" className="mt-6 inline-block text-sm text-ai hover:underline">
            回到辞書
          </Link>
        </div>
      ) : (
        <article className="mt-10">
          {entry.kind === 'word' ? <WordView entry={entry} /> : <GrammarView entry={entry} />}
          <Section ja="もっと" zh="还想知道">
            <AskAi
              key={entry.id}
              text={titleOf(entry)}
              label="问 AI：别的用法、近义词"
              question="这是我在词典里查的词或句型。词典已经讲了基本意思，再讲讲它常见的其他用法、和近义说法的区别，举两个例句（日语后面跟中文意思）。"
            />
          </Section>
        </article>
      )}
    </div>
  )
}

/** 条目页最上面：回到结果，或者直接再查一个 */
function EntryBar() {
  const navigate = useNavigate()
  const [text, setText] = useState('')
  return (
    <div className="flex items-center gap-4">
      <Link to={dictPath(lastQuery)} className="flex shrink-0 items-center gap-2 text-xs tracking-wider text-hai transition hover:text-sumi">
        <span aria-hidden>←</span>
        <span className="font-mincho">辞書</span>
      </Link>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) navigate(dictPath(text))
        }}
        className="ml-auto flex w-48 items-center gap-2 rounded-full border border-usu bg-kami/70 py-1 pr-1 pl-4 focus-within:border-hai/60 sm:w-60"
      >
        <input
          type="search"
          lang="ja"
          value={text}
          onChange={(e) => setText(e.target.value)}
          enterKeyHint="search"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label="再查一个"
          placeholder="もう一つ引く"
          className="min-w-0 flex-1 bg-transparent py-1 font-mincho text-sm outline-none placeholder:text-hai/50 [&::-webkit-search-cancel-button]:hidden"
        />
        <button type="submit" aria-label="查" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-shu font-mincho text-xs text-washi">
          引
        </button>
      </form>
    </div>
  )
}

/**
 * 卡片背面：和词汇包一样一行一样 —— 读音、品词、意思、一句例句和它的翻译。
 * 读音放第一行：复习页打字考的就是它，后端从背面猜读音时也认得出来。
 */
function cardBackOf(entry: WordEntry): string {
  const { senses } = sensesOf(entry)
  const example = entry.examples[0]
  return [entry.reading, entry.pos, senses.slice(0, 3).join('；'), example?.ja, example?.zh]
    .filter((line): line is string => !!line && line.trim() !== '')
    .join('\n')
}

/**
 * 「存成卡片」：查到一个词，一下存进卡片，复习时就会出来。存进「全部」（不进哪个包），
 * 存过了就写「已存」并给一个去卡片页的链接。体验账号存不了，后端的话照原样显示。
 */
function SaveCard({ entry }: { entry: WordEntry }) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setState('saving')
    setError(null)
    try {
      await createCard(entry.headword, cardBackOf(entry))
      setState('saved')
    } catch (e) {
      setState('idle')
      setError(e instanceof Error ? e.message : '没存上')
    }
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
      {state === 'saved' ? (
        <span className="text-ai">
          ✓ 已存成卡片
          <Link to="/cards" className="ml-3 text-hai underline-offset-4 hover:text-sumi hover:underline">
            去卡片页 →
          </Link>
        </span>
      ) : (
        <button
          type="button"
          onClick={save}
          disabled={state === 'saving'}
          className="rounded-full border border-sumi/70 px-3.5 py-1.5 tracking-wider transition hover:bg-sumi hover:text-washi disabled:opacity-40"
        >
          {state === 'saving' ? '存卡片中…' : '＋ 存成卡片'}
        </button>
      )}
      {error && <span className="text-shu">{error}</span>}
    </div>
  )
}

function WordView({ entry }: { entry: WordEntry }) {
  const forms = conjugate(entry)
  const pair = entry.pair ? entryById(entry.pair) : undefined
  const kana = entry.reading === entry.headword
  const meaning = sensesOf(entry)

  return (
    <>
      {/* 见出し：读音、大字、品词，下面一道粗线；右上角一枚级别的朱印 */}
      <header className="relative border-b-2 border-sumi pb-7">
        {entry.level && (
          <span className="absolute top-1 right-0">
            <LevelSeal level={entry.level} large />
          </span>
        )}
        {!kana && (
          <p lang="ja" className="font-mincho text-sm tracking-[0.5em] text-hai">
            {entry.reading}
          </p>
        )}
        <div className="mt-2 flex items-end gap-4 pr-16">
          <h1 lang="ja" className="font-mincho text-[3.6rem] leading-[1.15] tracking-[0.06em] sm:text-[4.4rem]">
            {entry.headword}
          </h1>
          <SpeakText text={entry.reading} label={`读一下 ${entry.headword}`} className="mb-3 text-2xl" />
        </div>
        <SaveCard key={entry.id} entry={entry} />
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Mark tone="ink">{entry.pos}</Mark>
          {entry.transitivity && <Mark tone="line">{entry.transitivity}動詞</Mark>}
          {entry.spellings && entry.spellings.length > 0 && (
            <span className="ml-1 text-xs text-hai">
              也写作{' '}
              <span lang="ja" className="font-mincho text-sm text-sumi/80">
                {entry.spellings.slice(0, 4).join('・')}
              </span>
            </span>
          )}
          {pair && pair.kind === 'word' && (
            <Link to={`/dict/${pair.id}`} className="ml-1 flex items-center gap-1.5 text-xs text-hai transition hover:text-ai">
              <span aria-hidden>⇄</span>
              <span lang="ja" className="font-mincho text-sm">
                {pair.headword}
              </span>
              <span>（{pair.transitivity}）</span>
            </Link>
          )}
        </div>
      </header>

      <Section ja="意味" zh={meaning.english ? '意思（暂无中文释义，先看英文）' : '意思'}>
        <ol className="space-y-3.5">
          {meaning.senses.map((sense, i) => (
            <li key={sense} className="flex gap-3.5 text-[1.1rem] leading-relaxed">
              {meaning.senses.length > 1 && (
                <span className="mt-[0.15em] shrink-0 font-mincho text-shu">{circled(i, 2)}</span>
              )}
              <span lang={meaning.english ? 'en' : undefined}>{sense}</span>
            </li>
          ))}
        </ol>
        {/* 中文释义多半是维基词典的，常常只有一两条（掌握：控制）；JMdict 的英文义项更全，收在下面补一眼 */}
        {!meaning.english && entry.english && entry.english.length > 0 && (
          <details className="group mt-5 text-sm text-hai">
            <summary className="cursor-pointer list-none text-xs tracking-wider transition hover:text-sumi [&::-webkit-details-marker]:hidden">
              <span className="mr-1 inline-block transition group-open:rotate-90">›</span>
              英文释义（{entry.english.length} 条，JMdict）
            </summary>
            <ol lang="en" className="mt-3 space-y-1.5 border-l border-usu pl-4 leading-relaxed">
              {entry.english.map((sense, i) => (
                <li key={sense}>
                  {entry.english!.length > 1 && <span className="mr-2 text-hai/70">{i + 1}.</span>}
                  {sense}
                </li>
              ))}
            </ol>
          </details>
        )}
      </Section>

      {entry.usage && entry.usage.length > 0 && (
        <Section ja="使い方" zh="用法">
          <ul className="divide-y divide-usu/70 rounded-[12px] border border-usu bg-kami/60">
            {entry.usage.map((u) => (
              <li key={u} lang="ja" className="flex items-baseline gap-3 px-5 py-3 font-mincho">
                <span aria-hidden className="text-[0.6em] text-shu">◆</span>
                {u}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Examples examples={entry.examples} />

      {entry.note && <Note>{entry.note}</Note>}

      {forms.length > 0 && (
        <Section ja="活用" zh="变形">
          <dl className="grid grid-cols-2 border-t border-usu sm:grid-cols-3">
            {forms.map((form) => (
              <div key={form.label} className="border-b border-usu py-3 pr-3">
                <dt className="text-[10px] tracking-[0.2em] text-hai">{form.label}</dt>
                <dd lang="ja" className="mt-1 font-mincho text-lg [&_rt]:text-[0.5em]">
                  <Furigana text={form.text} />
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      <Related ids={entry.related} />

      {entry.source === 'jmdict' && (
        <p className="mt-12 text-[11px] leading-relaxed tracking-wider text-hai">
          词条来自 JMdict（© EDRDG，CC BY-SA 4.0）；中文释义和例句来自维基词典（CC BY-SA 4.0），部分基础词的释义由 AI 撰写；JLPT 级别来自
          Jonathan Waller 的词表（CC BY）。
        </p>
      )}
    </>
  )
}

function GrammarView({ entry }: { entry: GrammarEntry }) {
  return (
    <>
      <header className="relative border-b-2 border-sumi pb-7">
        {entry.level && (
          <span className="absolute top-1 right-0">
            <LevelSeal level={entry.level} large />
          </span>
        )}
        <Mark tone="ai">文型</Mark>
        <h1 lang="ja" className="mt-4 pr-16 font-mincho text-[2.6rem] leading-[1.3] tracking-[0.04em] sm:text-[3.4rem]">
          {entry.pattern}
        </h1>
        <p className="mt-4 text-lg leading-relaxed">{entry.meaning}</p>
      </header>

      <Section ja="接続" zh="接在什么后面">
        <ul className="space-y-2.5">
          {entry.connection.map((line) => (
            <li key={line} lang="ja" className="rounded-[10px] bg-sumi/[0.04] px-5 py-3 font-mincho leading-relaxed">
              {line.split(/(\s*\+\s*)/).map((part, i) =>
                /\+/.test(part) ? (
                  <span key={i} className="mx-2 text-shu">
                    ＋
                  </span>
                ) : (
                  <span key={i}>{part}</span>
                ),
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section ja="解説" zh="讲解">
        <p className="text-[1.02rem] leading-[2] text-sumi/90">{entry.explanation}</p>
      </Section>

      <Examples examples={entry.examples} />

      {entry.compare && entry.compare.length > 0 && (
        <Section ja="違い" zh="和相近的比">
          <ul className="space-y-5">
            {entry.compare.map((c) => (
              <li key={c.pattern} className="grid gap-1.5 sm:grid-cols-[11rem_1fr] sm:gap-6">
                <p lang="ja" className="font-mincho text-[1.05rem]">
                  {c.pattern}
                </p>
                <p className="text-sm leading-[1.9] text-sumi/80">{c.difference}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {entry.variants && entry.variants.length > 0 && (
        <Section ja="別の形" zh="也这么说">
          <p lang="ja" className="font-mincho leading-loose">
            {entry.variants.map((v, i) => (
              <span key={v}>
                〜{v}
                {i < entry.variants!.length - 1 && <span className="mx-2 text-usu">／</span>}
              </span>
            ))}
          </p>
        </Section>
      )}

      <Related ids={entry.related} />
    </>
  )
}

const KANJI_NUMBERS = '一二三四五六七八九十'

function Examples({ examples }: { examples: Example[] }) {
  if (examples.length === 0) return null
  return (
    <Section ja="例文" zh="例句">
      <ol className="space-y-7">
        {examples.map((example, i) => (
          <li key={example.ja} className="flex gap-4">
            <span className="mt-[0.55em] shrink-0 font-mincho text-xs text-shu">{KANJI_NUMBERS[i]}</span>
            <div className="min-w-0">
              <p lang="ja" className="font-mincho text-[1.2rem] leading-[2.3] [&_rt]:text-[0.48em]">
                <Furigana text={example.ja} />
                <SpeakText text={stripFurigana(example.ja)} label="读一下这句" className="ml-2 text-sm" />
              </p>
              <p className="text-sm text-hai">{example.zh}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  )
}

/** 辨析：朱色的「注」压在角上 */
function Note({ children }: { children: ReactNode }) {
  return (
    <Section ja="注意" zh="辨析">
      <div className="relative rounded-[12px] border border-shu/25 bg-shu/[0.04] px-5 pt-4 pb-4 pl-14">
        <span className="absolute top-4 left-4 grid h-6 w-6 place-items-center rounded-[4px] border border-shu/70 font-mincho text-xs text-shu">
          注
        </span>
        <p className="text-[0.97rem] leading-[1.95] text-sumi/85">{children}</p>
      </div>
    </Section>
  )
}

function Related({ ids }: { ids?: string[] }) {
  const entries = (ids ?? []).map(entryById).filter((e): e is Entry => e !== undefined)
  if (entries.length === 0) return null
  return (
    <Section ja="関連" zh="相关">
      <ul className="flex flex-wrap gap-2.5">
        {entries.map((entry) => (
          <li key={entry.id}>
            <Link
              to={`/dict/${entry.id}`}
              lang="ja"
              className="inline-flex items-center gap-2 rounded-full border border-usu px-4 py-1.5 font-mincho transition hover:border-hai hover:text-ai"
            >
              {titleOf(entry)}
              <span aria-hidden className="text-xs text-hai">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** 词库多大、数据从哪来：辞書首页最底下一行 */
function DictFooter() {
  const [summary, setSummary] = useState<DictSummary | null>(null)
  useEffect(() => {
    let live = true
    fetchSummary()
      .then((s) => live && setSummary(s))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  const wan = (n: number) => (n >= 10_000 ? `${(n / 10_000).toFixed(1)} 万` : n.toLocaleString())
  return (
    <p className="border-t border-usu pt-6 text-[11px] leading-relaxed tracking-wider text-hai">
      {summary && summary.words > 0 ? (
        <>
          词库 {wan(summary.words)} 语，其中 {wan(summary.withChinese)} 有中文释义 · 精选 {WORDS.length} 语 ·{' '}
          {GRAMMAR.length} 文型。词条来自 JMdict（© EDRDG，CC BY-SA 4.0），中文释义来自维基词典，部分基础词由 AI 撰写，JLPT
          级别来自 Jonathan Waller 的词表。查不到的问 AI。
        </>
      ) : (
        <>
          精选 {WORDS.length} 语 · {GRAMMAR.length} 文型。服务器上的词库还没导入，查不到的问 AI。
        </>
      )}
    </p>
  )
}

// ---- 问 AI ------------------------------------------------------------------

/**
 * 点了才问（问一次花一次额度）。回答边写边到；换了查的东西组件整个换掉（外面给 key），
 * 上一个迟到的回答不会落到这里
 */
function AskAi({ text, question, label }: { text: string; question: string; label: string }) {
  const [answer, setAnswer] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  async function ask() {
    setBusy(true)
    setError(null)
    setAnswer('')
    try {
      const full = await askAboutSelection(text.slice(0, 200), question, '', [], (soFar) => {
        if (alive.current) setAnswer(soFar)
      })
      if (alive.current) setAnswer(full)
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : '没问上，再试一次')
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  return (
    <div className="mt-5">
      {answer === null || (error && answer === '') ? (
        <button
          onClick={ask}
          disabled={busy}
          className="group flex w-full items-center justify-between rounded-[12px] border border-dashed border-hai/45 px-5 py-4 text-left text-sm transition hover:border-ai hover:bg-ai/[0.03] disabled:opacity-50"
        >
          <span className="flex items-center gap-3">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-ai/10 font-mincho text-xs text-ai">問</span>
            {label}
          </span>
          <span aria-hidden className="text-hai transition group-hover:translate-x-1 group-hover:text-ai">
            →
          </span>
        </button>
      ) : (
        <div className="rounded-[12px] border border-usu bg-kami/80 px-5 py-4">
          <p className="flex items-center gap-2 text-[11px] tracking-[0.3em] text-ai">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-ai/10 font-mincho text-[10px]">問</span>
            AI の解説{busy && ' · 書いています…'}
          </p>
          <p className="mt-3 text-[0.97rem] leading-[1.95] whitespace-pre-line">{answer || '・・・'}</p>
          {!busy && <p className="mt-3 text-[11px] text-hai">AI 写的，可能有错；拿不准的以词典和老师为准。</p>}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-shu">{error}</p>}
    </div>
  )
}

// ---- 小零件 -----------------------------------------------------------------

/** 条目里的一节：日文的小标题朱色，旁边一行中文，后面一道细线 */
function Section({ ja, zh, children }: { ja: string; zh: string; children: ReactNode }) {
  return (
    <section className="mt-12">
      <Heading ja={ja} zh={zh} />
      <div className="mt-5">{children}</div>
    </section>
  )
}

function Heading({ ja, zh, action }: { ja: string; zh: string; action?: ReactNode }) {
  return (
    <h2 className="flex items-center gap-3">
      <span lang="ja" className="font-mincho text-[0.95rem] tracking-[0.35em] text-shu">
        {ja}
      </span>
      <span className="text-[11px] tracking-[0.2em] text-hai">{zh}</span>
      <span aria-hidden className="h-px flex-1 bg-usu" />
      {action}
    </h2>
  )
}

/** 品词这类小标签：ink 黑底白字（白抜き），ai 蓝底，line 只描边 */
function Mark({ tone, children }: { tone: 'ink' | 'ai' | 'line'; children: ReactNode }) {
  const look =
    tone === 'ink' ? 'bg-sumi text-washi' : tone === 'ai' ? 'bg-ai text-washi' : 'border border-sumi/60 text-sumi/80'
  return <span className={`inline-block rounded-[3px] px-1.5 py-px font-mincho text-[11px] leading-[1.6] tracking-[0.12em] ${look}`}>{children}</span>
}

/** JLPT 级别：一枚朱印 */
function LevelSeal({ level, large = false }: { level: number; large?: boolean }) {
  return (
    <span
      title={`JLPT N${level}`}
      className={`inline-grid place-items-center rounded-[4px] border-shu font-mincho text-shu ${
        large ? 'h-12 w-12 rotate-[-6deg] border-2 text-base shadow-[inset_0_0_0_2px_var(--color-washi),inset_0_0_0_3px_color-mix(in_srgb,var(--color-shu)_35%,transparent)]' : 'h-5 border px-1 text-[10px] leading-none'
      }`}
    >
      N{level}
    </span>
  )
}

/** 页头的那枚印：朱色方框里一个字 */
function Seal({ children, size }: { children: ReactNode; size: 'lg' }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 rotate-[-4deg] place-items-center rounded-[6px] border-2 border-shu font-mincho text-shu ${
        size === 'lg' ? 'h-14 w-14 text-[1.9rem]' : ''
      } shadow-[inset_0_0_0_3px_var(--color-washi),inset_0_0_0_4px_color-mix(in_srgb,var(--color-shu)_40%,transparent)]`}
    >
      {children}
    </span>
  )
}

/** 品词的短写：一段动词 → 動・一段 */
function shortPos(entry: WordEntry): string {
  const map: Record<string, string> = {
    v5: '動・五段',
    v1: '動・一段',
    vs: entry.headword === 'する' ? '動・サ変' : '名・サ変',
    vk: '動・カ変',
    'adj-i': '形',
    'adj-na': '形動',
  }
  return (entry.conjugation && map[entry.conjugation]) || entry.pos
}

/** ①②③；只有一个义项时不标号 */
function circled(index: number, count: number): string {
  return count > 1 ? String.fromCharCode(0x2460 + index) : ''
}

/** 用系统的日语声音读一段。浏览器没有语音合成就不显示 */
function SpeakText({ text, label, className = '' }: { text: string; label: string; className?: string }) {
  const now = useSyncExternalStore(subscribeSpeech, speaking)
  if (!canSpeak) return null
  const on = now === text
  return (
    <button
      type="button"
      onClick={() => speak(text)}
      aria-label={label}
      title={label}
      className={`inline-flex align-middle transition hover:text-sumi ${on ? 'text-ai' : 'text-hai/60'} ${className}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-[1em] w-[1em]">
        <path d="M11 5 6 9H3v6h3l5 4z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M18.5 5.5a9 9 0 0 1 0 13" />
      </svg>
    </button>
  )
}

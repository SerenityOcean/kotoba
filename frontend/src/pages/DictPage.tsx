import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router-dom'
import { askAboutSelection } from '../api'
import Furigana from '../components/Furigana'
import { GRAMMAR, WORDS } from '../dict/data'
import { conjugate } from '../dict/conjugate'
import { clearHistory, entryById, loadHistory, remember, search, titleOf, wordOfTheDay } from '../dict/search'
import type { Entry, Example, GrammarEntry, Hit, WordEntry } from '../dict/types'
import { stripFurigana } from '../reading'
import { canSpeak, speak, speaking, subscribeSpeech } from '../speech'
import { useDocumentTitle } from '../title'

/**
 * 辞書：查词、查语法。一页两种样子 —— /dict 是查（?q= 记着查的什么），/dict/:id 是一个条目。
 * 手机上是主角：搜索框在最上面，结果一行一个，点进去是整页的条目，返回还停在原来的结果。
 *
 * 查不到的（样例词库很小），问 AI：和读文章时「提问」走同一个接口、同一份额度。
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
  const hits = useMemo(() => search(text), [text])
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

  function open(hit: Hit) {
    setHistory(remember(query))
    navigate(`/dict/${hit.entry.id}`)
  }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h1 className="font-mincho text-2xl tracking-[0.08em]">辞書</h1>
        <p className="text-xs text-hai">查词、查语法。汉字、假名、罗马字、中文都行，活用过的形也认得。</p>
      </div>

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (hits[0]) open(hits[0])
        }}
        className="sticky top-0 z-10 -mx-4 mt-5 bg-washi/90 px-4 pt-2 pb-3 backdrop-blur-sm sm:-mx-8 sm:px-8"
      >
        <div className="flex items-center gap-3 border-b border-sumi/70 focus-within:border-ai">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden className="h-4 w-4 shrink-0 text-hai">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m20 20-4.2-4.2" />
          </svg>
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
            aria-label="查词或语法"
            placeholder="諦める・わけにはいかない・放弃"
            className="min-w-0 flex-1 bg-transparent py-3 font-mincho text-xl outline-none placeholder:text-hai/45 sm:text-2xl [&::-webkit-search-cancel-button]:hidden"
          />
          {text !== '' && (
            <button
              type="button"
              onClick={() => {
                change('')
                input.current?.focus()
              }}
              aria-label="清空"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-hai transition hover:bg-usu/60 hover:text-sumi"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden className="h-3.5 w-3.5">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          )}
        </div>
        {query !== '' && words.length > 0 && grammar.length > 0 && (
          <div className="mt-3 flex gap-1.5 text-xs text-hai">
            <Pill on={filter === 'all'} onClick={() => setFilter('all')}>
              全部 <span className="tabular-nums">{hits.length}</span>
            </Pill>
            <Pill on={filter === 'word'} onClick={() => setFilter('word')}>
              词 <span className="tabular-nums">{words.length}</span>
            </Pill>
            <Pill on={filter === 'grammar'} onClick={() => setFilter('grammar')}>
              语法 <span className="tabular-nums">{grammar.length}</span>
            </Pill>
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
      ) : shown.length > 0 ? (
        <ul className="mt-2 divide-y divide-usu">
          {shown.map((hit) => (
            <li key={hit.entry.id}>
              <HitRow hit={hit} query={query} onOpen={() => open(hit)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-10">
          <p className="font-mincho text-lg">
            词典里还没有「<span lang="ja">{query}</span>」
          </p>
          <p className="mt-2 text-xs leading-relaxed text-hai">现在只收了一小部分样例词条。可以先问问 AI，它按词典的样子讲给你。</p>
          <AskAi
            key={query}
            text={query}
            label="问问 AI"
            question="我在查词典，查的是上面这个词或句型。像词典一样讲：读音、词性、中文意思、常见的用法和搭配，再举两个例句（日语后面跟中文意思）。"
          />
        </div>
      )}
    </div>
  )
}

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
      className="group block py-4 outline-offset-4"
    >
      <div className="flex items-baseline gap-3">
        <span lang="ja" className="font-mincho text-xl transition group-hover:text-ai">
          {titleOf(entry)}
        </span>
        {word && entry.reading !== entry.headword && (
          <span lang="ja" className="text-xs tracking-wider text-hai">
            {entry.reading}
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-baseline gap-2 text-[11px] text-hai">
          {word ? entry.pos : '语法'}
          {entry.level && <Level level={entry.level} />}
        </span>
      </div>
      <p className="mt-1 truncate text-sm text-sumi/75">{word ? entry.senses.join('；') : entry.meaning}</p>
      {hit.via && (
        <p className="mt-1 text-[11px] text-ai">
          「<span lang="ja">{query}</span>」是「<span lang="ja">{titleOf(entry)}</span>」的{hit.via}
        </p>
      )}
    </Link>
  )
}

/** 什么都没查的时候：查过的、今天的一个词、翻一翻 */
function Browse({ history, onPick, onClear }: { history: string[]; onPick: (q: string) => void; onClear: () => void }) {
  const today = wordOfTheDay()
  const example = today.examples[0]

  return (
    <div className="mt-6 space-y-12">
      {history.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="text-xs tracking-[0.3em] text-hai">最近查过</h2>
            <button onClick={onClear} className="text-xs text-hai transition hover:text-shu">
              清空
            </button>
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {history.map((q) => (
              <li key={q}>
                <button
                  onClick={() => onPick(q)}
                  lang="ja"
                  className="rounded-full border border-usu px-3 py-1 font-mincho text-sm transition hover:border-hai"
                >
                  {q}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-xs tracking-[0.3em] text-hai">今日の一語</h2>
        <Link
          to={`/dict/${today.id}`}
          className="tadoku-card group relative mt-3 block overflow-hidden rounded-[10px] border border-usu bg-kami px-6 pt-6 pb-5"
        >
          <span aria-hidden className="pack-glyph absolute -right-[0.06em] -bottom-[0.3em] font-mincho text-[8rem] leading-none text-sumi opacity-[0.06]">
            {today.headword[0]}
          </span>
          <p lang="ja" className="text-xs tracking-[0.3em] text-hai">
            {today.reading}
          </p>
          <p lang="ja" className="mt-1 font-mincho text-4xl tracking-[0.06em] transition group-hover:text-ai">
            {today.headword}
          </p>
          <p className="mt-3 text-sm">{today.senses[0]}</p>
          {example && (
            <div className="mt-5 border-t border-usu pt-4">
              <p lang="ja" className="font-mincho leading-[2.1] [&_rt]:text-[0.5em]">
                <Furigana text={example.ja} />
              </p>
              <p className="mt-0.5 text-xs text-hai">{example.zh}</p>
            </div>
          )}
        </Link>
      </section>

      <section>
        <h2 className="text-xs tracking-[0.3em] text-hai">翻一翻 · 句型</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {GRAMMAR.map((entry) => (
            <li key={entry.id}>
              <Chip to={`/dict/${entry.id}`}>{entry.pattern}</Chip>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-xs tracking-[0.3em] text-hai">翻一翻 · 词</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {WORDS.map((entry) => (
            <li key={entry.id}>
              <Chip to={`/dict/${entry.id}`}>{entry.headword}</Chip>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-[11px] leading-relaxed text-hai">
        现在是样例词库：{WORDS.length} 个词、{GRAMMAR.length} 个句型。查不到的可以问 AI；完整的词库之后放到服务器上。
      </p>
    </div>
  )
}

// ---- 条目 -------------------------------------------------------------------

function EntryView({ id }: { id: string }) {
  const entry = entryById(id)
  useDocumentTitle(entry ? titleOf(entry) : null)

  return (
    <div>
      <EntryBar />
      {!entry ? (
        <div className="py-20 text-center">
          <p className="font-mincho text-2xl">没有这个词条</p>
          <Link to="/dict" className="mt-6 inline-block text-sm text-ai hover:underline">
            回到词典
          </Link>
        </div>
      ) : (
        <article className="mt-8">
          {entry.kind === 'word' ? <WordView entry={entry} /> : <GrammarView entry={entry} />}
          <Section title="还想知道更多">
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
      <Link to={dictPath(lastQuery)} className="shrink-0 text-xs text-hai transition hover:text-sumi">
        ← 辞書
      </Link>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) navigate(dictPath(text))
        }}
        className="ml-auto flex w-44 items-center border-b border-usu focus-within:border-ai sm:w-56"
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
          placeholder="再查一个"
          className="min-w-0 flex-1 bg-transparent py-1.5 font-mincho text-sm outline-none placeholder:text-hai/60"
        />
      </form>
    </div>
  )
}

function WordView({ entry }: { entry: WordEntry }) {
  const forms = conjugate(entry)
  const pair = entry.pair ? entryById(entry.pair) : undefined
  const kana = entry.reading === entry.headword
  const many = entry.senses.length > 1

  return (
    <>
      <header>
        {!kana && (
          <p lang="ja" className="text-sm tracking-[0.35em] text-hai">
            {entry.reading}
          </p>
        )}
        <div className="mt-1 flex items-end gap-3">
          <h1 lang="ja" className="font-mincho text-5xl leading-[1.3] tracking-[0.06em]">
            {entry.headword}
          </h1>
          <SpeakText text={entry.reading} label={`读一下 ${entry.headword}`} className="mb-2 text-xl" />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-hai">
          <Tag>{entry.pos}</Tag>
          {entry.transitivity && <Tag>{entry.transitivity}动词</Tag>}
          {entry.level && <Level level={entry.level} boxed />}
        </div>
      </header>

      <Section title="意思">
        <ol className="space-y-2.5">
          {entry.senses.map((sense, i) => (
            <li key={sense} className="flex gap-3 text-[1.05rem] leading-relaxed">
              {many && <span className="shrink-0 font-mincho text-ai">{String.fromCharCode(0x2460 + i)}</span>}
              <span>{sense}</span>
            </li>
          ))}
        </ol>
        {pair && pair.kind === 'word' && (
          <p className="mt-5 text-sm text-hai">
            {entry.transitivity === '自' ? '对应的他动词' : '对应的自动词'}：
            <Link to={`/dict/${pair.id}`} lang="ja" className="ml-1 font-mincho text-base text-ai hover:underline">
              {pair.headword}
            </Link>
          </p>
        )}
      </Section>

      {entry.usage && entry.usage.length > 0 && (
        <Section title="用法">
          <ul className="flex flex-wrap gap-2">
            {entry.usage.map((u) => (
              <li key={u} lang="ja" className="rounded-full border border-usu px-3 py-1 font-mincho text-sm">
                {u}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Examples examples={entry.examples} />

      {entry.note && (
        <Section title="辨析">
          <p className="border-l-2 border-shu/50 pl-4 text-[0.95rem] leading-[1.9] text-sumi/85">{entry.note}</p>
        </Section>
      )}

      {forms.length > 0 && (
        <Section title="活用">
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3">
            {forms.map((form) => (
              <div key={form.label}>
                <dt className="text-[11px] tracking-wider text-hai">{form.label}</dt>
                <dd lang="ja" className="mt-0.5 font-mincho text-lg [&_rt]:text-[0.5em]">
                  <Furigana text={form.text} />
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      <Related ids={entry.related} />
    </>
  )
}

function GrammarView({ entry }: { entry: GrammarEntry }) {
  return (
    <>
      <header>
        <p className="text-[11px] tracking-[0.3em] text-ai">
          语法{entry.level ? ` · N${entry.level}` : ''}
        </p>
        <h1 lang="ja" className="mt-3 font-mincho text-4xl leading-[1.4] tracking-[0.04em] sm:text-5xl">
          {entry.pattern}
        </h1>
        <p className="mt-4 text-lg leading-relaxed">{entry.meaning}</p>
      </header>

      <Section title="接续">
        <ul className="space-y-2 rounded-[10px] border border-usu bg-kami/70 px-5 py-4">
          {entry.connection.map((line) => (
            <li key={line} lang="ja" className="font-mincho leading-relaxed">
              {line}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="解说">
        <p className="leading-[1.95] text-sumi/90">{entry.explanation}</p>
      </Section>

      <Examples examples={entry.examples} />

      {entry.compare && entry.compare.length > 0 && (
        <Section title="比较">
          <ul className="space-y-4">
            {entry.compare.map((c) => (
              <li key={c.pattern} className="border-l-2 border-shu/50 pl-4">
                <p lang="ja" className="font-mincho">
                  {c.pattern}
                </p>
                <p className="mt-1 text-sm leading-[1.85] text-sumi/80">{c.difference}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {entry.variants && entry.variants.length > 0 && (
        <Section title="也这么说">
          <ul className="flex flex-wrap gap-2">
            {entry.variants.map((v) => (
              <li key={v} lang="ja" className="rounded-full border border-usu px-3 py-1 font-mincho text-sm">
                〜{v}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Related ids={entry.related} />
    </>
  )
}

function Examples({ examples }: { examples: Example[] }) {
  if (examples.length === 0) return null
  return (
    <Section title="例句">
      <ul className="space-y-5">
        {examples.map((example) => (
          <li key={example.ja} className="border-l border-usu pl-4">
            <p lang="ja" className="font-mincho text-lg leading-[2.2] [&_rt]:text-[0.48em]">
              <Furigana text={example.ja} />
              <SpeakText text={stripFurigana(example.ja)} label="读一下这句" className="ml-2 text-sm" />
            </p>
            <p className="text-sm text-hai">{example.zh}</p>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function Related({ ids }: { ids?: string[] }) {
  const entries = (ids ?? []).map(entryById).filter((e): e is Entry => e !== undefined)
  if (entries.length === 0) return null
  return (
    <Section title="相关">
      <ul className="flex flex-wrap gap-2">
        {entries.map((entry) => (
          <li key={entry.id}>
            <Chip to={`/dict/${entry.id}`}>{titleOf(entry)}</Chip>
          </li>
        ))}
      </ul>
    </Section>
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
    <div className="mt-4">
      {answer === null || (error && answer === '') ? (
        <button
          onClick={ask}
          disabled={busy}
          className="rounded-sm border border-sumi px-4 py-2 text-sm transition hover:bg-sumi hover:text-washi disabled:opacity-50"
        >
          {label}
        </button>
      ) : (
        <div className="rounded-[10px] border border-usu bg-kami/70 px-5 py-4">
          <p className="text-[11px] tracking-[0.3em] text-ai">AI 的讲解{busy && ' · 写着…'}</p>
          <p className="mt-2 text-[0.95rem] leading-[1.9] whitespace-pre-line">{answer || '・・・'}</p>
          {!busy && <p className="mt-3 text-[11px] text-hai">AI 写的，可能有错；拿不准的以词典和老师为准。</p>}
        </div>
      )}
      {error && <p className="mt-2 text-xs text-shu">{error}</p>}
    </div>
  )
}

// ---- 小零件 -----------------------------------------------------------------

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-11">
      <h2 className="text-xs tracking-[0.3em] text-hai">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Tag({ children }: { children: React.ReactNode }) {
  return <span className="rounded-[2px] border border-usu px-1.5 leading-normal">{children}</span>
}

/** JLPT 级别：简单的蓝，N1 朱色 */
function Level({ level, boxed = false }: { level: number; boxed?: boolean }) {
  const tone = level >= 4 ? 'text-ai' : level === 1 ? 'text-shu' : ''
  return (
    <span className={`tabular-nums ${tone} ${boxed ? 'rounded-[2px] border border-current/40 px-1.5 leading-normal' : ''}`}>
      N{level}
    </span>
  )
}

function Chip({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} lang="ja" className="inline-block rounded-full border border-usu px-3 py-1 font-mincho text-sm transition hover:border-hai hover:text-ai">
      {children}
    </Link>
  )
}

function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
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

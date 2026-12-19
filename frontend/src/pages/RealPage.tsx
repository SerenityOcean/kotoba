import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth-context'
import AnalysisPanel from '../components/AnalysisPanel'
import SentenceBar from '../components/SentenceBar'
import { genreOf, logInput } from '../media/log'
import { REALIA, findRealia, plainOf, splitMarks } from '../media/realia'
import type { RealiaItem } from '../media/realia'
import { useSelectionAnalysis } from '../selection'
import { canSpeak, speak } from '../speech'
import { levelName } from '../tadoku/shelf'
import { useDocumentTitle } from '../title'

/**
 * 看一件生の日本語。左边按真实的样子排出来，带编号的地方点开看读音和讲解；
 * 右边是注释和一道小题，答完算碰过这一种。选中文字照样能拆解、翻译、提问。
 */
export default function RealPage() {
  const { slug } = useParams()
  const item = slug ? findRealia(slug) : undefined
  useDocumentTitle(item ? item.title : null)
  if (!item) {
    return (
      <div className="py-20 text-center">
        <p className="font-mincho text-xl">没有这一件</p>
        <Link to="/tadoku?m=real" className="mt-6 inline-block text-sm text-ai hover:underline">
          回到生の日本語
        </Link>
      </div>
    )
  }
  return <Realia key={item.slug} item={item} />
}

function Realia({ item }: { item: RealiaItem }) {
  const { user } = useAuth()
  const [active, setActive] = useState(1)
  const [picked, setPicked] = useState<number | null>(null)
  const selection = useSelectionAnalysis()
  const { showPanel } = selection
  const index = REALIA.indexOf(item)
  const next = REALIA[(index + 1) % REALIA.length]

  /** 一段带注释点的文字 */
  const marked = (text: string): ReactNode =>
    splitMarks(text).map((part, i) =>
      'n' in part ? (
        <button
          key={i}
          onClick={() => setActive(part.n)}
          data-n={part.n}
          className={`relative rounded-[3px] px-0.5 transition after:absolute after:-top-2.5 after:-right-2 after:grid after:h-4 after:w-4 after:place-items-center after:rounded-full after:bg-shu after:font-ui after:text-[9px] after:leading-4 after:text-white after:content-[attr(data-n)] ${
            active === part.n ? 'bg-shu/15 outline outline-1 outline-shu' : 'bg-ai/10 hover:bg-ai/20'
          }`}
        >
          {part.text}
        </button>
      ) : (
        <span key={i}>{part.text}</span>
      ),
    )

  function answer(i: number) {
    if (picked !== null) return
    setPicked(i)
    logInput(user?.id, { key: `real:${item.slug}`, medium: 'real', genre: genreOf(item.kind), amount: 1 })
  }

  return (
    <div className={showPanel ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start xl:gap-12' : ''}>
      <div className={showPanel ? 'pb-[72vh] xl:pb-0' : ''}>
        <Link to="/tadoku?m=real" className="text-xs text-hai transition hover:text-sumi">
          ← 生の日本語
        </Link>
        <div className="mt-6 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 lang="ja" className="font-mincho text-2xl tracking-[0.06em]">
            {item.title}
          </h1>
          <span className="text-xs text-hai">
            {item.kind} · {levelName(item.level)} · {item.scene}
          </span>
        </div>

        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div lang="ja" data-quotable className="px-1 sm:px-4">
            <Thing item={item} marked={marked} />
          </div>

          <aside className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
            <div className="rounded-[10px] border border-usu bg-kami px-5 py-4">
              <h2 className="font-mincho text-sm tracking-[0.25em]">注释</h2>
              <ol className="mt-2">
                {item.notes.map((note, i) => (
                  <li key={i} className={`border-b border-dashed border-usu py-2.5 last:border-0 ${active === i + 1 ? '' : 'opacity-50'}`}>
                    <button onClick={() => setActive(i + 1)} className="text-left">
                      <span lang="ja" className="font-mincho text-base">
                        {i + 1}. {note.phrase}
                      </span>{' '}
                      <span lang="ja" className="text-xs text-hai">
                        {note.reading}
                      </span>
                    </button>
                    {active === i + 1 && (
                      <p className="mt-1 text-xs leading-relaxed text-sumi/80">
                        {note.note}
                        {canSpeak && (
                          <button onClick={() => speak(note.phrase)} className="ml-1.5 text-ai hover:underline">
                            听读音
                          </button>
                        )}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-r-[8px] border-l-[3px] border-shu bg-shu/[0.05] px-4 py-3 text-sm">
              <p className="text-xs text-hai">读完的小问题</p>
              <p className="mt-1 font-medium">{item.question.q}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {item.question.options.map((option, i) => (
                  <button
                    key={option}
                    onClick={() => answer(i)}
                    disabled={picked !== null}
                    className={`rounded-full border px-3 py-1 text-xs transition ${
                      picked === null
                        ? 'border-usu bg-kami hover:border-hai'
                        : i === item.question.answer
                          ? 'border-ai bg-ai text-washi'
                          : picked === i
                            ? 'border-shu text-shu line-through'
                            : 'border-usu opacity-50'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
              {picked !== null && (
                <p className="mt-2.5 text-xs leading-relaxed text-sumi/80">
                  {picked === item.question.answer ? '对了。' : '不对。'}
                  {item.question.why}
                </p>
              )}
            </div>

            <Link to={`/tadoku/real/${next.slug}`} className="text-right text-xs text-ai hover:underline">
              下一件：{next.title} →
            </Link>
          </aside>
        </div>
      </div>

      {showPanel && <AnalysisPanel selection={selection} />}
      <SentenceBar selection={selection} />
    </div>
  )
}

/** 按实物的样子排出来 */
function Thing({ item, marked }: { item: RealiaItem; marked: (text: string) => ReactNode }) {
  const body = item.body
  switch (body.type) {
    case 'notice':
      return (
        <div className="relative mx-auto max-w-xl -rotate-[0.6deg] border border-[#e3dac6] bg-[#f7f2e6] px-7 py-9 font-mincho text-[#2a2620] shadow-[0_14px_30px_rgb(74_58_32/0.13)] sm:px-11">
          <span aria-hidden className="absolute -top-2 left-8 h-4 w-14 -rotate-6 bg-[#e9dcae]/70" />
          <span aria-hidden className="absolute -top-2 right-8 h-4 w-14 rotate-6 bg-[#e9dcae]/70" />
          <h2 className="border-b-[3px] border-double border-[#333] pb-2.5 text-center text-2xl tracking-[0.3em]">{body.heading}</h2>
          {body.paragraphs.slice(0, 2).map((p, i) => (
            <p key={i} className="mt-4 text-[1.05rem] leading-[2.1]">
              {marked(p)}
            </p>
          ))}
          <p className="my-5 text-center text-xl tracking-[0.08em] text-[#a33]">{body.highlight}</p>
          {body.paragraphs.slice(2).map((p, i) => (
            <p key={i} className="mt-4 text-[1.05rem] leading-[2.1]">
              {marked(p)}
            </p>
          ))}
          <p className="mt-5 text-right">{body.sign}</p>
        </div>
      )
    case 'menu':
      return (
        <div className="mx-auto max-w-md rounded-[6px] border-[10px] border-[#6b4a2e] bg-[#26302b] px-7 py-7 font-mincho text-[#f2e6c0] shadow-[0_14px_30px_rgb(0_0_0/0.2)]">
          <h2 className="text-center text-2xl tracking-[0.3em]">{body.heading}</h2>
          {body.sections.map((section) => (
            <div key={section.name} className="mt-5">
              <p className="text-sm text-[#cfd9b8]">{section.name}</p>
              {section.items.map((row) => (
                <p key={row.name} className="mt-1.5 flex items-baseline gap-2 text-lg">
                  <span>{marked(row.name)}</span>
                  <span className="mb-1 flex-1 border-b border-dotted border-[#f2e6c0]/40" />
                  <span>{row.price}</span>
                </p>
              ))}
            </div>
          ))}
          <p className="mt-6 text-sm text-[#cfd9b8]">{marked(body.foot)}</p>
        </div>
      )
    case 'chat':
      return (
        <div className="mx-auto max-w-sm overflow-hidden rounded-[18px] border border-usu bg-[#dfe7ee] shadow-[0_14px_30px_rgb(0_0_0/0.1)] dark:bg-[#1d252c]">
          <p className="bg-[#2b3a4a] px-4 py-2.5 text-center text-sm text-white">{body.with}</p>
          <div className="flex flex-col gap-2.5 px-4 py-5">
            {body.messages.map((m, i) => (
              <div key={i} className={`flex items-end gap-1.5 ${m.me ? 'flex-row-reverse' : ''}`}>
                <p
                  className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-[0.95rem] leading-relaxed ${
                    m.me ? 'bg-[#8fd16f] text-[#1c2a14]' : 'bg-white text-[#222] dark:bg-[#2b333a] dark:text-sumi'
                  }`}
                >
                  {marked(m.text)}
                </p>
                <span className="font-ui text-[10px] text-hai">{m.time}</span>
              </div>
            ))}
          </div>
        </div>
      )
    case 'manual':
      return (
        <div className="mx-auto max-w-xl rounded-[4px] border border-usu bg-white px-7 py-7 text-[#24303c] shadow-[0_10px_24px_rgb(0_0_0/0.08)] dark:bg-kami dark:text-sumi">
          <p className="text-center text-xs tracking-[0.2em] text-[#556372]">ご使用前に必ずお読みください</p>
          <h2 className="mt-2 border-b-2 border-[#24303c] pb-2 text-lg font-bold dark:border-sumi">{body.heading}</h2>
          <ol className="mt-4 flex flex-col gap-3">
            {body.steps.map((step, i) => (
              <li key={i} className="flex gap-3 leading-relaxed">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#24303c] text-xs text-white dark:bg-sumi dark:text-washi">
                  {i + 1}
                </span>
                <span>{marked(step)}</span>
              </li>
            ))}
          </ol>
          <div className="mt-6 rounded-[4px] border-2 border-[#d9a400] bg-[#fff8dc] px-4 py-3 text-sm leading-relaxed text-[#3a3000]">
            <p className="font-bold">⚠ 注意</p>
            {body.cautions.map((c, i) => (
              <p key={i} className="mt-1">
                ・{marked(c)}
              </p>
            ))}
          </div>
        </div>
      )
    case 'flyer':
      return (
        <div className="relative mx-auto max-w-md overflow-hidden rounded-[6px] bg-[#c8322a] px-7 py-8 text-white shadow-[0_14px_30px_rgb(0_0_0/0.18)]">
          <span className="absolute top-4 -right-10 rotate-12 bg-[#ffd84a] px-10 py-1 text-sm font-bold text-[#c8322a]">{body.badge}</span>
          <h2 className="mt-4 text-3xl leading-tight font-black">{marked(body.heading)}</h2>
          <ul className="mt-5 flex flex-col gap-1.5">
            {body.lines.map((line, i) => (
              <li key={i} className="font-bold">
                ✓ {marked(line)}
              </li>
            ))}
          </ul>
          <p className="mt-5 rounded-[4px] bg-white px-4 py-2 text-center text-lg font-bold text-[#c8322a]">{body.price}</p>
          <p className="mt-3 text-xs opacity-90">{marked(body.foot)}</p>
        </div>
      )
    case 'form':
      return (
        <div className="mx-auto max-w-xl bg-white px-7 py-7 text-[#222] shadow-[0_10px_24px_rgb(0_0_0/0.08)] dark:bg-kami dark:text-sumi">
          <h2 className="text-center text-2xl tracking-[0.5em]">{body.heading}</h2>
          <p className="mt-3 text-sm">{marked(body.intro)}</p>
          <table className="mt-3 w-full border-[3px] border-[#222] text-sm dark:border-sumi">
            <tbody>
              {body.fields.map((f) => (
                <tr key={f.label}>
                  <th className="w-36 border border-[#222] bg-[#f1f1ea] px-3 py-3 text-left font-normal dark:border-sumi dark:bg-usu">
                    {marked(f.label)}
                  </th>
                  <td className="border border-[#222] px-3 py-3 text-[#999] dark:border-sumi">{plainOf(f.hint)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
  }
}

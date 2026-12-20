import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth-context'
import AnalysisPanel from '../components/AnalysisPanel'
import Furigana from '../components/Furigana'
import SentenceBar from '../components/SentenceBar'
import { FURIGANA_CLASS, FURIGANA_LABEL, useFuriganaMode } from '../furigana'
import { audioUrl, clock, findPiece, hasAudio, secondsOf, spoken } from '../media/listening'
import type { ListenPiece } from '../media/listening'
import { genreOf, hasLogged, logInput } from '../media/log'
import { useSelectionAnalysis } from '../selection'
import { canSpeak, stopSpeaking } from '../speech'
import { levelName } from '../tadoku/shelf'
import { useDocumentTitle } from '../title'
import { stripFurigana } from '../reading'

type Mode = 'blind' | 'text' | 'shadow'

const MODE_LABEL: Record<Mode, string> = { blind: '① 盲听', text: '② 看字', shadow: '③ 跟读' }
const MODE_TIP: Record<Mode, string> = {
  blind: '字先盖着，只用耳朵。没听出来的句子点「没听出」标红，听完再看。',
  text: '字跟着声音走。点哪句从哪句放；选中文字可以拆解、翻译、提问。',
  shadow: '每句放完停一下，留出时间跟着说一遍。开了录音，还能和原声并排听。',
}
const RATES = [0.75, 0.9, 1.1] as const
/** 录音本来就是正常语速：中档原速，慢快各差一点（变速不变调） */
const AUDIO_RATES = [0.8, 1, 1.15] as const
const RATE_LABEL = ['慢', '中', '快']

const canRecord = typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices

/** 听着自然的日语声音排在前面（macOS 的 Kyoko、Otoya，Windows 的 Nanami、Keita，Chrome 的 Google 日本語） */
const GOOD_VOICES = /Kyoko|Otoya|O-ren|Hattori|Nanami|Keita|Ayumi|Haruka|Ichiro|Sayaka|Google/i
/** macOS 带的那些玩笑声音（爷爷、奶奶、Rocko……），听力材料不用 */
const NOVELTY = /Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox/i

/** 系统里的日语声音，好的在前；两个人说话时尽量各用一个 */
function japaneseVoices(): SpeechSynthesisVoice[] {
  const all = window.speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').startsWith('ja'))
  const usable = all.filter((v) => !NOVELTY.test(v.name))
  const pool = usable.length ? usable : all
  return [...pool.filter((v) => GOOD_VOICES.test(v.name)), ...pool.filter((v) => !GOOD_VOICES.test(v.name))]
}

/** 读一句，读完（或被打断）时 resolve */
function say(text: string, pitch: number, rate: number, voice: SpeechSynthesisVoice | undefined): Promise<void> {
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'ja-JP'
    utterance.pitch = pitch
    utterance.rate = rate
    if (voice) utterance.voice = voice
    utterance.onend = () => resolve()
    utterance.onerror = () => resolve()
    // Chrome 会把没人引用的 utterance 回收掉，onend 就不来了
    ;(say as unknown as { keep?: SpeechSynthesisUtterance }).keep = utterance
    window.speechSynthesis.speak(utterance)
  })
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** 放一句录音，放完（或被打断）时 resolve；取不到、放不了是 false，好退回合成语音 */
function playClip(audio: HTMLAudioElement, url: string, rate: number): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      audio.onended = audio.onerror = audio.onpause = null
      resolve(ok)
    }
    audio.onended = () => done(true)
    audio.onerror = () => done(false)
    // 被 stop() 暂停：当作这句结束，外面的循环看 run 计数自己退出
    audio.onpause = () => !audio.ended && done(true)
    audio.src = url
    audio.playbackRate = rate
    audio.play().catch(() => done(false))
  })
}

/**
 * 听一段对话或广播。三档：先盲听（字盖着），再看字，最后跟读。
 * 有录音放录音；没有就用浏览器的日语声音一句一句读，每个人一个音高。听完一遍记一笔。
 */
export default function ListenPage() {
  const { slug } = useParams()
  const piece = slug ? findPiece(slug) : undefined
  useDocumentTitle(piece ? stripFurigana(piece.title) : null)
  if (!piece) {
    return (
      <div className="py-20 text-center">
        <p className="font-mincho text-xl">没有这一段</p>
        <Link to="/tadoku?m=listen" className="mt-6 inline-block text-sm text-ai hover:underline">
          回到聴く
        </Link>
      </div>
    )
  }
  return <Player key={piece.slug} piece={piece} />
}

function Player({ piece }: { piece: ListenPiece }) {
  const { user } = useAuth()
  const userId = user?.id
  const [mode, setMode] = useState<Mode>('blind')
  const [rate, setRate] = useState(1)
  const [current, setCurrent] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [missed, setMissed] = useState<Set<number>>(new Set())
  const [shown, setShown] = useState<Set<number>>(new Set())
  const [showZh, setShowZh] = useState(false)
  const [recordOn, setRecordOn] = useState(false)
  const [takes, setTakes] = useState<Map<number, string>>(new Map())
  const [finished, setFinished] = useState(() => hasLogged(userId, `listen:${piece.slug}`))
  const [notice, setNotice] = useState<string | null>(null)
  const run = useRef(0)
  const stream = useRef<MediaStream | null>(null)
  const selection = useSelectionAnalysis()
  const { showPanel } = selection
  const [furigana, cycleFurigana] = useFuriganaMode('kotoba:listen-furigana', 'hard')
  const total = secondsOf(piece)
  const recorded = hasAudio(piece)
  const audio = useRef<HTMLAudioElement | null>(null)

  // 离开这一页：停声音、关麦克风、放掉录音
  // （两个 ref 存的是计数和麦克风的流，不是 DOM 节点：就是要读离开那一刻的值）
  useEffect(() => {
    const runs = run
    const mic = stream
    const clip = audio
    return () => {
      runs.current++
      window.speechSynthesis?.cancel()
      clip.current?.pause()
      mic.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])
  useEffect(() => () => takes.forEach((url) => URL.revokeObjectURL(url)), [takes])

  const stop = useCallback(() => {
    run.current++
    window.speechSynthesis?.cancel()
    audio.current?.pause()
    setPlaying(false)
  }, [])

  /** 跟读时录一句：说多长就录多长，按原句的时长留够 */
  async function recordTake(index: number, ms: number) {
    if (!stream.current) return
    const recorder = new MediaRecorder(stream.current)
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    const done = new Promise<void>((resolve) => (recorder.onstop = () => resolve()))
    recorder.start()
    await wait(ms)
    recorder.stop()
    await done
    const url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }))
    setTakes((before) => {
      const next = new Map(before)
      const old = next.get(index)
      if (old) URL.revokeObjectURL(old)
      next.set(index, url)
      return next
    })
  }

  /** 读一句：有录音放录音，放不了（文件没传上去、浏览器不支持）退回合成语音 */
  async function sayLine(i: number, voices: SpeechSynthesisVoice[]) {
    const line = piece.lines[i]
    const url = audioUrl(line)
    if (url) {
      audio.current ??= new Audio()
      if (await playClip(audio.current, url, AUDIO_RATES[rate])) return
    }
    if (!canSpeak) return
    const speaker = piece.speakers[line.who]
    const voice = voices.length > 1 ? voices[line.who % voices.length] : voices[0]
    await say(spoken(line.text), speaker.pitch, RATES[rate], voice)
  }

  async function playFrom(start: number, only = false) {
    if (!canSpeak && !recorded) return
    stopSpeaking()
    audio.current?.pause()
    const token = ++run.current
    window.speechSynthesis?.cancel()
    setPlaying(true)
    const voices = canSpeak ? japaneseVoices() : []
    for (let i = start; i < piece.lines.length; i++) {
      if (run.current !== token) return
      setCurrent(i)
      const began = performance.now()
      await sayLine(i, voices)
      if (run.current !== token) return
      const took = performance.now() - began
      // 一句话一眨眼就「读完」了：这个浏览器其实没出声（有的内嵌浏览器、没装日语声音的系统）
      if (took < 150) {
        setPlaying(false)
        setNotice('这个浏览器读不出声音：系统里可能没有日语语音。换 Safari、Chrome 或 Edge 试试')
        return
      }
      if (mode === 'shadow') {
        // 留出跟着说一遍的时间：原句的长度再多一点
        const gap = took * 1.25 + 600
        if (recordOn && stream.current) await recordTake(i, gap)
        else await wait(gap)
      } else {
        await wait(350)
      }
      if (only) break
    }
    if (run.current !== token) return
    setPlaying(false)
    if (!only) {
      setCurrent(null)
      setFinished(true)
      logInput(userId, { key: `listen:${piece.slug}`, medium: 'listen', genre: genreOf(piece.kind), amount: total })
    }
  }

  async function toggleRecord() {
    if (recordOn) {
      setRecordOn(false)
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = null
      return
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true })
      setRecordOn(true)
      setNotice(null)
    } catch {
      setNotice('拿不到麦克风：浏览器没给权限，或者这台设备没有麦克风')
    }
  }

  function toggle<T>(set: Set<T>, value: T): Set<T> {
    const next = new Set(set)
    if (!next.delete(value)) next.add(value)
    return next
  }

  const progress = current === null ? (finished && !playing ? 1 : 0) : current / piece.lines.length
  const blind = mode === 'blind'

  return (
    <div className={showPanel ? 'xl:grid xl:grid-cols-[minmax(0,1fr)_26rem] xl:items-start xl:gap-12' : ''}>
      <div className={showPanel ? 'pb-[72vh] xl:pb-0' : ''}>
        <Link to="/tadoku?m=listen" className="text-xs text-hai transition hover:text-sumi">
          ← 聴く
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-12">
          {/* 左边：封面和控制 */}
          <div className="lg:sticky lg:top-6 lg:self-start">
            <div className="relative flex aspect-[5/4] flex-col justify-between overflow-hidden rounded-[12px] bg-gradient-to-br from-[#2b4a6f] to-[#1c303e] p-6 text-[#e9eef2] lg:aspect-square">
              <span aria-hidden className="absolute -right-4 -bottom-14 font-mincho text-[12rem] leading-none opacity-[0.08]">
                聴
              </span>
              <span className="text-[11px] tracking-[0.3em] opacity-80">
                {piece.kind} · {levelName(piece.level)}
              </span>
              <div className="relative">
                <h1 lang="ja" className="font-mincho text-2xl leading-relaxed tracking-[0.05em] [&_rt]:text-[0.45em] [&_rt]:text-white/60">
                  <Furigana text={piece.title} />
                </h1>
                <p className="mt-1.5 text-xs opacity-75">
                  {piece.scene} · 约 {clock(total)}
                </p>
                {piece.credit && <p className="mt-1 text-[10px] opacity-60">{piece.credit}</p>}
              </div>
            </div>

            <div className="mt-4 flex items-center gap-3 text-[11px] text-hai tabular-nums">
              <span>{current === null ? 0 : current + 1}</span>
              <div className="h-1 flex-1 rounded-full bg-usu">
                <div className="h-full rounded-full bg-ai transition-[width] duration-500" style={{ width: `${progress * 100}%` }} />
              </div>
              <span>{piece.lines.length} 句</span>
            </div>

            <div className="mt-4 flex items-center justify-center gap-6 text-xs text-hai">
              <button
                disabled={current === null || current === 0}
                onClick={() => current !== null && playFrom(current - 1)}
                className="transition hover:text-sumi disabled:opacity-30"
              >
                上一句
              </button>
              <button
                onClick={() => (playing ? stop() : playFrom(current ?? 0))}
                aria-label={playing ? '停下' : '播放'}
                className="grid h-12 w-12 place-items-center rounded-full bg-ai text-sm text-washi transition hover:opacity-90"
              >
                {playing ? '❚❚' : '▶'}
              </button>
              <button
                disabled={current === null}
                onClick={() => current !== null && playFrom(current, true)}
                className="transition hover:text-sumi disabled:opacity-30"
              >
                本句重放
              </button>
            </div>

            <div role="radiogroup" aria-label="怎么听" className="mt-5 grid grid-cols-3 overflow-hidden rounded-[7px] border border-usu text-xs">
              {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => {
                    stop()
                    setMode(m)
                  }}
                  className={`py-2 transition ${mode === m ? 'bg-ai text-washi' : 'hover:bg-usu/60'}`}
                >
                  {MODE_LABEL[m]}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-hai">{MODE_TIP[mode]}</p>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-hai">
              <span className="flex items-center gap-1">
                语速
                {RATE_LABEL.map((label, i) => (
                  <button
                    key={label}
                    onClick={() => setRate(i)}
                    aria-pressed={rate === i}
                    className={`rounded-full border px-2 py-0.5 transition ${rate === i ? 'border-sumi bg-sumi text-washi' : 'border-usu hover:border-hai'}`}
                  >
                    {label}
                  </button>
                ))}
              </span>
              {mode === 'shadow' && canRecord && (
                <button
                  onClick={toggleRecord}
                  aria-pressed={recordOn}
                  className={`rounded-full border px-2.5 py-0.5 transition ${recordOn ? 'border-shu text-shu' : 'border-usu hover:border-hai'}`}
                >
                  {recordOn ? '● 录音中' : '录下我的'}
                </button>
              )}
              {mode !== 'blind' && (
                <>
                  <button onClick={() => setShowZh((on) => !on)} className="transition hover:text-ai">
                    {showZh ? '收起中文' : '显示中文'}
                  </button>
                  <button onClick={cycleFurigana} className="transition hover:text-ai">
                    振り仮名：{FURIGANA_LABEL[furigana]}
                  </button>
                </>
              )}
            </div>
            {!canSpeak && !recorded && <p className="mt-3 text-xs text-shu">这个浏览器不能朗读日语：换 Safari、Chrome 或 Edge 试试。</p>}
            {notice && <p className="mt-3 text-xs text-shu">{notice}</p>}
          </div>

          {/* 右边：台词 */}
          <div>
            <ol lang="ja" data-quotable className={`flex flex-col gap-1 ${FURIGANA_CLASS[furigana]}`}>
              {piece.lines.map((line, i) => {
                const hidden = blind && !shown.has(i)
                const speaker = piece.speakers[line.who]
                return (
                  <li
                    key={i}
                    className={`group grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3 rounded-[8px] px-3 py-2.5 transition ${
                      current === i ? 'bg-ai/[0.08]' : 'hover:bg-usu/40'
                    }`}
                  >
                    <button
                      onClick={() => playFrom(i, mode !== 'text')}
                      data-skip
                      title="从这句放"
                      className={`pt-2 text-left text-[11px] tracking-wider ${current === i ? 'text-ai' : 'text-hai'}`}
                    >
                      {piece.speakers.length > 1 ? speaker.name : `${i + 1}`}
                    </button>
                    <div>
                      <p
                        className={`font-mincho text-lg leading-[2.1] transition [&_rt]:text-[0.45em] ${
                          hidden ? 'pointer-events-none blur-[6px] select-none' : ''
                        } ${missed.has(i) ? 'bg-[linear-gradient(transparent_62%,color-mix(in_srgb,var(--color-shu)_22%,transparent)_62%)]' : ''}`}
                      >
                        <Furigana text={line.text} />
                      </p>
                      {showZh && !hidden && (
                        <p lang="zh-CN" data-skip className="text-xs text-hai">
                          {line.zh}
                        </p>
                      )}
                      <div data-skip className="mt-0.5 flex gap-3 text-[11px] text-hai">
                        {blind && (
                          <>
                            <button
                              onClick={() => setMissed((m) => toggle(m, i))}
                              className={`transition ${missed.has(i) ? 'text-shu' : 'hover:text-shu'}`}
                            >
                              {missed.has(i) ? '✓ 没听出' : '没听出'}
                            </button>
                            <button onClick={() => setShown((s) => toggle(s, i))} className="transition hover:text-sumi">
                              {shown.has(i) ? '盖上' : '看这句'}
                            </button>
                          </>
                        )}
                        {takes.has(i) && (
                          <button onClick={() => new Audio(takes.get(i)).play()} className="text-shu transition hover:opacity-80">
                            ▶ 我的
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ol>

            {(finished || missed.size > 0) && (
              <div className="mt-8 grid gap-3 sm:grid-cols-3">
                <Next title={missed.size ? `没听出来的 ${missed.size} 句` : '都听出来了'}>
                  {missed.size ? (
                    <button
                      onClick={() => {
                        setShown(new Set(missed))
                      }}
                      className="text-ai hover:underline"
                    >
                      把它们揭开看看
                    </button>
                  ) : (
                    '盲听时听不出的句子点「没听出」，会记在这里'
                  )}
                </Next>
                <Next title="换一档再听">
                  {mode === 'blind' ? (
                    <button onClick={() => setMode('text')} className="text-ai hover:underline">
                      看着字再听一遍 →
                    </button>
                  ) : mode === 'text' ? (
                    <button onClick={() => setMode('shadow')} className="text-ai hover:underline">
                      跟着说一遍 →
                    </button>
                  ) : (
                    '跟读时开着录音，可以和原声并排听'
                  )}
                </Next>
                <Next title="下一段">
                  <Link to="/tadoku?m=listen" className="text-ai hover:underline">
                    回到聴く挑一段 →
                  </Link>
                </Next>
              </div>
            )}
          </div>
        </div>
      </div>

      {showPanel && <AnalysisPanel selection={selection} />}
      <SentenceBar selection={selection} />
    </div>
  )
}

function Next({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[9px] border border-usu bg-kami px-4 py-3 text-xs text-hai">
      <p className="mb-1 font-mincho text-sm text-sumi">{title}</p>
      {children}
    </div>
  )
}

import { apiFetch } from '../api'
import { queryForms, viaLabel } from './search'
import type { Hit, WordEntry } from './types'

/**
 * 服务器上的大词库（JMdict + 中文维基词典的中文释义 + JLPT 级别），后端是 /api/dict。
 *
 * 倒推活用在前端做（search.ts 的规则），倒推出来的原形和「哪一形」一起送过去，
 * 后端只管对键，所以「行きたくなかった」在两边查到的是同一个「行く」。
 */

/** 后端最多收这么多个倒推出来的原形：倒推三层，一般几十个 */
const MAX_INFLECTED = 120

export async function searchRemote(query: string, signal?: AbortSignal): Promise<Hit[]> {
  const { raw, variants, forms } = queryForms(query)
  if (variants.length === 0) return []
  const params = new URLSearchParams({ q: raw })
  for (const v of variants) params.append('k', v)
  let sent = 0
  for (const [form, { chain }] of forms) {
    if (chain.length === 0 || sent >= MAX_INFLECTED) continue
    params.append('d', `${form}|${viaLabel(chain)}`)
    sent++
  }
  const res = await apiFetch(`/api/dict/search?${params}`, { signal })
  if (!res.ok) throw new Error(`查词失败：${res.status}`)
  return (await res.json()) as Hit[]
}

/** 服务器词库的条目 id 是 'j' + JMdict 序号 */
export function isRemoteId(id: string): boolean {
  return /^j\d+$/.test(id)
}

export async function fetchWord(id: string): Promise<WordEntry | null> {
  const res = await apiFetch(`/api/dict/words/${encodeURIComponent(id)}`)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`读取失败：${res.status}`)
  return (await res.json()) as WordEntry
}

export interface DictSummary {
  words: number
  withChinese: number
}

export async function fetchSummary(): Promise<DictSummary> {
  const res = await apiFetch('/api/dict/summary')
  if (!res.ok) throw new Error(`读取失败：${res.status}`)
  return (await res.json()) as DictSummary
}

/** 中文句子译成的日语（后端 /api/dict/translate，用的是 AI 拆解那个模型） */
export interface Translation {
  text: string
  ja: string
  /** 注好读音的译文，漢字[かな] */
  annotated: string
  /** 译文里的词：原样、辞书形、读音 */
  words: { surface: string; baseForm: string; reading: string | null }[]
}

/**
 * 译成日语。译文是一条流：模型写一截这边收一截，每收到一截就把到目前为止的译文交给 onText；
 * 写完返回注好读音、切好词的结果。译过的句子服务器直接给结果，不扣额度。
 * signal 断开时服务器那边也停，不再白花模型的钱。
 */
export async function translateRemote(
  text: string,
  onText: (soFar: string) => void,
  signal?: AbortSignal,
): Promise<Translation> {
  const res = await apiFetch('/api/dict/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal,
  })
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null
    throw new Error(body?.message ?? `翻译失败：${res.status}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let event = ''
  let soFar = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let newline: number
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '')
      buffer = buffer.slice(newline + 1)
      if (line.startsWith('event:')) {
        event = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        const data: unknown = JSON.parse(line.slice(5))
        if (event === 'delta') {
          soFar += data as string
          onText(soFar)
        } else if (event === 'error') {
          throw new Error(data as string)
        } else if (event === 'done') {
          return data as Translation
        }
      }
    }
  }
  throw new Error('翻译断在半路了')
}

/** 打的是中文：有汉字、没有假名（「你好 我叫keshi」也算） */
export function looksLikeChinese(text: string): boolean {
  return /[一-鿿]/.test(text) && !/[ぁ-ゖァ-ヺー]/.test(text)
}

/**
 * 手写的精选条目和服务器的结果合在一起。同一个词（词形和读音都一样）两边都有时留手写的 ——
 * 它有用法、辨析、自他对应。分数一样时手写的排前面。
 */
export function mergeHits(local: Hit[], remote: Hit[]): Hit[] {
  const seen = new Set(
    local.flatMap((hit) => (hit.entry.kind === 'word' ? [`${hit.entry.headword}|${hit.entry.reading}`] : [])),
  )
  const extra = remote.filter(
    (hit) => hit.entry.kind !== 'word' || !seen.has(`${hit.entry.headword}|${hit.entry.reading}`),
  )
  // sort 是稳定的：local 在前，同分时还在前
  return [...local, ...extra].sort((a, b) => b.score - a.score).slice(0, 60)
}

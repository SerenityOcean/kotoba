import { isRomaji, toHiragana } from 'wanakana'
import { GRAMMAR, WORDS } from './data'
import { A, E, I, O, U } from './conjugate'
import type { Entry, Hit, WordEntry } from './types'

/**
 * 查词：汉字、假名、罗马字、中文意思都能查；活用过的形（諦めた、行きたくなかった）
 * 倒推回辞书形再查；粘一整句进来，里面有收录的句型也会被认出来。
 *
 * 这里只查前端手写的精选条目和句型；大词库在后端，倒推出来的原形一起送过去对（remote.ts），
 * 打分的规矩两边一样。
 */

/** 比较用的形式：全角半角统一、去掉空白和〜、片假名转平假名 */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s〜~・、。,.「」]/g, '')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
}

interface Rule {
  from: string
  to: string
  label: string
}

/** 倒推活用的规则：词尾 from 换成 to，就往辞书形近了一步 */
const RULES: Rule[] = (() => {
  const rules: Rule[] = []
  const add = (from: string, to: string, label: string) => rules.push({ from, to, label })

  // 五段：按行变
  for (let k = 0; k < U.length; k++) {
    const u = U[k]
    for (const [tail, label] of [
      ['ます', 'ます形'],
      ['ました', 'ます形过去'],
      ['ません', 'ます形否定'],
      ['ませんでした', 'ます形过去否定'],
      ['ましょう', 'ましょう'],
      ['たい', 'たい形'],
      ['ながら', 'ながら'],
    ]) {
      add(I[k] + tail, u, label)
    }
    for (const [tail, label] of [
      ['ない', 'ない形'],
      ['なかった', 'ない形过去'],
      ['なくて', 'ない形て'],
      ['なければ', 'ない形假定'],
      ['ず', 'ず'],
      ['れる', '受身形'],
      ['せる', '使役形'],
    ]) {
      add(A[k] + tail, u, label)
    }
    add(E[k] + 'る', u, '可能形')
    add(E[k] + 'ば', u, '仮定形')
    add(O[k] + 'う', u, '意向形')
  }
  // 五段的て形、た形（音便）
  add('いて', 'く', 'て形')
  add('いた', 'く', 'た形')
  add('いで', 'ぐ', 'て形')
  add('いだ', 'ぐ', 'た形')
  add('して', 'す', 'て形')
  add('した', 'す', 'た形')
  for (const u of 'うつる') {
    add('って', u, 'て形')
    add('った', u, 'た形')
  }
  for (const u of 'ぬぶむ') {
    add('んで', u, 'て形')
    add('んだ', u, 'た形')
  }
  add('行って', '行く', 'て形')
  add('行った', '行く', 'た形')
  add('いって', 'いく', 'て形')
  add('いった', 'いく', 'た形')

  // て形后面接的：ている、てしまう、ちゃう
  add('ている', 'て', 'ている')
  add('ていた', 'て', 'ていた')
  add('ていない', 'て', 'ていない')
  add('てる', 'て', 'てる')
  add('でいる', 'で', 'でいる')
  add('でいた', 'で', 'でいた')
  add('てしまう', 'て', 'てしまう')
  add('てしまった', 'て', 'てしまった')
  add('でしまう', 'で', 'でしまう')
  add('でしまった', 'で', 'でしまった')
  add('ちゃう', 'て', 'ちゃう')
  add('ちゃった', 'て', 'ちゃった')
  add('じゃう', 'で', 'じゃう')
  add('じゃった', 'で', 'じゃった')

  // 一段
  for (const [tail, label] of [
    ['ます', 'ます形'],
    ['ました', 'ます形过去'],
    ['ません', 'ます形否定'],
    ['ませんでした', 'ます形过去否定'],
    ['ましょう', 'ましょう'],
    ['ない', 'ない形'],
    ['なかった', 'ない形过去'],
    ['なくて', 'ない形て'],
    ['なければ', 'ない形假定'],
    ['た', 'た形'],
    ['て', 'て形'],
    ['たい', 'たい形'],
    ['られる', '可能形／受身形'],
    ['させる', '使役形'],
    ['よう', '意向形'],
    ['れば', '仮定形'],
    ['ろ', '命令形'],
    ['ず', 'ず'],
    ['ながら', 'ながら'],
  ]) {
    add(tail, 'る', label)
  }

  // する、来る
  for (const [tail, label] of [
    ['します', 'ます形'],
    ['しました', 'ます形过去'],
    ['しません', 'ます形否定'],
    ['して', 'て形'],
    ['した', 'た形'],
    ['しない', 'ない形'],
    ['しなかった', 'ない形过去'],
    ['したい', 'たい形'],
    ['される', '受身形'],
    ['させる', '使役形'],
    ['しよう', '意向形'],
    ['すれば', '仮定形'],
    ['しろ', '命令形'],
    ['できる', '可能形'],
  ]) {
    add(tail, 'する', label)
  }
  add('する', '', 'する')
  for (const [tail, label] of [
    ['きます', 'ます形'],
    ['きた', 'た形'],
    ['きて', 'て形'],
    ['こない', 'ない形'],
    ['こなかった', 'ない形过去'],
    ['こよう', '意向形'],
    ['くれば', '仮定形'],
    ['こられる', '可能形／受身形'],
    ['こさせる', '使役形'],
  ]) {
    add(tail, 'くる', label)
  }

  // い形容词
  add('くない', 'い', '否定')
  add('かった', 'い', '过去')
  add('くなかった', 'い', '过去否定')
  add('くて', 'い', 'て形')
  add('ければ', 'い', '仮定形')
  add('く', 'い', '副词形')
  add('さ', 'い', '名词化')
  add('そう', 'い', 'そう')
  add('すぎる', 'い', 'すぎる')
  for (const [tail, label] of [
    ['よくない', '否定'],
    ['よかった', '过去'],
    ['よくて', 'て形'],
    ['よければ', '仮定形'],
  ]) {
    add(tail, 'いい', label)
  }

  // な形容词、名词后面的だ、です
  for (const [tail, label] of [
    ['だ', 'だ'],
    ['だった', '过去'],
    ['ではない', '否定'],
    ['じゃない', '否定'],
    ['ではなかった', '过去否定'],
    ['な', '修饰名词'],
    ['に', '副词形'],
    ['です', 'です'],
    ['でした', '过去'],
  ]) {
    add(tail, '', label)
  }
  return rules
})()

/** 活用过的形倒推出来的候选：原形 → 一路用了哪些规则（从外往里） */
function deinflect(word: string): Map<string, string[]> {
  const found = new Map<string, string[]>([[word, []]])
  let frontier = [word]
  for (let depth = 0; depth < 3 && frontier.length > 0; depth++) {
    const next: string[] = []
    for (const form of frontier) {
      const chain = found.get(form) ?? []
      for (const rule of RULES) {
        if (!form.endsWith(rule.from) || form.length <= rule.from.length) continue
        const candidate = form.slice(0, -rule.from.length) + rule.to
        if (found.has(candidate)) continue
        found.set(candidate, [...chain, rule.label])
        next.push(candidate)
      }
    }
    frontier = next
  }
  found.delete(word)
  return found
}

/** 每个条目拿来比的几个写法（已经 normalize 过） */
function keysOf(entry: Entry): string[] {
  if (entry.kind === 'grammar') {
    return [entry.pattern, ...(entry.variants ?? [])].map(normalize)
  }
  const keys = [entry.headword, entry.reading]
  if (entry.conjugation === 'vs' && entry.headword !== 'する') {
    keys.push(`${entry.headword}する`, `${entry.reading}する`)
  }
  return keys.map(normalize)
}

/** 拿来按中文意思查的文字 */
function meaningOf(entry: Entry): string {
  return entry.kind === 'grammar' ? entry.meaning : entry.senses.join('　')
}

/** 词的义项：没有中文释义（服务器词库里有些词只有英文）时用英文 */
export function sensesOf(entry: WordEntry): { senses: string[]; english: boolean } {
  if (entry.senses.length > 0 || !entry.english?.length) return { senses: entry.senses, english: false }
  return { senses: entry.english, english: true }
}

export const ENTRIES: Entry[] = [...WORDS, ...GRAMMAR]

const BY_ID = new Map(ENTRIES.map((entry) => [entry.id, entry]))

export function entryById(id: string): Entry | undefined {
  return BY_ID.get(id)
}

/** 条目的名字：词是词形，句型是句型 */
export function titleOf(entry: Entry): string {
  return entry.kind === 'grammar' ? entry.pattern : entry.headword
}

const CJK = /[一-鿿]/

/** 查的词拆成哪几种写法去对：原样、罗马字转的假名、倒推出来的原形 */
export interface QueryForms {
  raw: string
  /** 原样（规范化过），打罗马字时还有转成的假名 */
  variants: string[]
  /** 每个写法：它本身（chain 空），加上倒推出来的原形（chain 是一路用了哪些规则，从外往里） */
  forms: Map<string, { chain: string[]; from: string }>
}

export function queryForms(query: string): QueryForms {
  const raw = query.normalize('NFKC').trim()
  const direct = normalize(raw)
  if (direct === '') return { raw, variants: [], forms: new Map() }

  // 打的是罗马字：也当假名查一遍（akirameta → あきらめた）
  const variants = [direct]
  if (isRomaji(raw.replace(/\s/g, ''))) {
    const kana = normalize(toHiragana(raw.toLowerCase()))
    if (!/[a-z]/.test(kana) && kana !== direct) variants.push(kana)
  }

  const forms = new Map<string, { chain: string[]; from: string }>()
  for (const v of variants) {
    if (!forms.has(v)) forms.set(v, { chain: [], from: v })
    for (const [form, chain] of deinflect(v)) {
      if (!forms.has(form)) forms.set(form, { chain, from: v })
    }
  }
  return { raw, variants, forms }
}

/** 活用链写给人看：从里往外，「ない形・た形」 */
export function viaLabel(chain: string[]): string {
  return [...chain].reverse().join('・')
}

/** 手写的精选条目里查。服务器词库在 remote.ts，结果由页面合起来 */
export function search(query: string): Hit[] {
  const { raw, variants, forms } = queryForms(query)
  if (variants.length === 0) return []

  const hits: Hit[] = []
  for (const entry of ENTRIES) {
    let best = 0
    let via: string | undefined
    const keys = keysOf(entry)
    for (const [form, { chain }] of forms) {
      const inflected = chain.length > 0
      for (const key of keys) {
        let score = 0
        if (key === form) score = inflected ? 92 : 100
        else if (inflected) continue
        else if (key.startsWith(form)) score = 72
        else if (form.length >= 2 && key.includes(form)) score = 56
        // 粘进来一句话，里面有这个句型、这个词
        else if (entry.kind === 'grammar' && key.length >= 3 && form.includes(key)) score = 64
        else if (entry.kind === 'word' && key.length >= 2 && form.includes(key)) score = 44
        if (score > best) {
          best = score
          via = inflected ? viaLabel(chain) : undefined
        }
      }
    }
    // 中文意思：「放弃」查到「諦める」
    if (best < 50 && CJK.test(raw) && meaningOf(entry).includes(raw)) best = 50
    if (best > 0) hits.push({ entry, score: best, via })
  }

  return hits.sort((a, b) => b.score - a.score || titleOf(a.entry).length - titleOf(b.entry).length).slice(0, 50)
}

/** 今天的一个词：按日子轮，同一天打开几次都是同一个 */
export function wordOfTheDay(date = new Date()): WordEntry {
  const day = Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000)
  return WORDS[day % WORDS.length]
}

// ---- 查过的 -----------------------------------------------------------------

const HISTORY_KEY = 'kotoba:dict-history'
const HISTORY_MAX = 12

export function loadHistory(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((s): s is string => typeof s === 'string').slice(0, HISTORY_MAX) : []
  } catch {
    return []
  }
}

export function remember(query: string): string[] {
  const text = query.trim()
  if (text === '') return loadHistory()
  const next = [text, ...loadHistory().filter((q) => q !== text)].slice(0, HISTORY_MAX)
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  } catch {
    // 存不了就只是不记
  }
  return next
}

export function clearHistory() {
  try {
    localStorage.removeItem(HISTORY_KEY)
  } catch {
    // 同上
  }
}

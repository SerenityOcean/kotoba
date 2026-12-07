import type { WordEntry } from './types'

/**
 * 活用表：从辞书形和活用类型推出来，不用一形一形地存。
 * 五段动词按词尾所在的那一行变（う段 → あ、い、え、お段），下面五串是同一列对齐的。
 */
export const U = 'うくぐすつぬぶむる'
export const A = 'わかがさたなばまら'
export const I = 'いきぎしちにびみり'
export const E = 'えけげせてねべめれ'
export const O = 'おこごそとのぼもろ'

/** 一形。text 可能带注音（来[こ]ない），用 Furigana 渲染 */
export interface Form {
  label: string
  text: string
}

/** 五段动词的て形、た形：音便 */
function godanTe(entry: WordEntry, ta: boolean): string {
  const stem = entry.headword.slice(0, -1)
  const end = entry.headword.slice(-1)
  const t = ta ? 'た' : 'て'
  const d = ta ? 'だ' : 'で'
  // 行く是例外：行って，不是行いて
  if (end === 'く' && entry.reading.endsWith('いく')) return `${stem}っ${t}`
  if (end === 'く') return `${stem}い${t}`
  if (end === 'ぐ') return `${stem}い${d}`
  if (end === 'す') return `${stem}し${t}`
  if ('うつる'.includes(end)) return `${stem}っ${t}`
  return `${stem}ん${d}`
}

function godan(entry: WordEntry): Form[] {
  const stem = entry.headword.slice(0, -1)
  const k = U.indexOf(entry.headword.slice(-1))
  if (k < 0) return []
  // ある的否定是「ない」，不是「あらない」
  const nai = entry.reading === 'ある' ? 'ない' : `${stem}${A[k]}ない`
  return [
    { label: 'ます形', text: `${stem}${I[k]}ます` },
    { label: 'て形', text: godanTe(entry, false) },
    { label: 'た形', text: godanTe(entry, true) },
    { label: 'ない形', text: nai },
    { label: '可能形', text: `${stem}${E[k]}る` },
    { label: '受身形', text: `${stem}${A[k]}れる` },
    { label: '使役形', text: `${stem}${A[k]}せる` },
    { label: '意向形', text: `${stem}${O[k]}う` },
    { label: '命令形', text: `${stem}${E[k]}` },
    { label: '仮定形', text: `${stem}${E[k]}ば` },
  ]
}

function ichidan(entry: WordEntry): Form[] {
  const stem = entry.headword.slice(0, -1)
  return [
    { label: 'ます形', text: `${stem}ます` },
    { label: 'て形', text: `${stem}て` },
    { label: 'た形', text: `${stem}た` },
    { label: 'ない形', text: `${stem}ない` },
    { label: '可能形', text: `${stem}られる` },
    { label: '受身形', text: `${stem}られる` },
    { label: '使役形', text: `${stem}させる` },
    { label: '意向形', text: `${stem}よう` },
    { label: '命令形', text: `${stem}ろ` },
    { label: '仮定形', text: `${stem}れば` },
  ]
}

function suru(entry: WordEntry): Form[] {
  // 「勉強」这种名词，活用的是「勉強する」
  const base = entry.headword === 'する' ? '' : entry.headword.replace(/する$/, '')
  return [
    { label: 'ます形', text: `${base}します` },
    { label: 'て形', text: `${base}して` },
    { label: 'た形', text: `${base}した` },
    { label: 'ない形', text: `${base}しない` },
    { label: '可能形', text: `${base}できる` },
    { label: '受身形', text: `${base}される` },
    { label: '使役形', text: `${base}させる` },
    { label: '意向形', text: `${base}しよう` },
    { label: '命令形', text: `${base}しろ` },
    { label: '仮定形', text: `${base}すれば` },
  ]
}

/** 来る：汉字不变，读音跟着变，所以每一形都注上音 */
function kuru(entry: WordEntry): Form[] {
  const kanji = entry.headword.startsWith('来')
  const forms: [string, string, string][] = [
    ['ます形', 'き', 'ます'],
    ['て形', 'き', 'て'],
    ['た形', 'き', 'た'],
    ['ない形', 'こ', 'ない'],
    ['可能形', 'こ', 'られる'],
    ['受身形', 'こ', 'られる'],
    ['使役形', 'こ', 'させる'],
    ['意向形', 'こ', 'よう'],
    ['命令形', 'こ', 'い'],
    ['仮定形', 'く', 'れば'],
  ]
  return forms.map(([label, reading, tail]) => ({
    label,
    text: kanji ? `来[${reading}]${tail}` : `${reading}${tail}`,
  }))
}

function adjI(entry: WordEntry): Form[] {
  // いい 的活用都从「よい」变
  const stem = entry.reading === 'いい' ? 'よ' : entry.headword.slice(0, -1)
  return [
    { label: '否定', text: `${stem}くない` },
    { label: '过去', text: `${stem}かった` },
    { label: '过去否定', text: `${stem}くなかった` },
    { label: 'て形', text: `${stem}くて` },
    { label: '副词形', text: `${stem}く` },
    { label: '仮定形', text: `${stem}ければ` },
    { label: '名词化', text: `${stem}さ` },
  ]
}

function adjNa(entry: WordEntry): Form[] {
  const w = entry.headword
  return [
    { label: '断定', text: `${w}だ` },
    { label: '否定', text: `${w}ではない` },
    { label: '过去', text: `${w}だった` },
    { label: '过去否定', text: `${w}ではなかった` },
    { label: 'て形', text: `${w}で` },
    { label: '修饰名词', text: `${w}な` },
    { label: '副词形', text: `${w}に` },
  ]
}

/** 这个词的活用表；不活用的词是空的 */
export function conjugate(entry: WordEntry): Form[] {
  switch (entry.conjugation) {
    case 'v5':
      return godan(entry)
    case 'v1':
      return ichidan(entry)
    case 'vs':
      return suru(entry)
    case 'vk':
      return kuru(entry)
    case 'adj-i':
      return adjI(entry)
    case 'adj-na':
      return adjNa(entry)
    default:
      return []
  }
}

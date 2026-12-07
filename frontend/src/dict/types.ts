/**
 * 词典条目的样子。现在数据在前端（data.ts 的样例词库），以后换成后端的 /api/dict，
 * 回来的也是这两种 —— 页面只认这里的类型，不管数据从哪来。
 *
 * 日语一律用方括号记注音（諦[あきら]める），和全站的振り仮名同一套（reading.ts 的 RUBY）。
 */

/** 例句：日语带注音，后面跟中文 */
export interface Example {
  ja: string
  zh: string
}

/**
 * 活用怎么变。v5 五段、v1 一段、vs サ变（名词加する）、vk 来る；
 * adj-i い形容词、adj-na な形容词。名词、副词这些不变的不写
 */
export type Conjugation = 'v5' | 'v1' | 'vs' | 'vk' | 'adj-i' | 'adj-na'

export interface WordEntry {
  kind: 'word'
  /** 网址里用的，罗马字 */
  id: string
  headword: string
  /** 平假名 */
  reading: string
  /** 词性，写给人看的：一段动词、い形容词、名词…… */
  pos: string
  conjugation?: Conjugation
  /** 自动词 / 他动词 */
  transitivity?: '自' | '他'
  /** 自他对应的另一个词的 id */
  pair?: string
  /** JLPT：5 = N5 … 1 = N1；不在考纲里的不写 */
  level?: number
  /** 一条一个义项 */
  senses: string[]
  /** 怎么用：带的助词、固定搭配 */
  usage?: string[]
  examples: Example[]
  /** 辨析：和近义词、和中文同形词的区别 */
  note?: string
  /** 相关条目的 id */
  related?: string[]
}

export interface GrammarEntry {
  kind: 'grammar'
  id: string
  /** 〜わけにはいかない */
  pattern: string
  /** 别的写法、口语形，查的时候也认 */
  variants?: string[]
  level?: number
  /** 一句话的意思 */
  meaning: string
  /** 接续：前面接什么 */
  connection: string[]
  explanation: string
  examples: Example[]
  /** 和相近句型的区别 */
  compare?: { pattern: string; difference: string }[]
  related?: string[]
}

export type Entry = WordEntry | GrammarEntry

/** 查到的一条：多高分、怎么对上的（「諦めた」是「諦める」的た形） */
export interface Hit {
  entry: Entry
  score: number
  /** 查的是活用过的形时，说明一下是哪一形 */
  via?: string
}

import { useCallback, useState } from 'react'

/**
 * 振り仮名显示到什么程度：全部、只注难字、隐藏。
 *
 * 「只注难字」是给已经过了入门的读者的：「私」「今日」「時間」上的读音只是添乱。
 * 难不难按汉字算 —— 底字全是初级汉字（下面那张表）的就不注。按字不按词，所以是个近似：
 * 字简单但读法特别的词（「今日」「大人」）也会被藏掉。藏掉的不是没了，指针停上去、
 * 手指点一下就浮出来（index.css 的 .furigana-hard / .furigana-off）。
 */
export type FuriganaMode = 'all' | 'hard' | 'off'

const ORDER: readonly FuriganaMode[] = ['all', 'hard', 'off']

export const FURIGANA_LABEL: Record<FuriganaMode, string> = {
  all: '全部',
  hard: '只注难字',
  off: '隐藏',
}

/** 挂在正文容器上的 class */
export const FURIGANA_CLASS: Record<FuriganaMode, string> = {
  all: '',
  hard: 'furigana-hard',
  off: 'furigana-off',
}

/** 初级汉字：大致是 JLPT N5、N4 的范围，三百来个。只用来决定注不注音，不求和哪份官方表一字不差 */
const EASY = new Set(
  '一二三四五六七八九十百千万円日月火水木金土曜年時分半間今何先来行帰食飲見聞読書話買出入休' +
    '上下左右中外前後東西南北大小高安新古長多少早白人男女子父母友名本語学校生気天雨電車山川' +
    '口目耳手足力花魚会同事自社発者地業方場員立開問代明動京通言理体田主題意不作用度強公持野' +
    '以思家世正院心界教文元重近考画海売知道集別物使品計死特私始朝運終台広住真有料工建空急止' +
    '送切転研究楽起着店病質待試族銀映親験英医仕去味写字答夜音注歌悪図週室歩風紙黒春赤青館屋' +
    '色走秋夏習駅洋旅服夕借肉貸堂鳥飯勉冬昼茶弟牛兄犬妹姉漢々',
)

/** 这个词的底字是不是都是初级汉字 */
export function isEasy(base: string): boolean {
  for (const char of base) {
    if (!EASY.has(char)) return false
  }
  return true
}

function read(key: string, fallback: FuriganaMode): FuriganaMode {
  try {
    const stored = localStorage.getItem(key)
    // 以前只有开和关两档，存的是 on / off
    if (stored === 'on') return 'all'
    return (ORDER as readonly string[]).includes(stored ?? '') ? (stored as FuriganaMode) : fallback
  } catch {
    return fallback
  }
}

/** 这一页的振り仮名显示到什么程度，记在本机。cycle 换到下一档 */
export function useFuriganaMode(key: string, fallback: FuriganaMode) {
  const [mode, setMode] = useState(() => read(key, fallback))
  const cycle = useCallback(() => {
    setMode((now) => {
      const next = ORDER[(ORDER.indexOf(now) + 1) % ORDER.length]
      try {
        localStorage.setItem(key, next)
      } catch {
        // 存不了就只管这一次
      }
      return next
    })
  }, [key])
  return [mode, cycle] as const
}

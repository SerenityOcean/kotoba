/**
 * 生の日本語：不是课文的日语。店门口的告示、居酒屋的黑板、朋友的 LINE、电饭锅的说明书……
 * 都短，但用词、格式和课本差得远。每件都是站里自己写的，按真实的样子排出来。
 *
 * 正文里 `{2|体調不良のため}` 是一个注释点：数字对着 notes 里的第几条，点开看读音和讲解。
 * 真实的东西不注振假名 —— 读音放在注释里。
 */

export interface Note {
  /** 原文里那一截 */
  phrase: string
  reading: string
  note: string
}

export interface Question {
  q: string
  options: string[]
  answer: number
  why: string
}

export type Body =
  | { type: 'notice'; heading: string; paragraphs: string[]; highlight: string; sign: string }
  | { type: 'menu'; heading: string; sections: { name: string; items: { name: string; price: string }[] }[]; foot: string }
  | { type: 'chat'; with: string; messages: { me: boolean; text: string; time: string }[] }
  | { type: 'manual'; heading: string; steps: string[]; cautions: string[] }
  | { type: 'flyer'; badge: string; heading: string; lines: string[]; price: string; foot: string }
  | { type: 'form'; heading: string; intro: string; fields: { label: string; hint: string }[] }

export interface RealiaItem {
  slug: string
  title: string
  kind: '告示' | 'メニュー' | 'LINE' | '説明書' | '広告' | '書類'
  level: number
  /** 在哪会碰到它 */
  scene: string
  body: Body
  notes: Note[]
  question: Question
}

export const REALIA: RealiaItem[] = [
  {
    slug: 'rinji-kyugyo',
    title: '臨時休業のお知らせ',
    kind: '告示',
    level: 3,
    scene: '荞麦面店门口贴的告示',
    body: {
      type: 'notice',
      heading: 'お知らせ',
      paragraphs: [
        '平素より{1|格別のご愛顧}を賜り、誠にありがとうございます。',
        '誠に勝手ながら、店主{2|体調不良のため}、下記の期間を{3|臨時休業}とさせていただきます。',
        'お客様には{4|大変ご迷惑をおかけいたしますが}、何卒ご了承くださいますよう、お願い申し上げます。',
      ],
      highlight: '十二月二十日（土）〜 二十二日（月）',
      sign: 'そば処 ひなた　店主',
    },
    notes: [
      { phrase: '格別のご愛顧', reading: 'かくべつのごあいこ', note: '“一直以来特别的关照”。店家告示开头的固定客套，意思就是“感谢光顾”，整句当一块记。' },
      { phrase: '体調不良のため', reading: 'たいちょうふりょうのため', note: '身体不舒服。「〜のため」在告示里表示原因，比「〜から」正式。' },
      { phrase: '臨時休業', reading: 'りんじきゅうぎょう', note: '临时停业。对比「定休日（ていきゅうび）」：固定的休息日。' },
      { phrase: '大変ご迷惑をおかけいたしますが', reading: 'たいへんごめいわくをおかけいたしますが', note: '“给您添了很大麻烦”。「おかけいたします」是「かける」的谦让语，道歉告示几乎都有这一句。' },
    ],
    question: {
      q: '12 月 21 日（周日）去这家店，能吃到荞麦面吗？',
      options: ['能', '不能'],
      answer: 1,
      why: '20 日到 22 日都是临时停业，21 日在这中间。',
    },
  },
  {
    slug: 'izakaya',
    title: '本日のおすすめ',
    kind: 'メニュー',
    level: 4,
    scene: '居酒屋门口的小黑板',
    body: {
      type: 'menu',
      heading: '本日のおすすめ',
      sections: [
        {
          name: '定食（ごはん・味噌汁付き）',
          items: [
            { name: '{1|鯖の味噌煮}定食', price: '980円' },
            { name: '{2|日替わり}唐揚げ定食', price: '880円' },
          ],
        },
        {
          name: '一品',
          items: [
            { name: '冷奴', price: '380円' },
            { name: 'だし巻き玉子', price: '480円' },
          ],
        },
      ],
      foot: '※ごはん{3|大盛り無料}　※{4|ラストオーダー} 21:30',
    },
    notes: [
      { phrase: '鯖の味噌煮', reading: 'さばのみそに', note: '味噌炖青花鱼。「〜煮（に）」是炖、煮的做法。' },
      { phrase: '日替わり', reading: 'ひがわり', note: '每天换。「日替わり定食」就是每日套餐，内容天天不一样。' },
      { phrase: '大盛り無料', reading: 'おおもりむりょう', note: '加大份免费。「大盛り」大份，「無料」免费。' },
      { phrase: 'ラストオーダー', reading: 'ラストオーダー', note: '最后点单时间，常写作 L.O.。过了这个时间就不能再点了。' },
    ],
    question: {
      q: '晚上 9 点 45 分进店，还能点菜吗？',
      options: ['能', '不能'],
      answer: 1,
      why: '最后点单是 21:30，已经过了。',
    },
  },
  {
    slug: 'line-yakusoku',
    title: '明日いけそ？',
    kind: 'LINE',
    level: 3,
    scene: '朋友之间约饭的 LINE',
    body: {
      type: 'chat',
      with: 'みほ',
      messages: [
        { me: false, text: '明日{1|いけそ}？', time: '20:14' },
        { me: true, text: 'ごめん、{2|ちょい無理かも}💦 バイト入っちゃった', time: '20:31' },
        { me: false, text: '{3|りょ}！じゃあ来週は？', time: '20:32' },
        { me: true, text: '来週なら水曜{4|空いてる}よ〜', time: '20:35' },
        { me: false, text: 'おけ、水曜ね！店さがしとく🍜', time: '20:35' },
      ],
    },
    notes: [
      { phrase: 'いけそ', reading: 'いけそう', note: '「行けそう？」的缩略，“看样子能去吗？”。聊天里常把最后的「う」吞掉。' },
      { phrase: 'ちょい無理かも', reading: 'ちょいむりかも', note: '「ちょっと無理かもしれない」的口语缩略：“可能有点不行”。委婉的拒绝。' },
      { phrase: 'りょ', reading: 'りょ', note: '「了解（りょうかい）」的极简写法，年轻人聊天里的“收到”。' },
      { phrase: '空いてる', reading: 'あいてる', note: '「空いている」：有空。口语里「〜ている」常说成「〜てる」。' },
    ],
    question: {
      q: '两个人最后约在哪天？',
      options: ['明天', '下周三', '还没定'],
      answer: 1,
      why: '「来週なら水曜空いてるよ」→「おけ、水曜ね」。',
    },
  },
  {
    slug: 'suihanki',
    title: 'ご使用前に必ずお読みください',
    kind: '説明書',
    level: 2,
    scene: '电饭锅说明书的一页',
    body: {
      type: 'manual',
      heading: '炊飯のしかた',
      steps: [
        '米を{1|計量カップ}で正確にはかり、よく洗います。',
        '内釜に米を入れ、{2|目盛り}に合わせて水を加えます。',
        '内釜を本体にセットし、ふたを閉めます。',
        '「炊飯」ボタンを押すと、{3|炊き上がり}までの時間が表示されます。',
      ],
      cautions: [
        '炊飯中は蒸気口に手や顔を近づけないでください。{4|やけどのおそれがあります}。',
        '内釜は必ず本体から取り出して洗ってください。',
      ],
    },
    notes: [
      { phrase: '計量カップ', reading: 'けいりょうカップ', note: '量杯。电饭锅附带的那个，一杯是 1 合（約 180ml）。' },
      { phrase: '目盛り', reading: 'めもり', note: '刻度。内锅侧面的线，按米的杯数加水到对应的线。' },
      { phrase: '炊き上がり', reading: 'たきあがり', note: '饭煮好。「〜上がり」表示完成，如「焼き上がり」烤好。' },
      { phrase: 'やけどのおそれがあります', reading: 'やけどのおそれがあります', note: '“有烫伤的危险”。「〜おそれがある」是说明书、新闻里常见的“有……的可能”，只用于坏事。' },
    ],
    question: {
      q: '按下「炊飯」之后，屏幕上会显示什么？',
      options: ['米的量', '离煮好还要多久', '水的温度'],
      answer: 1,
      why: '「炊き上がりまでの時間が表示されます」。',
    },
  },
  {
    slug: 'gym-flyer',
    title: '入会金0円キャンペーン',
    kind: '広告',
    level: 3,
    scene: '车站发的健身房传单',
    body: {
      type: 'flyer',
      badge: '今月末まで！',
      heading: '{1|入会金}0円キャンペーン',
      lines: ['24時間営業・駅から徒歩3分', '{2|初月}の月会費が半額に！', '{3|手ぶらでOK}　ウェア・タオル無料レンタル'],
      price: '月会費 7,980円 → 初月 3,990円',
      foot: '※{4|他のキャンペーンとの併用はできません}',
    },
    notes: [
      { phrase: '入会金', reading: 'にゅうかいきん', note: '入会费，第一次加入时一次性交的钱。和每月的「月会費」不一样。' },
      { phrase: '初月', reading: 'しょげつ', note: '第一个月。' },
      { phrase: '手ぶらでOK', reading: 'てぶらでオーケー', note: '空着手来就行。「手ぶら」是手里什么都不拿。' },
      { phrase: '他のキャンペーンとの併用はできません', reading: 'ほかのキャンペーンとのへいようはできません', note: '不能和别的优惠同时用。「併用（へいよう）」是同时使用，广告小字里的常客。' },
    ],
    question: {
      q: '这个月加入，第一个月一共要付多少？',
      options: ['7,980 円', '3,990 円', '0 円'],
      answer: 1,
      why: '入会费是 0，第一个月的月费半价 3,990 円。',
    },
  },
  {
    slug: 'tenshutsu',
    title: '転出届',
    kind: '書類',
    level: 2,
    scene: '区役所搬家要填的表',
    body: {
      type: 'form',
      heading: '転出届',
      intro: '{1|太枠内}をご記入ください。',
      fields: [
        { label: '{2|届出人}氏名', hint: '山田 太郎' },
        { label: '現住所', hint: '東京都杉並区…' },
        { label: '{3|転出予定日}', hint: '令和9年1月10日' },
        { label: '{4|新住所}', hint: '大阪府大阪市…' },
      ],
    },
    notes: [
      { phrase: '太枠内', reading: 'ふとわくない', note: '粗线框里面。日本的表格常说「太枠内をご記入ください」：只填粗框里的。' },
      { phrase: '届出人', reading: 'とどけでにん', note: '申报人，就是来交这张表的人。' },
      { phrase: '転出予定日', reading: 'てんしゅつよていび', note: '预定搬出的日期。「転出」是从这个区搬走，「転入」是搬进来。' },
      { phrase: '新住所', reading: 'しんじゅうしょ', note: '新地址。' },
    ],
    question: {
      q: '这张表是在什么时候交的？',
      options: ['搬进新区时', '从现在的区搬走时', '换工作时'],
      answer: 1,
      why: '「転出」是从这里搬出去。搬进去时交的是「転入届」。',
    },
  },
]

export function findRealia(slug: string): RealiaItem | undefined {
  return REALIA.find((item) => item.slug === slug)
}

/** 把 `{2|体調不良のため}` 切开：普通文字和注释点交替 */
export function splitMarks(text: string): ({ text: string } | { n: number; text: string })[] {
  const parts: ({ text: string } | { n: number; text: string })[] = []
  let cursor = 0
  for (const match of text.matchAll(/\{(\d+)\|([^}]+)\}/g)) {
    if (match.index > cursor) parts.push({ text: text.slice(cursor, match.index) })
    parts.push({ n: Number(match[1]), text: match[2] })
    cursor = match.index + match[0].length
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor) })
  return parts
}

/** 不带注释记号的纯文字，卡片上的摘要用 */
export function plainOf(text: string): string {
  return text.replace(/\{\d+\|([^}]+)\}/g, '$1')
}

export const STORY = [
  [
    { w: "朝", r: "あさ", g: "早上" },
    { w: "、" },
    { w: "テーブル", r: "テーブル", g: "桌子" },
    { w: "に" },
    { w: "パン", r: "パン", g: "面包" },
    { w: "が" },
    { w: "ありました", r: "ありました", g: "有（过去式）" },
    { w: "。" },
  ],
  [
    { w: "シャワー", r: "シャワー", g: "淋浴" },
    { w: "の" },
    { w: "あと", r: "あと", g: "……之后" },
    { w: "、" },
    { w: "パン", r: "パン", g: "面包" },
    { w: "が" },
    { w: "ありません", r: "ありません", g: "没有" },
    { w: "。" },
  ],
  [
    { w: "猫", r: "ねこ", g: "猫" },
    { w: "の" },
    { w: "大福", r: "だいふく", g: "猫的名字，本来是一种糯米点心", hard: true },
    { w: "も", g: "也" },
    { w: "、" },
    { w: "いません", r: "いません", g: "不在（人、动物）" },
    { w: "。" },
  ],
  [
    { w: "「" },
    { w: "大福", r: "だいふく", g: "猫的名字，本来是一种糯米点心", hard: true },
    { w: "！" },
    { w: "また", r: "また", g: "又、再一次" },
    { w: "？" },
    { w: "」" },
  ],
]

export const STORY_ZH = "早上，桌上放着面包。洗完澡回来，面包没了。猫大福也不见了。「大福！又是你？」"

export const WORDS = [
  { id: "neko", w: "猫", r: "ねこ", pos: "名词", level: "N5", senses: ["猫"], use: ["猫がいる"] },
  { id: "asa", w: "朝", r: "あさ", pos: "名词", level: "N5", senses: ["早上"], use: ["朝ごはん"] },
  { id: "pan", w: "パン", r: "パン", pos: "名词", level: "N5", senses: ["面包"], note: "来自葡萄牙语 pão" },
  { id: "table", w: "テーブル", r: "テーブル", pos: "名词", level: "N5", senses: ["桌子"] },
  { id: "daifuku", w: "大福", r: "だいふく", pos: "名词", level: "N5", senses: ["糯米点心", "在这个故事里，是猫的名字"] },
  { id: "mata", w: "また", r: "また", pos: "副词", level: "N5", senses: ["又、再一次"] },
  { id: "shower", w: "シャワー", r: "シャワー", pos: "名词", level: "N5", senses: ["淋浴"] },
  {
    id: "benkyou",
    w: "勉強",
    r: "べんきょう",
    pos: "名词・サ变动词",
    level: "N5",
    senses: ["学习；用功", "（做生意）让价", "（经历）长见识"],
    use: ["勉強する", "勉強になる"],
    note: "和中文的「勉强」不是一个意思",
  },
]

export const TADOKU = [
  { kind: "cover", glyph: "朝", title: "早饭之前", level: "N5", minutes: 2, chars: 180, by: "样例" },
  { kind: "plain", title: "电车里的空位", level: "N4", minutes: 4, chars: 640, by: "样例", line: "窓の外は、まだ暗かった。" },
  { kind: "quote", title: "一句", level: "N5", by: "样例", line: "猫は、パンの匂いがわかる。" },
]

export const NAV = [
  ["cover", "扉", "封面"],
  ["desk", "首", "书桌"],
  ["shelf", "読", "阅读"],
  ["exam", "考", "应试"],
  ["tadoku", "多", "多读"],
  ["dict", "辞", "辞书"],
  ["cards", "札", "卡片"],
  ["higan", "岸", "彼岸"],
  ["library", "料", "资料"],
]

export const CRUMB = {
  cover: "封面",
  enter: "落名",
  desk: "书桌",
  shelf: "阅读",
  reader: "阅读",
  dict: "辞书",
  cards: "卡片",
  review: "复习",
  higan: "彼岸",
  tadoku: "多读",
  library: "资料",
  exam: "应试",
}

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch])
}

export function searchWords(query) {
  const q = query.trim()
  if (!q) return WORDS
  return WORDS.filter((word) =>
    [word.w, word.r, word.pos, ...(word.senses ?? []), word.note ?? ""].some((part) => part.includes(q)),
  )
}

export function findWord(id) {
  return WORDS.find((word) => word.id === id) ?? null
}

export const CAT = `
<svg viewBox="0 0 148 108" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M34 70c1-18 16-32 34-30 4-14 18-18 28-8 3-8 14-10 20-2 10 3 22 16 20 34-3 20-26 30-52 28S33 88 34 70z"/>
  <path d="M58 34c1-12 10-18 16-14"/>
  <path d="M86 30c6-12 16-14 20-6"/>
  <path d="M62 62c3 3 8 3 10 0"/>
  <path d="M96 62c3 3 8 3 10 0"/>
  <path d="M78 74c6 5 14 5 18-1"/>
  <path d="M30 66c-10 2-14 10-11 16"/>
  <path d="M118 78c12 6 20 2 22-6"/>
  <circle cx="70" cy="66" r="1.3" fill="currentColor" stroke="none"/>
  <circle cx="104" cy="66" r="1.3" fill="currentColor" stroke="none"/>
</svg>`

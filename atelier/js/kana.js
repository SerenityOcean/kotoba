const SYL = {
  a: "あ", i: "い", u: "う", e: "え", o: "お",
  ka: "か", ki: "き", ku: "く", ke: "け", ko: "こ",
  ga: "が", gi: "ぎ", gu: "ぐ", ge: "げ", go: "ご",
  sa: "さ", shi: "し", su: "す", se: "せ", so: "そ",
  za: "ざ", ji: "じ", zu: "ず", ze: "ぜ", zo: "ぞ",
  ta: "た", chi: "ち", tsu: "つ", te: "て", to: "と",
  da: "だ", di: "ぢ", du: "づ", de: "で", do: "ど",
  na: "な", ni: "に", nu: "ぬ", ne: "ね", no: "の",
  ha: "は", hi: "ひ", fu: "ふ", he: "へ", ho: "ほ",
  ba: "ば", bi: "び", bu: "ぶ", be: "べ", bo: "ぼ",
  pa: "ぱ", pi: "ぴ", pu: "ぷ", pe: "ぺ", po: "ぽ",
  ma: "ま", mi: "み", mu: "む", me: "め", mo: "も",
  ya: "や", yu: "ゆ", yo: "よ",
  ra: "ら", ri: "り", ru: "る", re: "れ", ro: "ろ",
  wa: "わ", wo: "を",
  kya: "きゃ", kyu: "きゅ", kyo: "きょ", kyou: "きょう",
  sha: "しゃ", shu: "しゅ", sho: "しょ", shou: "しょう",
  cha: "ちゃ", chu: "ちゅ", cho: "ちょ", chou: "ちょう",
  nya: "にゃ", nyu: "にゅ", nyo: "にょ",
  hya: "ひゃ", hyu: "ひゅ", hyo: "ひょ",
  mya: "みゃ", myu: "みゅ", myo: "みょ",
  rya: "りゃ", ryu: "りゅ", ryo: "りょ",
  gya: "ぎゃ", gyu: "ぎゅ", gyo: "ぎょ",
  ja: "じゃ", ju: "じゅ", jo: "じょ",
  bya: "びゃ", byu: "びゅ", byo: "びょ",
  pya: "ぴゃ", pyu: "ぴゅ", pyo: "ぴょ",
}

const KEYS = Object.keys(SYL).sort((a, b) => b.length - a.length)

function normAscii(raw) {
  return raw
    .replace(/[Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .toLowerCase()
    .replace(/-/g, "ー")
}

function isKana(ch) {
  return /[ぁ-んァ-ンー]/.test(ch)
}

function isPrefix(s) {
  return KEYS.some((key) => key.startsWith(s))
}

export function toKana(raw) {
  const s = normAscii(raw)
  let out = ""
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (isKana(c)) {
      out += c
      i += 1
      continue
    }
    if (c === "っ") {
      out += c
      i += 1
      continue
    }
    if (c === s[i + 1] && /[bcdfghjklmpqrstvwxyz]/.test(c) && c !== "n") {
      const ahead = s.slice(i + 1, i + 4)
      if (KEYS.some((key) => ahead.startsWith(key[0]) && isPrefix(ahead.slice(0, Math.min(ahead.length, key.length))))) {
        out += "っ"
        i += 1
        continue
      }
    }
    let matched = false
    for (const key of KEYS) {
      if (s.startsWith(key, i)) {
        out += SYL[key]
        i += key.length
        matched = true
        break
      }
    }
    if (matched) continue
    const rest = s.slice(i)
    const roman = rest.match(/^[a-z]+/)
    if (roman && isPrefix(roman[0]) && roman[0].length <= 4) {
      out += roman[0]
      break
    }
    if (c === "n") {
      out += "ん"
      i += 1
      continue
    }
    out += c
    i += 1
  }
  return out
}

export function hira(s) {
  return s.replace(/[ァ-ン]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
}

export function sameKana(input, reading) {
  const fold = (value) => hira(toKana(value)).replace(/ー/g, "").replace(/n$/g, "ん")
  return fold(input) !== "" && fold(input) === fold(reading)
}

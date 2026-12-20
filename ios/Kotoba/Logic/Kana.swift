import Foundation

enum Kana {
  static let rows = [
    "あいうえお", "かきくけこ", "さしすせそ", "たちつてと", "なにぬねの", "はひふへほ", "まみむめも", "らりるれろ", "がぎぐげご", "ざじずぜぞ",
    "だぢづでど", "ばびぶべぼ", "ぱぴぷぺぽ", "ぁぃぅぇぉ", "ゃぃゅぇょ", "やいゆえよ", "わううえを",
  ]
  static let table: [String: String] = {
    var t = [
      "shi": "し", "chi": "ち", "tsu": "つ", "fu": "ふ", "ji": "じ", "wa": "わ", "wo": "を", "ya": "や",
      "yu": "ゆ", "yo": "よ", "-": "ー", "nn": "ん", "n'": "ん", "xtsu": "っ", "ltsu": "っ", "xtu": "っ",
      "ltu": "っ", "wi": "うぃ", "we": "うぇ",
    ]
    for (c, row) in zip(
      ["", "k", "s", "t", "n", "h", "m", "r", "g", "z", "d", "b", "p", "x"], rows)
    {
      for (v, k) in zip("aiueo", row) { t[c + String(v)] = String(k) }
    }
    for (c, k) in [
      "ky": "き", "sh": "し", "sy": "し", "ch": "ち", "ty": "ち", "ny": "に", "hy": "ひ", "my": "み",
      "ry": "り", "gy": "ぎ", "j": "じ", "jy": "じ", "zy": "じ", "by": "び", "py": "ぴ", "dy": "ぢ",
      "xy": "", "ly": "", "f": "ふ", "v": "ゔ", "l": "",
    ] {
      for (v, s) in zip("aiueo", ["f", "v", "l"].contains(c) ? "ぁぃぅぇぉ" : "ゃぃゅぇょ")
      where t[c + String(v)] == nil { t[c + String(v)] = k + String(s) }
    }
    return t
  }()
  static func convert(_ raw: String, final: Bool = true) -> String {
    let a = Array(raw.lowercased())
    var i = 0
    var out = ""
    while i < a.count {
      let c = a[i]
      if i + 1 < a.count && c == a[i + 1] && "bcdfghjklmpqrstvwxyz".contains(c) {
        out += "っ"
        i += 1
        continue
      }
      if c == "n" {
        if i + 1 < a.count && a[i + 1] == "n" && i + 2 < a.count && "aiueoy".contains(a[i + 2]) {
          out += "ん"
          i += 1
          continue
        }
        if (i + 1 == a.count && final) || (i + 1 < a.count && !"aiueoyn'".contains(a[i + 1])) {
          out += "ん"
          i += 1
          continue
        }
      }
      var length = min(4, a.count - i)
      while length > 0 && table[String(a[i..<(i + length)])] == nil { length -= 1 }
      if length > 0 {
        out += table[String(a[i..<(i + length)])] ?? ""
        i += length
      } else {
        out.append(c)
        i += 1
      }
    }
    return out
  }
  static func hira(_ text: String) -> String {
    String(
      String.UnicodeScalarView(
        text.unicodeScalars.map {
          (0x30a1...0x30f6).contains($0.value) ? UnicodeScalar($0.value - 96)! : $0
        }))
  }
  static func normalized(_ text: String) -> String {
    var out = ""
    for c in hira(
      convert(text.precomposedStringWithCompatibilityMapping.filter { !$0.isWhitespace }))
    {
      if c == "ー", let last = out.last, let row = rows.first(where: { $0.contains(last) }),
        let i = Array(row).firstIndex(of: last)
      {
        out.append(Array("あいうえお")[i])
      } else {
        out.append(c)
      }
    }
    return out
  }
  static func correct(_ a: String, _ b: String) -> Bool {
    let x = normalized(a)
    return !x.isEmpty
      && b.split(whereSeparator: { "／/".contains($0) }).contains { normalized(String($0)) == x }
  }
  // Keep characters belonging to a longest common subsequence of the nearest reading.
  static func mistakes(_ answer: String, _ readings: String) -> Set<Int> {
    let a = answer.prefix(128).map { normalized(String($0)) }
    var result = Set(a.indices)
    for r in readings.split(whereSeparator: { "／/".contains($0) }) {
      let b = r.prefix(128).map { normalized(String($0)) }
      var d = Array(repeating: Array(repeating: 0, count: b.count + 1), count: a.count + 1)
      for i in a.indices.reversed() {
        for j in b.indices.reversed() {
          d[i][j] = a[i] == b[j] ? 1 + d[i + 1][j + 1] : max(d[i + 1][j], d[i][j + 1])
        }
      }
      var i = 0
      var j = 0
      var wrong = Set<Int>()
      while i < a.count {
        if j < b.count && a[i] == b[j] {
          i += 1
          j += 1
        } else if j < b.count && d[i][j + 1] > d[i + 1][j] {
          j += 1
        } else {
          wrong.insert(i)
          i += 1
        }
      }
      if wrong.count < result.count { result = wrong }
    }
    return result
  }
}

import Foundation

struct Entry: Decodable, Identifiable, Hashable {
  struct Example: Decodable, Hashable { var ja, zh: String }
  struct Compare: Decodable, Hashable { var pattern, difference: String }
  var id, kind: String
  var headword, reading, pos, conjugation, transitivity, pair, note, pattern, meaning,
    explanation: String?
  var level: Int?
  var senses, usage, related, english, spellings, variants, connection: [String]?
  var examples: [Example]
  var compare: [Compare]?
  var title: String { headword ?? pattern ?? "" }
  var definitions: [String] {
    if let meaning { return [meaning] }
    if let senses, !senses.isEmpty { return senses }
    return english ?? []
  }
  var back: String {
    [
      reading, pos, definitions.prefix(3).joined(separator: "；"), examples.first?.ja,
      examples.first?.zh,
    ].compactMap { $0 }.filter { !$0.trim.isEmpty }.joined(separator: "\n")
  }
  var forms: [(String, String)] { Lexicon.conjugate(title, reading ?? "", conjugation ?? "") }
}
struct Hit: Decodable, Identifiable {
  var entry: Entry
  var score: Int
  var via: String?
  var id: String { entry.id }
}
struct Translation: Decodable {
  struct Token: Decodable { var surface, baseForm: String }
  var ja, annotated: String
  var words: [Token]
}
enum Lexicon {
  struct Rule: Decodable { var from, to, label: String }
  static let rules: [Rule] = resource("rules")
  static let entries: [Entry] = resource("entries")
  static let words = entries.filter { $0.kind == "word" }
  static let grammar = entries.filter { $0.kind == "grammar" }
  static var today: Entry? {
    let now = Date()
    let day = Int(now.timeIntervalSince1970) + TimeZone.current.secondsFromGMT(for: now)
    return words.isEmpty ? nil : words[day / 86400 % words.count]
  }
  static func chinese(_ q: String) -> Bool {
    q.range(of: "[一-鿿]", options: .regularExpression) != nil
      && q.range(of: "[ぁ-ゖァ-ヺー]", options: .regularExpression) == nil
  }
  static func clean(_ q: String) -> String {
    Kana.hira(
      q.precomposedStringWithCompatibilityMapping.lowercased().filter {
        !$0.isWhitespace && !"〜~・、。,.「」".contains($0)
      })
  }
  static func query(_ raw: String) -> ([(String, String)], String) {
    let direct = clean(raw)
    var keys = [direct]
    if direct.allSatisfy({ $0.isASCII }), !direct.isEmpty {
      let k = Kana.convert(direct)
      if k != direct && !k.contains(where: { $0.isASCII && $0.isLetter }) { keys.append(k) }
    }
    var forms = keys.map { ($0, "") }
    var seen = Set(keys)
    var frontier = forms
    for _ in 0..<3 {
      var next = [(String, String)]()
      for (word, label) in frontier {
        for rule in rules where word.hasSuffix(rule.from) && word.count > rule.from.count {
          let candidate = String(word.dropLast(rule.from.count)) + rule.to
          if seen.insert(candidate).inserted {
            next.append((candidate, rule.label + (label.isEmpty ? "" : "・" + label)))
          }
        }
      }
      forms += next
      frontier = next
    }
    var path = "dict/search?q=" + raw.escaped
    for k in keys { path += "&k=" + k.escaped }
    for (form, via) in forms.dropFirst(keys.count).prefix(120) {
      path += "&d=" + (form + "|" + via).escaped
    }
    return (forms, path)
  }
  static func search(_ raw: String, _ forms: [(String, String)]) -> [Hit] {
    entries.compactMap { entry -> Hit? in
      var keys = [entry.title, entry.reading ?? ""] + (entry.variants ?? [])
      if entry.conjugation == "vs" && entry.title != "する" { keys += keys.map { $0 + "する" } }
      keys = keys.map(clean).filter { !$0.isEmpty }
      var best = 0
      var via: String?
      for (q, label) in forms where !q.isEmpty {
        for key in keys {
          var score = 0
          if key == q {
            score = label.isEmpty ? 100 : 92
          } else if !label.isEmpty {
            continue
          } else if key.hasPrefix(q) {
            score = 72
          } else if q.count >= 2 && key.contains(q) {
            score = 56
          } else if q.contains(key) && key.count >= (entry.kind == "grammar" ? 3 : 2) {
            score = entry.kind == "grammar" ? 64 : 44
          }
          if score > best {
            best = score
            via = label.isEmpty ? nil : label
          }
        }
      }
      if best < 50 && chinese(raw) && entry.definitions.contains(where: { $0.contains(raw) }) {
        best = 50
        via = "中文意思"
      }
      return best == 0 ? nil : Hit(entry: entry, score: best, via: via)
    }.sorted {
      $0.score == $1.score ? $0.entry.title.count < $1.entry.title.count : $0.score > $1.score
    }
  }
  /// The curated entries, with the dictionary's words among them. A word both have is shown once, as
  /// the curated entry, in the better of its two places.
  static func merge(_ curated: [Hit], _ words: [Hit]) -> [Hit] {
    var all = curated
    let own = all.count
    for h in words {
      if let i = all.prefix(own).firstIndex(where: {
        $0.entry.title == h.entry.title && $0.entry.reading == h.entry.reading
      }) {
        if h.score > all[i].score { all[i] = Hit(entry: all[i].entry, score: h.score, via: h.via) }
      } else if !all.contains(where: { $0.id == h.id }) {
        all.append(h)
      }
    }
    return Array(
      all.enumerated().sorted { ($1.element.score, $0.offset) < ($0.element.score, $1.offset) }
        .map(\.element).prefix(60))
  }
  static func conjugate(_ word: String, _ reading: String, _ kind: String) -> [(String, String)] {
    var base = String(word.dropLast())
    var labels = "ます形 て形 た形 ない形 可能形 受身形 使役形 意向形 命令形 仮定形"
    var suffix: String
    switch kind {
    case "v5":
      guard let end = word.last, let i = Array("うくぐすつぬぶむる").firstIndex(of: end) else { return [] }
      let a = String(Array("わかがさたなばまら")[i])
      let e = String(Array("えけげせてねべめれ")[i])
      let te =
        end == "く"
        ? (reading.hasSuffix("いく") ? "って" : "いて")
        : end == "ぐ" ? "いで" : end == "す" ? "して" : "うつる".contains(end) ? "って" : "んで"
      let ta = te.dropLast() + (te.hasSuffix("で") ? "だ" : "た")
      suffix =
        "\(Array("いきぎしちにびみり")[i])ます \(te) \(ta) \(a)ない \(e)る \(a)れる \(a)せる \(Array("おこごそとのぼもろ")[i])う \(e) \(e)ば"
    case "v1": suffix = "ます て た ない られる られる させる よう ろ れば"
    case "vs":
      base = word.hasSuffix("する") ? String(word.dropLast(2)) : word
      suffix = "します して した しない できる される させる しよう しろ すれば"
    case "vk":
      base = ""
      suffix =
        word.hasPrefix("来")
        ? "来[き]ます 来[き]て 来[き]た 来[こ]ない 来[こ]られる 来[こ]られる 来[こ]させる 来[こ]よう 来[こ]い 来[く]れば"
        : "きます きて きた こない こられる こられる こさせる こよう こい くれば"
    case "adj-i":
      if reading == "いい" { base = "よ" }
      labels = "否定 过去 过去否定 て形 副词形 仮定形 名词化"
      suffix = "くない かった くなかった くて く ければ さ"
    case "adj-na":
      base = word
      labels = "断定 否定 过去 过去否定 て形 修饰名词 副词形"
      suffix = "だ ではない だった ではなかった で な に"
    default: return []
    }
    let parts = zip(labels.components(separatedBy: " "), suffix.components(separatedBy: " "))
    return parts.map { key, value in (key, reading == "ある" && key == "ない形" ? "ない" : base + value) }
  }
}

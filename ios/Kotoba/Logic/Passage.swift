import Foundation

/// A text with its readings taken apart: what is on the page, and which kana belongs to which kanji.
/// Positions are UTF-16 offsets into `plain`, the same as in the text view.
struct Passage: Sendable {
  struct Note: Sendable {
    let range: NSRange
    let kana: String
  }
  let plain: String
  let notes: [Note]
  private var body: NSString { plain as NSString }
  init(_ source: String) {
    let raw = source as NSString
    let out = NSMutableString()
    var found = [Note]()
    var start = 0
    let ruby = try! NSRegularExpression(pattern: String.rubyPattern)
    for m in ruby.matches(in: source, range: NSRange(location: 0, length: raw.length)) {
      out.append(raw.substring(with: NSRange(location: start, length: m.range.location - start)))
      let kanji = raw.substring(with: m.range(at: 1))
      found.append(
        Note(
          range: NSRange(location: out.length, length: (kanji as NSString).length),
          kana: raw.substring(with: m.range(at: 2))))
      out.append(kanji)
      start = NSMaxRange(m.range)
    }
    out.append(raw.substring(from: start))
    plain = out as String
    notes = found
  }
  func text(_ range: NSRange) -> String { body.substring(with: range) }
  private func notes(in range: NSRange) -> ArraySlice<Note> {
    // The notes are in order, and a book has thousands: go straight to the first that matters.
    var low = 0, high = notes.count
    while low < high {
      let mid = (low + high) / 2
      if NSMaxRange(notes[mid].range) <= range.location { low = mid + 1 } else { high = mid }
    }
    return notes[low...].prefix { $0.range.location < NSMaxRange(range) }
  }
  /// How this part is read, or nil when some of its kanji have no reading or a note is cut in two.
  func reading(_ range: NSRange) -> String? {
    var out = "", at = range.location
    for note in notes(in: range) {
      guard note.range.location >= at, NSMaxRange(note.range) <= NSMaxRange(range) else { return nil }
      // 一度[ど]: only the counter has its reading.
      if note.range.length > 1, note.kana.count <= 2,
        "一二三四五六七八九十百千何".contains(text(note.range).first!)
      { return nil }
      out += text(NSRange(location: at, length: note.range.location - at)) + note.kana
      at = NSMaxRange(note.range)
    }
    out += text(NSRange(location: at, length: NSMaxRange(range) - at))
    return out.contains(/[一-鿿々]/) ? nil : out
  }
  /// The first place inside this part where one reading ends or another begins.
  func seam(in range: NSRange) -> Int? {
    notes(in: range).lazy.flatMap { [$0.range.location, NSMaxRange($0.range)] }
      .first { $0 > range.location && $0 < NSMaxRange(range) }
  }
  /// The part with its readings written back in, for a card.
  func annotated(_ range: NSRange) -> String {
    var out = "", at = range.location
    for note in notes(in: range)
    where note.range.location >= at && NSMaxRange(note.range) <= NSMaxRange(range) {
      out += text(NSRange(location: at, length: NSMaxRange(note.range) - at)) + "[\(note.kana)]"
      at = NSMaxRange(note.range)
    }
    return out + text(NSRange(location: at, length: NSMaxRange(range) - at))
  }
  private func around(_ index: Int, _ stops: String) -> NSRange {
    let set = CharacterSet(charactersIn: stops)
    let left = body.rangeOfCharacter(
      from: set, options: .backwards, range: NSRange(location: 0, length: index))
    let start = left.location == NSNotFound ? 0 : NSMaxRange(left)
    let right = body.rangeOfCharacter(
      from: set, range: NSRange(location: index, length: body.length - index))
    let end = right.location == NSNotFound ? body.length : right.location
    return NSRange(location: start, length: max(0, end - start))
  }
  /// The stretch without punctuation that words are looked for in.
  func clause(_ index: Int) -> NSRange {
    around(index, "\n　 、。，．,.！？!?「」『』（）()［］[]〈〉《》【】“”\"…―—－・：；:;〜~＊*｜|")
  }
  /// The sentence, with its full stop.
  func sentence(_ index: Int) -> NSRange {
    var range = around(index, "\n。！？!?「」『』")
    while NSMaxRange(range) < body.length, "。！？!?".contains(text(NSRange(location: NSMaxRange(range), length: 1))) {
      range.length += 1
    }
    while range.length > 0, "　 ".contains(text(NSRange(location: range.location, length: 1))) {
      range.location += 1
      range.length -= 1
    }
    return range
  }
}

/// What a touch on the page found: the stretch of text, and the dictionary's words for it, best first.
struct Found: Sendable {
  let range: NSRange
  let surface: String
  let reading: String?
  var hits: [Hit]
}

extension Lexicon {
  /// Endings met in running text but not worth typing into a search.
  private static let spoken: [Rule] =
    [
      ("たら", "た", "たら"), ("だら", "だ", "たら"), ("たり", "た", "たり"), ("だり", "だ", "たり"),
      ("ても", "て", "ても"), ("でも", "で", "ても"), ("ては", "て", "ては"), ("では", "で", "ては"),
      ("ぬ", "ない", "否定"), ("なさい", "ます", "なさい"), ("そうな", "ます", "そうな"), ("そうに", "ます", "そうに"),
      ("せられる", "せる", "使役受身"), ("でした", "です", "过去"), ("ございます", "ござる", "ます形"),
      ("ございました", "ござる", "ます形过去"), ("来ます", "来る", "ます形"), ("来ました", "来る", "ます形过去"),
      ("来ません", "来る", "ます形否定"), ("来た", "来る", "た形"), ("来て", "来る", "て形"),
      ("来ない", "来る", "ない形"), ("来なかった", "来る", "ない形过去"), ("来よう", "来る", "意向形"),
      ("来れば", "来る", "仮定形"), ("来られる", "来る", "可能形／受身形"),
    ].map { Rule(from: $0.0, to: $0.1, label: $0.2) }
    + zip("いきぎしちにびみり", "うくぐすつぬぶむる").map { Rule(from: String($0), to: String($1), label: "连用形") }
    + zip("えけげせてねべめれ", "うくぐすつぬぶむる").map { Rule(from: String($0), to: String($1), label: "命令形") }
  /// By the last character, so a word is only tried against endings it could have.
  private static let endings = Dictionary(
    grouping: (rules + spoken).filter { !$0.to.isEmpty }, by: { $0.from.last! })

  struct Origin: Sendable {
    let form, via: String
    /// The kinds of word that really inflect this way; した is する, not 知る.
    let kinds: Set<String>
  }
  private static func kinds(_ rule: Rule) -> Set<String> {
    switch rule.to {
    case "する": return ["vs"]
    case "くる", "来る": return ["vk"]
    case "です": return [""]
    case "ござる": return ["", "v5"]
    case "い", "いい": return ["adj-i"]
    case "る":
      if ["られる", "れば"].contains(rule.from) { return ["v1", "v5"] }
      if rule.from == "ろ" { return ["v1"] }
      return "らりるれろっ".contains(rule.from.first!) ? ["v5"] : ["v1"]
    case let to where "うくぐすつぬぶむ".contains(to.last!): return ["v5"]
    default: return []
    }
  }
  /// The dictionary forms this may be an inflection of.
  static func origins(_ word: String) -> [Origin] {
    var out = [Origin]()
    var seen: Set<String> = [word]
    var frontier = [(word, "")]
    for step in 0..<4 {
      var next = [(String, String)]()
      for (form, label) in frontier {
        guard let last = form.last else { continue }
        for rule in endings[last] ?? [] where form.hasSuffix(rule.from) {
          // Only the whole of a verb like する or くる may be an ending by itself.
          guard form.count > rule.from.count || rule.to.count > 1 else { continue }
          let origin = String(form.dropLast(rule.from.count)) + rule.to
          let kinds = kinds(rule)
          let via = rule.label + (label.isEmpty ? "" : "・" + label)
          if !kinds.isEmpty { out.append(Origin(form: origin, via: via, kinds: kinds)) }
          if step < 3 && seen.insert(origin).inserted { next.append((origin, via)) }
        }
      }
      frontier = next
    }
    // 食べ、 — the bare stem of a one-row verb ends in any い or え sound.
    if let last = word.last, word.count > 1 || !Kana.hira(word).contains(last),
      "いきぎしじちにひびみりえけげせぜてでねへべめれ".contains(last) || !("ぁ"..."ん").contains(last)
    {
      out.append(Origin(form: word + "る", via: "连用形", kinds: ["v1"]))
    }
    return out
  }
}

extension PocketDict {
  /// The words for exactly this stretch of text, best first.
  private func words(_ surface: String, _ reading: String?) -> [Hit] {
    let typed = Lexicon.clean(surface)
    guard !typed.isEmpty else { return [] }
    let kana = !typed.contains(/[一-鿿々〆ヶ]/)
    let read = reading.map(Lexicon.clean)
    var best: [String: (hit: Hit, score: Double)] = [:]
    func consider(_ form: String, _ via: String?, _ kinds: Set<String>?) {
      let ids = spelt(form)
      guard !ids.isEmpty else { return }
      // The reading goes through the same change as the spelling: 諦[あきら]めた → あきらめる.
      var sound = read
      if let r = read, form != typed {
        let same = zip(typed, form).prefix { $0 == $1 }.count
        let tail = String(typed.dropFirst(same))
        sound = r.hasSuffix(tail) ? String(r.dropLast(tail.count)) + form.dropFirst(same) : nil
      }
      for id in ids {
        guard let (entry, rank) = word(id) else { continue }
        if let kinds, !kinds.contains(entry.conjugation ?? "") { continue }
        let readings = ([entry.reading ?? ""] + (entry.spellings ?? [])).map(Lexicon.clean)
        // 来た and the like change sound in the middle; there the reading cannot be checked.
        if !kana, let sound, entry.conjugation != "vk", !readings.contains(sound) { continue }
        let stem = via?.hasPrefix("连用形") == true || via?.hasPrefix("命令形") == true
        let same = Lexicon.clean(entry.title) == form
        // にこにこ may be found as ニコニコ, but で is not the word デ.
        let script = same && kana && via == nil && entry.title != surface
        let own = same && !stem && !script
        let score =
          Double(3 - rank) + Double(entry.level ?? 0) * 0.25 + (via == nil ? 1.5 : 0)
          + (own ? (kana ? 4 : 2) : 0) + (typed.count == 1 && entry.pos?.contains("助词") == true ? 4 : 0)
          + (entry.senses?.isEmpty == false ? 0.5 : 0)
          - (stem ? 2 : 0) - (script ? 2 : 0)
          + (["vs", "vk"].contains(entry.conjugation) && via != nil ? 1 : 0)
          // 入れて is 入れる before it is "could enter" and then "and".
          - Double(via?.count { $0 == "・" } ?? 0) * 1.5
        if score > best[entry.id]?.score ?? -1 {
          best[entry.id] = (Hit(entry: entry, score: Int(score * 10), via: via), score)
        }
      }
    }
    consider(typed, nil, nil)
    for origin in Lexicon.origins(typed) { consider(origin.form, origin.via, origin.kinds) }
    return best.values.sorted { ($1.score, $0.hit.id) < ($0.score, $1.hit.id) }.map(\.hit)
  }

  /// Splits a clause into words, taking the longest the dictionary knows each time.
  func split(_ passage: Passage, _ clause: NSRange, until index: Int? = nil) -> [Found] {
    let text = passage.text(clause) as NSString
    var cuts: Set<Int> = [0, text.length]
    let tokens = CFStringTokenizerCreate(
      nil, text, CFRange(location: 0, length: text.length), kCFStringTokenizerUnitWord,
      Locale(identifier: "ja") as CFLocale)
    while !CFStringTokenizerAdvanceToNextToken(tokens).isEmpty {
      let r = CFStringTokenizerGetCurrentTokenRange(tokens)
      cuts.formUnion([r.location, r.location + r.length])
    }
    var bounds = cuts.sorted()
    var out = [Found]()
    var i = 0
    while i < bounds.count - 1 {
      func part(_ j: Int) -> (NSRange, String, String?) {
        let r = NSRange(location: clause.location + bounds[i], length: bounds[j] - bounds[i])
        return (r, passage.text(r), passage.reading(r))
      }
      var found: Found?
      for j in stride(from: bounds.count - 1, to: i, by: -1) where bounds[j] - bounds[i] <= 14 {
        let (range, surface, reading) = part(j)
        // 今日は is 今日 and は here, not a greeting; the same for any word with a particle after it.
        if j > i + 1, bounds[j] - bounds[j - 1] == 1, "はがをもへのとや".contains(surface.last!),
          surface.first.map({ !("ぁ"..."ー").contains($0) }) == true
        { continue }
        // 同じ + よう, not a form of the rare verb 同じる.
        if j > i + 1, surface.hasPrefix("同じよ") { continue }
        var hits = words(surface, reading)
        // が + い is not ガイ: short kana across two words must be a word written just so.
        if j > i + 1, surface.count <= 3, !surface.contains(/[一-鿿々]/) {
          hits.removeAll { $0.via == nil && $0.entry.title != surface }
        }
        if !hits.isEmpty {
          found = Found(range: range, surface: surface, reading: reading, hits: hits)
          i = j
          break
        }
      }
      if found == nil {
        let (range, surface, reading) = part(i + 1)
        // A reading the dictionary does not list is still that word.
        found = Found(range: range, surface: surface, reading: reading, hits: words(surface, nil))
        // 子狐 is not in the dictionary, but 子 and 狐 are, and the readings show where they meet.
        if found!.hits.isEmpty, let cut = passage.seam(in: range) {
          bounds.insert(cut - clause.location, at: i + 1)
          continue
        }
        i += 1
      }
      out.append(found!)
      if let index, NSLocationInRange(index, found!.range) { break }
    }
    return out
  }
  /// The word under a touch, or nil on punctuation and blank paper.
  func word(at index: Int, in passage: Passage) -> Found? {
    let clause = passage.clause(index)
    guard NSLocationInRange(index, clause) else { return nil }
    guard var found = split(passage, clause, until: index).last, NSLocationInRange(index, found.range)
    else { return nil }
    found.hits = Array(found.hits.prefix(4))
    return found
  }
}

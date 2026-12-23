import Foundation
import SQLite3

/// The dictionary inside the app: about 60,000 words that have a Chinese meaning, are common, or are on
/// a JLPT list. `Dict/build.py` makes it from the site's own import. The search is the server's
/// (`DictService`), score for score, so a word stands in the same place with or without a network.
actor PocketDict {
  static let shared = PocketDict()
  private enum Way { case form, meaning, prefix }
  private struct Match {
    var score: Int
    var via: String?
    var way: Way
    /// Which sense the meaning was found in; the first counts most.
    var sense = 9
  }
  private struct Row {
    var entry: Entry
    var rank: Int
  }
  private var db: OpaquePointer?
  private var ready: [String: OpaquePointer] = [:]
  var count: Int {
    ids("select count(*) from word", []).first ?? 0
  }

  init() {
    guard let url = Bundle.main.url(forResource: "dict", withExtension: "sqlite") else {
      assertionFailure("dict.sqlite")
      return
    }
    // Read only and never changed, so SQLite needs no lock or journal beside it.
    sqlite3_open_v2(
      url.absoluteString + "?immutable=1", &db, SQLITE_OPEN_READONLY | SQLITE_OPEN_URI, nil)
  }

  private func rows<T>(_ sql: String, _ values: [Any], _ read: (OpaquePointer) -> T) -> [T] {
    if ready[sql] == nil {
      var made: OpaquePointer?
      guard sqlite3_prepare_v2(db, sql, -1, &made, nil) == SQLITE_OK else {
        assertionFailure(db.map { String(cString: sqlite3_errmsg($0)) } ?? sql)
        return []
      }
      ready[sql] = made
    }
    guard let statement = ready[sql] else { return [] }
    defer { sqlite3_reset(statement) }
    for (i, value) in values.enumerated() {
      if let n = value as? Int {
        sqlite3_bind_int64(statement, Int32(i + 1), Int64(n))
      } else if let s = value as? String {
        // -1 as the destructor: SQLite keeps its own copy.
        sqlite3_bind_text(
          statement, Int32(i + 1), s, -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self))
      }
    }
    var found = [T]()
    while sqlite3_step(statement) == SQLITE_ROW { found.append(read(statement)) }
    return found
  }
  private func ids(_ sql: String, _ values: [Any]) -> [Int] {
    rows(sql, values) { Int(sqlite3_column_int64($0, 0)) }
  }
  /// The words written or read exactly so.
  func spelt(_ form: String) -> [Int] { ids("select id from form where key = ?", [form]) }
  func word(_ id: Int) -> (entry: Entry, rank: Int)? { load(id).map { ($0.entry, $0.rank) } }
  /// The commonest words whose key begins with this one.
  private func starting(_ table: String, _ column: String, _ key: String) -> [Int] {
    ids(
      """
      select t.id from \(table) t join word w on w.id = t.id where t.\(column) > ? and t.\(column) < ?
      order by w.rank, length(t.\(column)), w.id limit 40
      """, [key, key + "\u{10FFFF}"])
  }
  private static func text(_ s: OpaquePointer, _ i: Int32) -> String? {
    sqlite3_column_text(s, i).map { String(cString: $0) }
  }
  private func load(_ id: Int) -> Row? {
    rows(
      """
      select headword, reading, spellings, pos, conjugation, transitivity, level, rank, senses, english,
        examples from word where id = ?
      """, [id]
    ) { s in
      func lines(_ i: Int32) -> [String] {
        Self.text(s, i)?.components(separatedBy: "\n") ?? []
      }
      let level = Int(sqlite3_column_int64(s, 6))
      return Row(
        entry: Entry(
          id: "j\(id)", kind: "word", headword: Self.text(s, 0), reading: Self.text(s, 1),
          pos: Self.text(s, 3), conjugation: Self.text(s, 4), transitivity: Self.text(s, 5),
          level: level == 0 ? nil : level, senses: lines(8), english: lines(9), spellings: lines(2),
          examples: lines(10).compactMap {
            let half = $0.components(separatedBy: "\t")
            return half.count == 2 ? Entry.Example(ja: half[0], zh: half[1]) : nil
          }),
        rank: Int(sqlite3_column_int64(s, 7)))
    }.first
  }

  /// `forms` is what `Lexicon.query` gives: the word as typed (no label), then the dictionary forms it
  /// may be an inflection of, each with the name of the inflection.
  func search(_ raw: String, _ forms: [(String, String)]) -> [Hit] {
    let direct = forms.filter { $0.1.isEmpty && !$0.0.isEmpty }.map(\.0)
    guard !direct.isEmpty else { return [] }
    var matches: [Int: [Match]] = [:]
    /// A word met twice the same way keeps the better one.
    func add(_ ids: [Int], _ match: Match) {
      for id in ids {
        if let i = matches[id]?.firstIndex(where: { $0.way == match.way }) {
          if match.score > matches[id]![i].score || match.sense < matches[id]![i].sense {
            matches[id]![i] = match
          }
        } else {
          matches[id, default: []].append(match)
        }
      }
    }

    for (form, via) in forms where !form.isEmpty {
      add(
        spelt(form),
        Match(score: via.isEmpty ? 100 : 92, via: via.isEmpty ? nil : via, way: .form))
    }
    for key in direct { add(starting("form", "key", key), Match(score: 72, way: .form)) }

    let gloss = raw.precomposedStringWithCompatibilityMapping.lowercased()
      .split(whereSeparator: \.isWhitespace).joined(separator: " ")
    let chinese = gloss.contains(/[一-鿿]/)
    // Nothing but kanji: most likely Chinese.
    let hanzi = Lexicon.chinese(raw)
    if hanzi {
      for key in direct {
        add(
          ids("select id from hanzi where key = ?", [key]),
          Match(score: 96, via: "中文简体写法", way: .form))
        add(starting("hanzi", "key", key), Match(score: 72, way: .form))
      }
    }
    if chinese || gloss.wholeMatch(of: /[a-z][a-z '\-]*/) != nil {
      var terms = [gloss]
      if chinese {
        // Meanings are often written 可爱的; 可爱 should meet them, and 可爱的 should meet 可爱.
        let bare = gloss.replacing(/(的话|的|地|得|了|吗|呢)$/, with: "")
        for term in [bare, bare + "的"] where !bare.isEmpty && !terms.contains(term) { terms.append(term) }
      }
      for term in terms {
        for (id, sense) in rows(
          "select id, sense from gloss where term = ?", [term],
          { (Int(sqlite3_column_int64($0, 0)), Int(sqlite3_column_int64($0, 1))) })
        { add([id], Match(score: chinese ? 62 : 48, way: .meaning, sense: sense)) }
        if chinese { add(starting("gloss", "term", term), Match(score: 50, way: .prefix)) }
      }
    }

    var hits = [(hit: Hit, rank: Int, id: Int)]()
    for (id, ways) in matches {
      guard let row = load(id) else { continue }
      let level = row.entry.level ?? 0
      let plain = max(0, level - 1) + (row.rank < 2 ? 2 : 0)
      var best: (score: Int, via: String?)?
      for m in ways {
        let total =
          switch m.way {
          case .form where hanzi:
            // 吃 is spelt like a mahjong term, but 食べる is what is wanted.
            (m.score == 72 ? 60 : m.score) - (row.rank == 3 ? 42 : 0)
          case .form: m.score
          case .meaning: m.score + plain + max(0, 3 - m.sense)
          case .prefix: m.score + plain
          }
        if total > best?.score ?? .min { best = (total, m.via) }
      }
      if let best {
        hits.append((Hit(entry: row.entry, score: best.score, via: best.via), row.rank, id))
      }
    }
    hits.sort {
      ($1.hit.score, $0.rank, -($0.hit.entry.level ?? 0), $0.hit.entry.title.count, $0.id)
        < ($0.hit.score, $1.rank, -($1.hit.entry.level ?? 0), $1.hit.entry.title.count, $1.id)
    }
    // Two entries that read, look and mean the same are one to the reader.
    var seen = Set<String>()
    return Array(
      hits.map(\.hit).filter {
        seen.insert(
          $0.entry.title + "|" + ($0.entry.reading ?? "") + "|"
            + $0.entry.definitions.joined(separator: "；")
        ).inserted
      }.prefix(30))
  }
}

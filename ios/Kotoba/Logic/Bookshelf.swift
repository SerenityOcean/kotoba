import Foundation

/// 多読 books that come with the app: N5 to N3, readable without an account or a network.
/// Texts live in ios/Shelf/texts and are packed by ios/Shelf/build.py. The harder ones (N2, N1)
/// stay on the server; when it has a book we also carry, the server's copy is shown, so its
/// 読了 and 稍后读 marks are the ones that follow the account.
struct ShelfBook: Decodable, Sendable {
  var slug, title, kind: String
  var level, length: Int
  var author, source, excerpt: String
  var sourceUrl: String?
  /// Below zero, so it never meets a server id, and the same in every version of the app.
  var id: Int { Self.id(slug) }
  static func id(_ slug: String) -> Int {
    -Int(slug.utf8.reduce(UInt32(2_166_136_261)) { ($0 ^ UInt32($1)) &* 16_777_619 } & 0x7fff_ffff) - 1
  }
}

enum Bookshelf {
  static let books: [ShelfBook] = resource("shelf")
  static func book(_ id: Int) -> ShelfBook? { books.first { $0.id == id } }
  static func text(_ slug: String) -> String? {
    Bundle.main.url(forResource: slug, withExtension: "txt").flatMap { try? String(contentsOf: $0, encoding: .utf8) }
  }

  /// Marks for these books stay on the phone, one set per account.
  enum Mark: String {
    case read, saved
  }
  static func marks(_ mark: Mark, _ scope: String) -> Set<String> {
    Set(UserDefaults.standard.stringArray(forKey: scope + "shelf." + mark.rawValue) ?? [])
  }
  static func set(_ mark: Mark, _ on: Bool, _ id: Int, _ scope: String) {
    guard let slug = book(id)?.slug else { return }
    var all = marks(mark, scope)
    if on { all.insert(slug) } else { all.remove(slug) }
    UserDefaults.standard.set(all.sorted(), forKey: scope + "shelf." + mark.rawValue)
  }

  static func cards(_ scope: String) -> [TadokuCard] {
    let read = marks(.read, scope)
    let saved = marks(.saved, scope)
    return books.map { b in
      TadokuCard(
        id: b.id, title: b.title, kind: b.kind, level: b.level, excerpt: b.excerpt, length: b.length,
        author: b.author, source: b.source, style: "plain", tint: nil, glyph: nil,
        read: read.contains(b.slug), saved: saved.contains(b.slug), publishedAt: "")
    }
  }
  /// One shelf from easy to hard, shorter first within a level. A book in both places appears once.
  static func merge(_ server: [TadokuCard], _ own: [TadokuCard]) -> [TadokuCard] {
    let there = Set(server.map { $0.title.plain })
    return (own.filter { !there.contains($0.title.plain) } + server).sorted {
      ($1.level, $0.length, $0.title) < ($0.level, $1.length, $1.title)
    }
  }
}

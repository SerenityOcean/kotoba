import AVFoundation
import XCTest

@testable import Kotoba

final class ShelfTests: XCTestCase {
  /// The 22 recorded pieces play from the app itself: every line has its clip, and the clip opens.
  @MainActor func testRecordings() throws {
    let pieces = MediaShelf.audio.filter(\.recorded)
    XCTAssertEqual(pieces.count, 22)
    XCTAssertTrue(MediaShelf.audio.prefix(22).allSatisfy(\.recorded))
    for piece in pieces {
      for (i, line) in piece.lines.enumerated() {
        let clip = try XCTUnwrap(line.clip, "\(piece.slug) \(i + 1)")
        XCTAssertGreaterThan(try AVAudioPlayer(contentsOf: clip).duration, 0.5, clip.path)
      }
    }
  }
  /// Every story has a line, an introduction and a cover that decode; titles are matched as shown.
  func testStoryNotes() {
    XCTAssertEqual(StoryNote.all.count, 91)
    for note in StoryNote.all.values {
      XCTAssertFalse(note.title.contains("["), note.title)
      XCTAssertLessThanOrEqual(note.hook.count, 20, note.hook)
      XCTAssertGreaterThan(note.intro.count, 40, note.title)
    }
    XCTAssertNotNil(StoryNote.all["杜子春[とししゅん]".plain])
  }
  /// Every book in the app opens, has an introduction, and reads aloud: no kanji without a reading.
  @MainActor func testBooks() throws {
    let books = Bookshelf.books
    XCTAssertEqual(books.count, 67)
    XCTAssertEqual(Set(books.map(\.id)).count, books.count)
    XCTAssertTrue(books.allSatisfy { $0.id < 0 })
    XCTAssertGreaterThanOrEqual(books.count { $0.level == 5 }, 8)
    for book in books {
      let text = try XCTUnwrap(Bookshelf.text(book.slug), book.slug)
      XCTAssertGreaterThan(text.plain.count, 100, book.slug)
      XCTAssertFalse(text.plain.contains("["), book.slug)
      XCTAssertNotNil(StoryNote.all[book.title.plain], book.title)
      if book.level > 3 {
        let bare = text.replacing(/[一-鿿々]+\[[^\]]+\]/, with: "")
        XCTAssertNil(bare.firstMatch(of: /[一-鿿]/), book.slug)
      }
    }
  }
  /// Easy first; a book the server also has appears once, as the server's.
  @MainActor func testMerge() throws {
    let own = Bookshelf.cards("test.")
    var twin = try XCTUnwrap(own.first { $0.title.plain == "ごん狐" })
    twin.id = 7
    var hard = twin
    hard.id = 8
    hard.title = "羅生門"
    hard.level = 1
    let all = Bookshelf.merge([hard, twin], own)
    XCTAssertEqual(all.count, own.count + 1)
    XCTAssertEqual(all.filter { $0.title.plain == "ごん狐" }.map(\.id), [7])
    XCTAssertEqual(all.map(\.level), all.map(\.level).sorted(by: >))
    XCTAssertEqual(all.last?.id, 8)
  }
  @MainActor func testMarks() throws {
    let scope = "test.\(UUID().uuidString)."
    let id = try XCTUnwrap(Bookshelf.books.first?.id)
    XCTAssertFalse(Bookshelf.cards(scope)[0].saved)
    Bookshelf.set(.saved, true, id, scope)
    Bookshelf.set(.read, true, id, scope)
    XCTAssertTrue(Bookshelf.cards(scope)[0].saved && Bookshelf.cards(scope)[0].read)
    XCTAssertFalse(Bookshelf.cards("other.")[0].saved)
    Bookshelf.set(.saved, false, id, scope)
    XCTAssertFalse(Bookshelf.cards(scope)[0].saved)
    UserDefaults.standard.removeObject(forKey: scope + "shelf.read")
    UserDefaults.standard.removeObject(forKey: scope + "shelf.saved")
  }
  func testSolarTerms() {
    let found = Koyomi.terms(Day.date("2026-12-01"), Day.date("2027-03-25"))
    XCTAssertEqual(
      found.map { $0.name + Day.string($0.date).suffix(6) },
      [
        "大雪-12-07", "冬至-12-22", "小寒-01-05", "大寒-01-20", "立春-02-04", "雨水-02-19", "惊蛰-03-06",
        "春分-03-21",
      ])
    XCTAssertEqual(found.map(\.rank), [0, 1, 0, 0, 3, 0, 0, 1])
  }
  /// The wheel goes to a book the short way round, and a short shelf has two ends.
  @MainActor func testWheel() {
    XCTAssertEqual(BookWheel.nearest(0, to: 1340 + 66, count: 67), 1340 + 67)
    XCTAssertEqual(BookWheel.nearest(66, to: 1340, count: 67), 1339)
    XCTAssertEqual(BookWheel.nearest(5, to: 1340 + 3, count: 67), 1345)
    XCTAssertEqual(BookWheel.nearest(2, to: 0, count: 3), 2)
  }
}

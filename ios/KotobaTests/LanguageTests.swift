import XCTest

@testable import Kotoba

final class LanguageTests: XCTestCase {
  func testInput() {
    XCTAssertEqual(Kana.convert("modosu"), "もどす")
    XCTAssertEqual(Kana.convert("hon", final: false), "ほn")
    XCTAssertTrue(Kana.correct("hon", "ほん"))
    XCTAssertTrue(Kana.correct("suupaa", "スーパー"))
    XCTAssertTrue(Kana.correct("konnichi", "きょう／こんにち"))
    XCTAssertEqual(Kana.mistakes("きゅう", "きょう／こんにち"), [1])
  }
  func testLookup() {
    XCTAssertTrue(Lexicon.query("行きたくなかった").0.contains { $0.0 == "行く" })
    XCTAssertEqual(
      Lexicon.search("akirameta", Lexicon.query("akirameta").0).first?.entry.title, "諦める")
    XCTAssertTrue(Lexicon.chinese("我想看书"))
    XCTAssertFalse(Lexicon.chinese("本を読む"))
  }
  func testConjugation() {
    XCTAssertEqual(Lexicon.conjugate("行く", "いく", "v5")[1].1, "行って")
    XCTAssertEqual(Lexicon.conjugate("借りる", "かりる", "v1")[3].1, "借りない")
  }
}

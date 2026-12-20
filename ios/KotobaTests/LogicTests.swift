import XCTest

@testable import Kotoba

final class LogicTests: XCTestCase {
  func testRuby() {
    XCTAssertEqual("これは諦[あきら]める、東京[とうきょう]。".plain, "これは諦める、東京。")
    XCTAssertTrue("今日".isEasy)
    XCTAssertFalse("諦".isEasy)
  }
  func testDays() { XCTAssertEqual(Day.between(Day.date("2026-12-31"), Day.date("2027-01-01")), 1) }
  func testStream() throws {
    var parser = SSE()
    for line in ["event:delta", "data:\"日\"", "data:\"本\"", "event:done"] {
      _ = try parser.parse(line)
    }
    XCTAssertEqual(parser.text, "日本")
    XCTAssertNotNil(try parser.parse("data:{}"))
    _ = try parser.parse("event:error")
    XCTAssertThrowsError(try parser.parse("data:\"已达上限\""))
  }
  func testMedia() {
    XCTAssertFalse((resource("listening") as [ListenPiece]).isEmpty)
    XCTAssertFalse((resource("realia") as [RealiaItem]).isEmpty)
  }
}

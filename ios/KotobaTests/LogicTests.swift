import XCTest

@testable import Kotoba

final class LogicTests: XCTestCase {
  /// The same words as the site's 「3 周 · 20 天」: the week in progress counts, the days are all of them.
  func testCountdown() {
    XCTAssertEqual(Goal.countdown(20), "3 周 · 20 天")
    XCTAssertEqual(Goal.countdown(21), "3 周 · 21 天")
    XCTAssertEqual(Goal.countdown(22), "4 周 · 22 天")
    XCTAssertEqual(Goal.countdown(1), "1 周 · 1 天")
    XCTAssertEqual(Goal.countdown(0), "就是今天")
  }
  func testHighlights() {
    let offsets = ExamOffsets("私（注1）は【5】📚です")
    XCTAssertEqual(offsets.plain, "私は📚です")
    let span = NSRange(location: 5, length: 6)
    let web = offsets.web(span)
    let old = HighlightRange.painting([], in: offsets.plain, range: web, color: 3)
    XCTAssertEqual(old.first?.text, "は📚")
    XCTAssertEqual(old.first.flatMap { offsets.local($0) }, span)
    let mark = HighlightRange(start: 0, end: 6, text: "私は📚です", color: 1)
    XCTAssertEqual(
      HighlightRange.painting([mark], in: offsets.plain, range: web, color: 0).map(\.text),
      ["私", "です"])
  }
  @MainActor func testRequest() throws {
    let config = URLSessionConfiguration.ephemeral
    let client = API(session: URLSession(configuration: config))
    let jar = try XCTUnwrap(client.session.configuration.httpCookieStorage)
    let cookie = try XCTUnwrap(
      HTTPCookie(properties: [
        .name: "XSRF-TOKEN", .value: "test%2Bvalue", .domain: client.base.host!, .path: "/",
      ]))
    jar.setCookie(cookie)
    XCTAssertEqual(
      try client.request("cards", "POST", ["front": "日"]).value(forHTTPHeaderField: "X-XSRF-TOKEN"),
      "test+value")
    XCTAssertNil(try client.request("cards").value(forHTTPHeaderField: "X-XSRF-TOKEN"))
    var expired = false
    client.expired = { expired = true }
    let response = try XCTUnwrap(
      HTTPURLResponse(url: client.base, statusCode: 401, httpVersion: nil, headerFields: nil))
    XCTAssertThrowsError(try client.check(response, Data()))
    XCTAssertTrue(expired)
  }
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

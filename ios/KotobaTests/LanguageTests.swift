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
  /// The words in the app are found the ways the server finds them, and come in a sensible order.
  func testPocketDict() async throws {
    func look(_ q: String) async -> [Hit] {
      await PocketDict.shared.search(q, Lexicon.query(q).0)
    }
    let count = await PocketDict.shared.count
    XCTAssertGreaterThan(count, 50_000)
    for (typed, first) in [
      ("電車", "電車"), ("でんしゃ", "電車"), ("densha", "電車"), ("电车", "電車"), ("图书馆", "図書館"),
      ("可爱", "かわいい"), ("可爱的", "かわいい"), ("吃", "食べる"), ("cute", "かわいい"),
      ("食べられなかった", "食べる"), ("コーヒー", "コーヒー"),
    ] {
      let hits = await look(typed)
      XCTAssertEqual(hits.first?.entry.title, first, typed)
    }
    let inflected = await look("食べた")
    XCTAssertEqual(inflected.first { $0.entry.title == "食べる" }?.score, 92)
    XCTAssertNotNil(inflected.first { $0.entry.title == "食べる" }?.via)
    // 便宜 is also a Japanese word (べんぎ), so that comes first; 安い is next.
    let cheap = await look("便宜")
    XCTAssertEqual(cheap.prefix(2).map(\.entry.title), ["便宜", "安い"])
    let prefix = await look("あざ")
    XCTAssertTrue(prefix.contains { $0.entry.title == "鮮やか" })
    let strange = await look("' or 1=1 --%_")
    XCTAssertTrue(strange.isEmpty)
    let hit = await look("諦める").first
    let word = try XCTUnwrap(hit?.entry)
    XCTAssertEqual(word.reading, "あきらめる")
    XCTAssertEqual(word.level, 3)
    XCTAssertFalse(word.definitions.isEmpty)
    XCTAssertFalse(word.examples.isEmpty)
    XCTAssertFalse(word.forms.isEmpty)
  }
  /// A touch on the page finds the word it is part of, in its dictionary form and with the right reading.
  func testTouchedWord() async throws {
    let page = Passage(
      "　人魚[にんぎょ]は、北[きた]の海[うみ]に棲[す]んでいました。私[わたし]が小[ちい]さいとき、狐[きつね]がいました。\n"
        + "イタリアから来[き]ました。今日[きょう]は本[ほん]を読[よ]みたくなかった。兵十[ひょうじゅう]は一度[ど]笑[わら]った。時[とき]")
    func touch(_ text: String, _ offset: Int = 0) async -> Found? {
      let at = (page.plain as NSString).range(of: text).location
      return await PocketDict.shared.word(at: at + offset, in: page)
    }
    for (text, offset, surface, title) in [
      ("人魚", 1, "人魚", "人魚"), ("さいとき", 0, "小さい", "小さい"), ("とき", 0, "とき", "とき"),
      ("がいました", 1, "いました", "いる"), ("来ました", 2, "来ました", "来る"), ("今日", 0, "今日", "今日"),
      ("読みたく", 3, "読みたくなかった", "読む"), ("笑った", 2, "笑った", "笑う"),
    ] {
      let found = await touch(text, offset)
      XCTAssertEqual(found?.surface, surface, text)
      XCTAssertEqual(found?.hits.first?.entry.title, title, text)
      XCTAssertEqual(found?.hits.first?.entry.senses?.isEmpty, false, text)
    }
    // A name is found as a stretch of text with nothing to say about it; punctuation is not found at all.
    let name = await touch("兵十")
    XCTAssertEqual(name?.surface, "兵十")
    XCTAssertEqual(name?.reading, "ひょうじゅう")
    XCTAssertEqual(name?.hits.isEmpty, true)
    let stop = await touch("。")
    XCTAssertNil(stop)
    let sentence = page.sentence((page.plain as NSString).range(of: "小さい").location)
    XCTAssertEqual(page.annotated(sentence), "私[わたし]が小[ちい]さいとき、狐[きつね]がいました。")
    // A kana page about ibises must not explain 時.
    let time = await touch("時")
    XCTAssertEqual(time?.hits.first?.entry.senses?.first, "时间")
  }
  /// A curated word is not shown twice, and takes the better place.
  func testMergeWords() async {
    let q = "可爱"
    let (forms, _) = Lexicon.query(q)
    let words = await PocketDict.shared.search(q, forms)
    let merged = Lexicon.merge(Lexicon.search(q, forms), words + words)
    XCTAssertEqual(Set(merged.map(\.id)).count, merged.count)
    XCTAssertEqual(merged.map(\.score), merged.map(\.score).sorted(by: >))
  }
  func testConjugation() {
    XCTAssertEqual(Lexicon.conjugate("行く", "いく", "v5")[1].1, "行って")
    XCTAssertEqual(Lexicon.conjugate("借りる", "かりる", "v1")[3].1, "借りない")
  }
}

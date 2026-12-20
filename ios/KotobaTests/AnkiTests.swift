import XCTest

@testable import Kotoba

final class AnkiTests: XCTestCase {
  func testArchive() throws {
    // Synthetic deflated SQLite collection with one two-field note.
    let data = try XCTUnwrap(
      Data(
        base64Encoded:
          "UEsDBBQAAAAIAOqalF2q7pc1zAAAAAAgAAAQAAAAY29sbGVjdGlvbi5hbmtpMu3XOwrCUBAF0HlRBAvRLqVTWCiIFnYi4od0gvjpxCIhLxIwiZgnuAFLVyC4BVsrF2KvuARL46+xEUvhHu4MzDAbmEGv4yrJTjD3TMUVypAQ1GAmIu1VbyKq+Mf8jUal9TV1P04fKAoAAAAAAAAA/KwhErquC1OZ1lT6gZLho2ntvtEcGjxstjoGP1Z5z7XZ9ZWcyHmRnakdspJLVXj+5keKAgAAAAAAAAB/Jydiye7lsD1v9tmaVb/s1qfVvla26qMwWPh21Sx5s8r4BlBLAQIUAxQAAAAIAOqalF2q7pc1zAAAAAAgAAAQAAAAAAAAAAAAAACkgQAAAABjb2xsZWN0aW9uLmFua2kyUEsFBgAAAAABAAEAPgAAAPoAAAAAAA=="
      ))
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try data.write(to: url)
    defer { try? FileManager.default.removeItem(at: url) }
    let group = try XCTUnwrap(Anki.load(url).first)
    XCTAssertEqual(group.cards(0, 1), [["front": "辞書", "back": "词典"]])
    XCTAssertThrowsError(try Anki.collection(data.dropLast(25)))
    XCTAssertThrowsError(try Anki.collection(Data()))
  }
}

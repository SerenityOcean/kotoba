import Compression
import Foundation
import SQLite3
import zlib

/// Read only the collection. No archive path or media file is written to the filesystem.
enum Anki {
  struct NoteType: Sendable {
    let name: String
    let fields: [String]
    let rows: [[String]]
    func cards(_ front: Int, _ back: Int) -> [[String: String]] {
      rows.compactMap { row in
        guard row.indices.contains(front), row.indices.contains(back) else { return nil }
        let word = Anki.plain(row[front])
        guard !word.isEmpty else { return nil }
        return ["front": word, "back": Anki.plain(row[back])]
      }
    }
  }
  static func plain(_ value: String) -> String {
    value.replacingOccurrences(
      of: #"(?i)<br\s*/?>|</(?:div|p)>"#, with: "\n", options: .regularExpression
    )
    .replacingOccurrences(of: #"<[^>]*>|\[sound:[^\]]*\]"#, with: "", options: .regularExpression)
    .replacingOccurrences(of: "&nbsp;", with: " ").replacingOccurrences(of: "&lt;", with: "<")
    .replacingOccurrences(of: "&gt;", with: ">").replacingOccurrences(of: "&quot;", with: "\"")
    .replacingOccurrences(of: "&amp;", with: "&").trim
  }
  static let invalid = Problem("无法读取牌组，请确认是 Anki 导出的兼容版 .apkg。")
  static func collection(_ bytes: Data) throws -> Data {
    func number(_ offset: Int, _ count: Int = 2) throws -> Int {
      guard offset >= 0, offset + count <= bytes.count else { throw invalid }
      return (0..<count).reduce(0) { $0 | (Int(bytes[offset + $1]) << ($1 * 8)) }
    }
    guard bytes.count >= 22 else { throw invalid }
    var end = bytes.count - 22
    while end >= max(0, bytes.count - 65557) {
      if try number(end, 4) == 0x0605_4b50 && end + 22 + number(end + 20) == bytes.count { break }
      end -= 1
    }
    guard end >= max(0, bytes.count - 65557) else { throw invalid }
    var cursor = try number(end + 16, 4)
    var match: Int?
    for _ in 0..<(try number(end + 10)) {
      guard try number(cursor, 4) == 0x0201_4b50 else { throw invalid }
      let nameStart = cursor + 46
      let nameEnd = try nameStart + number(cursor + 28)
      guard nameEnd <= end else { throw invalid }
      let name = String(decoding: bytes[nameStart..<nameEnd], as: UTF8.self)
      if name == "collection.anki21b" { throw Problem("请在 Anki 导出时勾选「支持旧版 Anki」。") }
      if name == "collection.anki21" || (name == "collection.anki2" && match == nil) {
        match = cursor
      }
      cursor = try nameEnd + number(cursor + 30) + number(cursor + 32)
    }
    guard let entry = match, try number(entry + 8) & 1 == 0 else { throw invalid }
    let offset = try number(entry + 42, 4)
    guard try number(offset, 4) == 0x0403_4b50 else { throw invalid }
    let start = try offset + 30 + number(offset + 26) + number(offset + 28)
    let length = try number(entry + 20, 4)
    let size = try number(entry + 24, 4)
    guard length > 0, start + length <= end, size >= 100, size <= 64 * 1024 * 1024 else {
      throw invalid
    }
    var db: Data
    switch try number(entry + 10) {
    case 0:
      guard length == size else { throw invalid }
      db = bytes.subdata(in: start..<start + length)
    case 8:
      db = Data(count: size + 1)
      let written = db.withUnsafeMutableBytes { (dst: UnsafeMutableRawBufferPointer) in
        bytes.withUnsafeBytes { (src: UnsafeRawBufferPointer) in
          compression_decode_buffer(
            dst.bindMemory(to: UInt8.self).baseAddress!, size + 1,
            src.bindMemory(to: UInt8.self).baseAddress! + start, length, nil, COMPRESSION_ZLIB)
        }
      }
      guard written == size else { throw invalid }
      db.removeLast()
    default: throw invalid
    }
    let checksum = db.withUnsafeBytes {
      crc32(0, $0.bindMemory(to: UInt8.self).baseAddress, uInt(size))
    }
    guard try number(entry + 16, 4) == Int(checksum), db.starts(with: "SQLite format 3\0".utf8)
    else { throw invalid }
    return db
  }
  static func load(_ url: URL) throws -> [NoteType] {
    let granted = url.startAccessingSecurityScopedResource()
    defer { if granted { url.stopAccessingSecurityScopedResource() } }
    guard try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? Int.max <= 512 * 1024 * 1024
    else {
      throw Problem("牌组较大，请去掉媒体后重新导出。")
    }
    let db = try collection(Data(contentsOf: url, options: .mappedIfSafe))
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try db.write(to: file, options: .completeFileProtection)
    defer { try? FileManager.default.removeItem(at: file) }
    var handle: OpaquePointer?
    defer { sqlite3_close(handle) }
    guard sqlite3_open_v2(file.path, &handle, SQLITE_OPEN_READONLY, nil) == SQLITE_OK else {
      throw invalid
    }
    sqlite3_limit(handle, SQLITE_LIMIT_LENGTH, 4 * 1024 * 1024)
    sqlite3_exec(handle, "PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;", nil, nil, nil)
    var stmt: OpaquePointer?
    defer { sqlite3_finalize(stmt) }
    guard
      sqlite3_prepare_v2(handle, "SELECT mid, flds FROM notes LIMIT 5001", -1, &stmt, nil)
        == SQLITE_OK
    else { throw invalid }
    var grouped = [String: [[String]]]()
    var total = 0
    while true {
      let step = sqlite3_step(stmt)
      if step == SQLITE_DONE { break }
      guard step == SQLITE_ROW, let raw = sqlite3_column_text(stmt, 1) else { throw invalid }
      total += 1
      guard total <= 5000 else { throw Problem("请将牌组分批，每次最多 5000 条。") }
      let fields = String(cString: raw).components(separatedBy: "\u{1f}")
      guard fields.count <= 128 else { throw invalid }
      if fields.count >= 2 {
        grouped[String(sqlite3_column_int64(stmt, 0)), default: []].append(fields)
      }
    }
    guard !grouped.isEmpty else { throw Problem("没有可导入的双面笔记。") }
    return grouped.map { id, rows in
      NoteType(name: "笔记类型 " + id, fields: rows[0].indices.map { "字段 \($0+1)" }, rows: rows)
    }.sorted { $0.rows.count > $1.rows.count }
  }
}

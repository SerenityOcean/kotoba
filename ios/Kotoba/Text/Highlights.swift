import Foundation

extension HighlightRange {
  static func painting(_ old: [Self], in text: NSString, range: NSRange, color: Int) -> [Self] {
    let lower = range.location
    let upper = NSMaxRange(range)
    guard lower >= 0, lower < upper, upper <= text.length else { return old }
    var result = [Self]()
    func add(_ from: Int, _ to: Int, _ ink: Int) {
      guard from < to, ink > 0 else { return }
      result.append(
        Self(
          start: from, end: to,
          text: text.substring(with: NSRange(location: from, length: to - from)), color: ink))
    }
    for item in old where item.start >= 0 && item.end <= text.length && item.start < item.end {
      if item.end <= lower || item.start >= upper {
        result.append(item)
        continue
      }
      add(item.start, lower, item.color)
      add(upper, item.end, item.color)
    }
    add(lower, upper, color)
    return result.sorted { $0.start < $1.start }
  }
}

// Web selections count UTF-16 code units, excluding non-content exam markers.
struct ExamOffsets {
  let plain: NSString
  private let positions: [Int]
  init(_ displayed: NSString) {
    let pattern = #"[（(]注\d*[）)]|【\d+】|_{2,}|＿+"#
    let blanks = displayed.range(of: "_{2,}|＿", options: .regularExpression).location != NSNotFound
    let regex = try! NSRegularExpression(pattern: pattern + (blanks ? "|★" : ""))
    let full = NSRange(location: 0, length: displayed.length)
    var skipped = IndexSet()
    for match in regex.matches(in: displayed as String, range: full) {
      skipped.insert(integersIn: match.range.location..<NSMaxRange(match.range))
    }
    positions = (0..<displayed.length).filter { !skipped.contains($0) }
    plain =
      regex.stringByReplacingMatches(in: displayed as String, range: full, withTemplate: "")
      as NSString
  }
  func web(_ range: NSRange) -> NSRange {
    let lower = positions.firstIndex { $0 >= range.location } ?? positions.count
    let upper = positions.firstIndex { $0 >= NSMaxRange(range) } ?? positions.count
    return NSRange(location: lower, length: upper - lower)
  }
  func local(_ mark: HighlightRange) -> NSRange? {
    guard mark.start >= 0, mark.end > mark.start, mark.end <= positions.count else { return nil }
    return NSRange(
      location: positions[mark.start], length: positions[mark.end - 1] + 1 - positions[mark.start])
  }
}

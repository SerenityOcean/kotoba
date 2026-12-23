import Foundation

/// 節気 for the river on 彼岸, computed rather than looked up; the same formulas as the web's
/// koyomi.ts. Good to well under an hour, so a day can only be off when a term falls near midnight.
enum Koyomi {
  struct Term: Equatable {
    var name: String
    var date: Date
    /// 3 = 立春, 2 = the other three 立, 1 = equinoxes and solstices, 0 = the rest.
    var rank: Int
  }
  /// From 春分 (longitude 0), one every 15 degrees.
  static let names = [
    "春分", "清明", "谷雨", "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑", "白露",
    "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至", "小寒", "大寒", "立春", "雨水", "惊蛰",
  ]
  private static let epoch = 2440587.5
  private static func turn(_ d: Double) -> Double {
    let r = d.truncatingRemainder(dividingBy: 360)
    return r < 0 ? r + 360 : r
  }
  private static func sun(_ day: Double) -> Double {
    let n = day - 2_451_545
    let g = (357.528 + 0.9856003 * n) * .pi / 180
    return turn(280.46 + 0.9856474 * n + 1.915 * sin(g) + 0.02 * sin(2 * g))
  }
  private static func when(_ longitude: Double, _ guess: Double) -> Double {
    var day = guess
    for _ in 0..<5 { day += (turn(longitude - sun(day) + 180) - 180) / 0.9856474 }
    return day
  }
  /// The printed calendar's day: terms are dated by Beijing time wherever you are.
  private static func date(_ day: Double) -> Date {
    var beijing = Calendar(identifier: .gregorian)
    beijing.timeZone = TimeZone(secondsFromGMT: 8 * 3600)!
    let parts = beijing.dateComponents(
      [.year, .month, .day], from: Date(timeIntervalSince1970: (day - epoch) * 86400))
    return Calendar.current.date(from: parts) ?? .now
  }
  static func terms(_ from: Date, _ to: Date) -> [Term] {
    let first = Calendar.current.startOfDay(for: from)
    let last = Calendar.current.startOfDay(for: to)
    guard first <= last else { return [] }
    var found = [Term]()
    var day = first.timeIntervalSince1970 / 86400 + epoch - 1
    var i = Int(sun(day) / 15) + 1
    while true {
      let longitude = Double(i % 24) * 15
      day = when(longitude, day + turn(longitude - sun(day)) / 0.9856474)
      let on = date(day)
      if on > last { return found }
      let rank = longitude == 315 ? 3 : i % 6 == 3 ? 2 : i % 6 == 0 ? 1 : 0
      if on >= first { found.append(Term(name: names[i % 24], date: on, rank: rank)) }
      i += 1
    }
  }
}

import Foundation

extension String {
  static let rubyPattern = #"([一-鿿々〆ヶ]+)\[([^\[\]]+)\]"#
  var plain: String {
    replacingOccurrences(of: Self.rubyPattern, with: "$1", options: .regularExpression)
  }
  static let easy = Set(resource("easy") as [String])
  var isEasy: Bool { allSatisfy { Self.easy.contains(String($0)) } }
}

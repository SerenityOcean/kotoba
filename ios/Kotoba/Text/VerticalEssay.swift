import SwiftUI

struct VerticalEssay: View {
  let essay: LibraryEssay
  @ScaledMetric var bodySize: CGFloat = 19
  struct Column {
    let content: String
    let rank: Int
  }
  static let forms: [Character: Character] = [
    "（": "︵", "）": "︶", "「": "﹁", "」": "﹂", "《": "︽", "》": "︾", "：": "︓", "！": "︕", "？": "︖",
    "…": "︙", "—": "｜", "ー": "｜", "“": "﹁", "”": "﹂", "、": "﹅",
  ]
  func columns(_ height: CGFloat) -> [Column] {
    var lines = [Column]()
    for (i, line) in ([essay.title] + essay.body.components(separatedBy: .newlines)).enumerated() {
      var s = line.trim
      if s.isEmpty || s == "---" || s == ":::" { continue }
      let rank = i == 0 ? 2 : (s.hasPrefix("##") || s.hasPrefix(":::") ? 1 : 0)
      if s.hasPrefix("![") { s = String(s.dropFirst(2).prefix(while: { $0 != "]" })) }
      s =
        s.trimmingCharacters(in: CharacterSet(charactersIn: "#>: ")).replacingOccurrences(
          of: "*", with: ""
        ).plain
      let stride = bodySize * (rank == 2 ? 1.56 : rank == 1 ? 1.32 : 1.16)
      let capacity = max(3, Int(height / stride))
      var pending = Substring(s)
      while !pending.isEmpty {
        var cut = pending.index(pending.startIndex, offsetBy: min(capacity, pending.count))
        if cut != pending.endIndex
          && ("。！）、」》？、，”.…".contains(pending[cut])
            || "（「《“".contains(pending[pending.index(before: cut)]))
        {
          cut = pending.index(before: cut)
        }
        lines.append(Column(content: String(pending[..<cut]), rank: rank))
        pending = pending[cut...]
      }
    }
    return lines
  }
  var body: some View {
    GeometryReader { g in
      let all = columns(max(0, g.size.height - 50))
      ScrollView(.horizontal) {
        LazyHStack(alignment: .top, spacing: bodySize * 0.74) {
          ForEach(all.indices.reversed(), id: \.self) { i in
            let c = all[i]
            let size = bodySize * (c.rank == 2 ? 1.38 : c.rank == 1 ? 1.14 : 1)
            let stride = bodySize * (c.rank == 2 ? 1.56 : c.rank == 1 ? 1.32 : 1.16)
            Canvas { ctx, _ in
              for (row, ch) in c.content.enumerated() {
                let punctuation = "。、，".contains(ch)
                let point = CGPoint(
                  x: size * (punctuation ? 0.83 : 0.5),
                  y: (CGFloat(row) + (punctuation ? 0.14 : 0.5)) * stride)
                let glyph = Text(String(Self.forms[ch] ?? ch)).font(
                  .custom("HiraMinProN-W3", fixedSize: size)
                ).foregroundStyle(c.rank == 1 ? Color.shu : Color.ink)
                ctx.draw(glyph, at: point)
              }
            }.frame(width: size, height: CGFloat(c.content.count) * stride)
              .accessibilityLabel(c.content).accessibilitySortPriority(Double(all.count - i))
              .padding(.leading, c.rank == 0 ? 0 : 9)
          }
        }.padding(.horizontal, 24).padding(.vertical, 20)
      }.defaultScrollAnchor(.trailing).scrollIndicators(.hidden)
    }
  }
}

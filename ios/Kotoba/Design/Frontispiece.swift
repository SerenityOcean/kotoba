import SwiftUI

/// Ink landscape on the endpaper. The mark remains the original two-color fox.
struct Frontispiece: View {
  @Environment(\.colorScheme) var scheme
  var body: some View {
    ZStack {
      Canvas { ctx, size in
        let night = scheme == .dark
        let blue = Color.pair(0x34556a, 0x9ab4d2)
        let sun = Color.pair(0xba5035, 0xeee1bc)
        let scale = size.width / 400
        ctx.scaleBy(x: scale, y: scale)
        func dot(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ color: Color) {
          ctx.fill(
            Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)),
            with: .color(color))
        }
        func stroke(_ pts: [CGPoint], _ ink: Color, _ width: CGFloat = 1) {
          var p = Path()
          p.addLines(pts)
          ctx.stroke(
            p, with: .color(ink),
            style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
        }
        dot(286, 74, 32, sun.opacity(night ? 0.95 : 0.86))
        if night { dot(275, 68, 28, Color.paper) }
        for (x, y, w) in [(246, 86, 90), (295, 82, 70), (254, 91, 62), (64, 99, 50)] {
          stroke([CGPoint(x: x, y: y), CGPoint(x: x + w, y: y)], Color.paper.opacity(0.88), 1.6)
        }
        // Layer the ridgelines with a dry brush edge. Distances are in a 400pt viewBox.
        let ridges: [[CGFloat]] = [
          [
            101, 95, 89, 84, 80, 92, 102, 112, 119, 121, 125, 132, 136, 126, 119, 112, 99, 92, 81,
            72, 66, 66, 76, 88, 90, 97,
          ],
          [
            109, 116, 118, 121, 110, 113, 119, 115, 123, 135, 143, 147, 147, 146, 141, 138, 132,
            130, 126, 115, 118, 110, 114, 98, 95, 88,
          ],
          [
            129, 128, 136, 137, 138, 148, 149, 152, 163, 164, 169, 171, 172, 171, 168, 165, 162,
            157, 151, 145, 146, 143, 142, 128, 123, 121,
          ],
        ]
        for (i, ridge) in ridges.enumerated() {
          var p = Path()
          p.move(to: CGPoint(x: 0, y: ridge[0]))
          for x in 1..<400 {
            let a = x / 16
            let f = CGFloat(x % 16) / 16
            let offset = sin(Double(x) * 0.42) * 0.8 + sin(Double(x * 37)) * 0.7
            p.addLine(to: CGPoint(x: CGFloat(x), y: ridge[a] * (1 - f) + ridge[a + 1] * f + offset))
          }
          let bottom = CGFloat(139 + i * 22)
          p.addLine(to: CGPoint(x: 400, y: bottom))
          p.addLine(to: CGPoint(x: 0, y: bottom))
          p.closeSubpath()
          ctx.fill(
            p,
            with: .linearGradient(
              Gradient(colors: [blue.opacity(0.32 + 0.08 * Double(i)), blue.opacity(0.03)]),
              startPoint: CGPoint(x: 0, y: bottom - 48), endPoint: CGPoint(x: 0, y: bottom)))
        }
        for i in 0..<43 {
          let x = CGFloat(i * 71 % 397)
          let y = CGFloat(167 + i * 127 % 39)
          stroke(
            [CGPoint(x: x, y: y), CGPoint(x: x + CGFloat(8 + i % 5 * 8), y: y)], blue.opacity(0.18),
            0.6)
        }
        // Pines on the two shores.
        for i in 0..<40 {
          let x = CGFloat(i < 20 ? i * 5 : 400 - (i - 20) * 5)
          let y = CGFloat(162 + i % 3 * 2)
          let h = (1 - min(x, 400 - x) / 115) * CGFloat(18 + i * 19 % 49)
          var p = Path()
          p.move(to: CGPoint(x: x, y: y - h))
          for sign: CGFloat in [-1, 1] {
            p.move(to: CGPoint(x: x, y: y - h))
            for j in 1...8 {
              let f = CGFloat(j) / 8
              p.addLine(to: CGPoint(x: x + sign * h * f * 0.18, y: y - h + h * f))
              p.addLine(to: CGPoint(x: x + sign * h * f * 0.05, y: y - h + h * f * 0.95))
            }
            p.addLine(to: CGPoint(x: x, y: y))
          }
          ctx.fill(p, with: .color(blue.opacity(0.19 + 0.055 * Double(i % 6))))
        }
        for (x, y, s) in [(88.0, 56.0, 1.0), (111, 46, 0.72), (123, 58, 0.44)] {
          var p = Path()
          p.move(to: CGPoint(x: x - 9 * s, y: y - 3 * s))
          p.addQuadCurve(to: CGPoint(x: x, y: y), control: CGPoint(x: x - 4 * s, y: y - 4 * s))
          p.addQuadCurve(
            to: CGPoint(x: x + 8 * s, y: y - 5 * s), control: CGPoint(x: x + 3 * s, y: y - 5 * s))
          ctx.stroke(p, with: .color(Color.ink.opacity(0.72)), lineWidth: 1.2 * s)
        }
      }
      Fox(size: 106).padding(.top, 46).shadow(color: Color.paper.opacity(0.95), radius: 8)
    }.aspectRatio(400 / 213, contentMode: .fit).accessibilityHidden(true)
  }
}

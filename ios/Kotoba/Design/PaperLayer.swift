import SwiftUI

/// The four patterned papers from the web version (frontend/src/components/PaperLayer.tsx),
/// drawn natively. Positions come from the same seeded random numbers, in percent of the screen,
/// so a page looks the same each time it opens. The middle column, where text runs, stays light.
enum PaperKind: Int {
  case washi, sakura, seigaiha, momiji, yukiyo
}

private struct Seeded {
  var s: Int32
  init(_ seed: Int32) { s = seed }
  mutating func next() -> Double {
    s = s &+ 0x6D2B_79F5
    var t = UInt32(bitPattern: s)
    t = (t ^ (t >> 15)) &* (1 | t)
    t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
    return Double(t ^ (t >> 14)) / 4_294_967_296
  }
}

private func inColumn(_ x: Double) -> Bool { x > 18 && x < 82 }

private func svgPath(_ d: String) -> Path {
  // A tiny SVG path reader for the M, L, C, Z, l, h commands these shapes use.
  var path = Path()
  var numbers = [Double]()
  var command: Character = "M"
  var current = CGPoint.zero
  var start = CGPoint.zero
  func flush() {
    var i = 0
    while i < numbers.count {
      switch command {
      case "M":
        current = CGPoint(x: numbers[i], y: numbers[i + 1])
        start = current
        path.move(to: current)
        command = "L"
        i += 2
      case "L":
        current = CGPoint(x: numbers[i], y: numbers[i + 1])
        path.addLine(to: current)
        i += 2
      case "l":
        current = CGPoint(x: current.x + numbers[i], y: current.y + numbers[i + 1])
        path.addLine(to: current)
        i += 2
      case "h":
        current = CGPoint(x: current.x + numbers[i], y: current.y)
        path.addLine(to: current)
        i += 1
      case "C":
        let p = CGPoint(x: numbers[i + 4], y: numbers[i + 5])
        path.addCurve(
          to: p, control1: CGPoint(x: numbers[i], y: numbers[i + 1]),
          control2: CGPoint(x: numbers[i + 2], y: numbers[i + 3]))
        current = p
        i += 6
      default: i = numbers.count
      }
    }
    numbers = []
  }
  var token = ""
  func push() {
    if let n = Double(token) { numbers.append(n) }
    token = ""
  }
  for ch in d {
    if "MLClhZ".contains(ch) {
      push()
      flush()
      if ch == "Z" {
        path.closeSubpath()
        current = start
      } else {
        command = ch
      }
    } else if ch == " " || ch == "," {
      push()
    } else if ch == "-" {
      push()
      token = "-"
    } else if ch == "." && token.contains(".") {
      push()
      token = "."
    } else {
      token.append(ch)
    }
  }
  push()
  flush()
  return path
}

private let petal = svgPath(
  "M12 22C7 17 4.5 12 5.5 7.5 6.3 4.2 9 3.3 11 4.8L12 6.2 13 4.8C15 3.3 17.7 4.2 18.5 7.5 19.5 12 17 17 12 22Z"
)
private let blossomPetal = svgPath(
  "M12 12C10 10.6 8.9 7.9 9.6 5.5 10.1 3.9 11.2 3.6 11.6 4.7L12 5.6 12.4 4.7C12.8 3.6 13.9 3.9 14.4 5.5 15.1 7.9 14 10.6 12 12Z"
)
private let leaf = svgPath(
  "M12 2.5l1.3 4.1 2.6-1.4-.6 3.7 4.1-1.3-1.8 3.5 3.9 1-3.8 2 1.3 2.5-4.1-.6-1.9 4-.4-3.2-.4 5.2h-.4l-.4-5.2-.4 3.2-1.9-4-4.1.6 1.3-2.5-3.8-2 3.9-1-1.8-3.5 4.1 1.3-.6-3.7 2.6 1.4Z"
)

private struct Motif {
  var x, y, size, angle, opacity: Double
  var tone: Int
}

private let sakuraPetals: [Motif] = {
  var r = Seeded(20_260_406)
  var out = [Motif]()
  while out.count < 70 {
    let x = r.next() * 102 - 1
    let y = r.next() * 102 - 1
    let column = inColumn(x)
    if column && r.next() < 0.55 { continue }
    let s = column ? 8 + r.next() * 7 : 12 + r.next() * 14
    let a = r.next() * 360
    let o = column ? 0.35 + r.next() * 0.2 : 0.6 + r.next() * 0.35
    out.append(Motif(x: x, y: y, size: s, angle: a, opacity: o, tone: Int(r.next() * 4)))
  }
  return out
}()
private let sakuraBlossoms: [Motif] = {
  var r = Seeded(20_260_406)
  // Advance the generator past the petals, as the web version does.
  var n = 0
  while n < 70 {
    let x = r.next() * 102 - 1
    _ = r.next()
    if inColumn(x) && r.next() < 0.55 { continue }
    _ = (r.next(), r.next(), r.next(), r.next())
    n += 1
  }
  let spots: [(Double, Double, Double)] = [
    (2, 3, 40), (9, 1, 28), (88, 2, 46), (94, 14, 30), (1, 38, 28), (95, 55, 34), (3, 88, 38),
    (90, 90, 32),
  ]
  return spots.map { Motif(x: $0.0, y: $0.1, size: $0.2, angle: r.next() * 72, opacity: 0.85, tone: 0) }
}()
private let momijiLeaves: [Motif] = {
  var r = Seeded(1023)
  var out = [Motif]()
  func cluster(_ cx: Double, _ cy: Double, _ radius: Double, _ count: Int, _ lo: Double, _ hi: Double, _ o: Double) {
    for _ in 0..<count {
      let a = r.next() * .pi * 2
      let d = r.next().squareRoot() * radius
      let x = cx + cos(a) * d
      let y = cy + sin(a) * d * 0.55
      let s = lo + r.next() * (hi - lo)
      let angle = r.next() * 360
      let op = o + r.next() * 0.18
      out.append(Motif(x: x, y: y, size: s, angle: angle, opacity: op, tone: Int(r.next() * 5)))
    }
  }
  cluster(-2, -1, 9, 11, 22, 46, 0.62)
  cluster(99, 99, 9, 11, 22, 46, 0.62)
  cluster(99, 18, 3, 3, 14, 22, 0.55)
  cluster(0, 97, 3, 2, 14, 20, 0.5)
  cluster(0, 52, 2, 2, 12, 16, 0.4)
  cluster(99, 64, 2, 2, 12, 16, 0.4)
  return out
}()
private let snow: [Motif] = {
  var r = Seeded(1222)
  var out = [Motif]()
  while out.count < 90 {
    let x = r.next() * 100
    let y = r.next() * 100
    let column = inColumn(x) && y > 12 && y < 85
    if column && r.next() < 0.6 { continue }
    let s = column ? 1.5 + r.next() * 1.5 : 1.8 + r.next() * 2.6
    let o = column ? 0.15 + r.next() * 0.2 : 0.35 + r.next() * 0.5
    out.append(Motif(x: x, y: y, size: s, angle: 0, opacity: o, tone: 0))
  }
  return out
}()

private func hex(_ v: Int) -> Color { Color(uiColor: UIColor(hex: v)) }

struct PaperPattern: View {
  let kind: PaperKind
  @Environment(\.colorScheme) var scheme
  var body: some View {
    let dark = scheme == .dark
    Canvas { ctx, size in
      func place(_ m: Motif, _ shape: Path, _ color: Color, _ opacity: Double) {
        var c = ctx
        c.opacity = opacity
        c.translateBy(x: m.x / 100 * size.width + m.size / 2, y: m.y / 100 * size.height + m.size / 2)
        c.rotate(by: .degrees(m.angle))
        c.scaleBy(x: m.size / 24, y: m.size / 24)
        c.translateBy(x: -12, y: -12)
        c.fill(shape, with: .color(color))
      }
      switch kind {
      case .sakura:
        let pinks = (dark ? [0xc48896, 0xb07483, 0xd6a0ad, 0xa46676] : [0xf6cdd5, 0xf2bcc8, 0xf9dce2, 0xefb0bf]).map(hex)
        let fade = dark ? 0.7 : 1
        for p in sakuraPetals { place(p, petal, pinks[p.tone], p.opacity * fade) }
        for b in sakuraBlossoms {
          for deg in stride(from: 0.0, to: 360, by: 72) {
            var m = b
            m.angle += deg
            place(m, blossomPetal, hex(dark ? 0xcf9caa : 0xf7d2da), 0.85 * fade)
          }
          let center = CGPoint(x: b.x / 100 * size.width + b.size / 2, y: b.y / 100 * size.height + b.size / 2)
          let r = 1.7 * b.size / 24
          ctx.fill(
            Path(ellipseIn: CGRect(x: center.x - r, y: center.y - r, width: r * 2, height: r * 2)),
            with: .color(hex(dark ? 0xa9606f : 0xe3899f).opacity(0.85 * fade)))
        }
      case .momiji:
        let colors = [0xc8553d, 0xb23e35, 0xe2a33b, 0xd9773a, 0xd4a24c].map(hex)
        for l in momijiLeaves { place(l, leaf, colors[l.tone], dark ? l.opacity * 0.72 : l.opacity) }
      case .seigaiha:
        let fill = hex(dark ? 0x1a2130 : 0xe8eef2)
        let stroke = hex(dark ? 0x2d3a4c : 0xbccddb)
        func waves(from top: Double, to bottom: Double, fadeDown: Bool, strength: Double) {
          var y = top - 24
          var row = 0
          while y < bottom + 24 {
            let offset = row % 2 == 0 ? 0.0 : 24
            var x = -48 + offset
            while x < size.width + 48 {
              let t = max(0, min(1, (y - top) / max(1, bottom - top)))
              let alpha = (fadeDown ? (1 - t) : t) * strength
              if alpha > 0.02 {
                for r in [24.0, 19, 14, 9, 4] {
                  let rect = CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)
                  var c = ctx
                  c.opacity = alpha
                  c.fill(Path(ellipseIn: rect), with: .color(fill))
                  c.stroke(Path(ellipseIn: rect), with: .color(stroke), lineWidth: 0.9)
                }
              }
              x += 48
            }
            y += 12
            row += 1
          }
        }
        waves(from: size.height * 0.55, to: size.height, fadeDown: false, strength: 1)
        waves(from: 0, to: size.height * 0.16, fadeDown: true, strength: 0.5)
      case .yukiyo:
        let moon = CGRect(x: size.width * 0.93 - 48, y: max(150, size.height * 0.17), width: 48, height: 48)
        ctx.drawLayer { c in
          c.addFilter(.blur(radius: 18))
          c.fill(Path(ellipseIn: moon.insetBy(dx: -10, dy: -10)), with: .color(hex(0xefe8d8).opacity(0.16)))
        }
        ctx.fill(Path(ellipseIn: moon), with: .color(hex(0xefe8d8)))
        for f in snow {
          ctx.fill(
            Path(ellipseIn: CGRect(x: f.x / 100 * size.width, y: f.y / 100 * size.height, width: f.size, height: f.size)),
            with: .color(.white.opacity(f.opacity)))
        }
        let sx = size.width / 393
        let top = size.height - 150
        func ridge(_ pts: [(Double, Double)], _ color: Int) {
          var p = Path()
          p.move(to: CGPoint(x: pts[0].0 * sx, y: top + pts[0].1))
          for q in pts.dropFirst() { p.addLine(to: CGPoint(x: q.0 * sx, y: top + q.1)) }
          p.addLine(to: CGPoint(x: size.width, y: size.height))
          p.addLine(to: CGPoint(x: 0, y: size.height))
          p.closeSubpath()
          ctx.fill(p, with: .color(hex(color)))
        }
        ridge([(0, 70), (58, 32), (104, 58), (168, 14), (236, 62), (290, 36), (352, 66), (393, 48)], 0x232d40)
        ridge([(0, 104), (70, 76), (142, 98), (214, 70), (300, 100), (393, 82)], 0x283349)
      case .washi:
        break
      }
    }
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}

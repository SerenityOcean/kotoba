import SwiftUI

/// 可特巴 as a drawn mark: one even line, straight runs and true arcs, the box of 可 opened into a
/// circle. It draws itself along the strokes when the page opens. Not a font, only these three.
struct Wordmark: View, Animatable {
  /// How much is drawn, 0...1.
  var written: Double
  nonisolated var animatableData: Double {
    get { written }
    set { written = newValue }
  }
  var weight: CGFloat = 3.4
  var body: some View {
    ZStack {
      ForEach(Self.lines.indices, id: \.self) { i in
        // Characters start one after another; the strokes within one overlap in time.
        Glyphs(line: Self.lines[i].path)
          .trim(from: 0, to: min(1, max(0, (written - Self.lines[i].start) / Self.lines[i].span)))
          .stroke(style: StrokeStyle(lineWidth: weight, lineCap: .round, lineJoin: .round))
      }
    }.aspectRatio(3.56, contentMode: .fit)
      .accessibilityElement().accessibilityLabel("可特巴").accessibilityAddTraits(.isHeader)
  }
  struct Glyphs: Shape {
    let line: Path
    nonisolated func path(in r: CGRect) -> Path {
      line.applying(CGAffineTransform(scaleX: r.height, y: r.height))
    }
  }
  /// Each stroke in units of the character height, with its moment in the drawing.
  static let lines: [(path: Path, start: Double, span: Double)] = {
    func p(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: x, y: y) }
    func run(_ points: CGPoint...) -> Path {
      Path { $0.addLines(points) }
    }
    var out: [(path: Path, start: Double, span: Double)] = []
    func add(_ path: Path, _ dx: Double, _ start: Double, _ span: Double) {
      out.append((path.applying(CGAffineTransform(translationX: dx, y: 0)), start, span))
    }
    // 可
    add(run(p(0.03, 0.12), p(0.97, 0.12)), 0, 0, 0.22)
    add(Path { $0.addArc(center: p(0.33, 0.53), radius: 0.185, startAngle: .degrees(-90), endAngle: .degrees(270), clockwise: false) }, 0, 0.10, 0.28)
    add(Path {
      $0.move(to: p(0.76, 0.12))
      $0.addLine(to: p(0.76, 0.78))
      $0.addArc(center: p(0.58, 0.78), radius: 0.18, startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false)
    }, 0, 0.18, 0.28)
    // 特
    let t = 1.27
    add(run(p(0.13, 0.08), p(0.04, 0.34)), t, 0.28, 0.12)
    add(run(p(0.09, 0.26), p(0.41, 0.26)), t, 0.32, 0.12)
    add(run(p(0.25, 0.04), p(0.25, 0.96)), t, 0.34, 0.22)
    add(run(p(0.02, 0.64), p(0.42, 0.54)), t, 0.42, 0.12)
    add(run(p(0.56, 0.17), p(0.95, 0.17)), t, 0.44, 0.12)
    add(run(p(0.755, 0.04), p(0.755, 0.37)), t, 0.48, 0.12)
    add(run(p(0.50, 0.37), p(1.01, 0.37)), t, 0.50, 0.14)
    add(run(p(0.50, 0.59), p(1.01, 0.59)), t, 0.54, 0.14)
    add(Path {
      $0.move(to: p(0.86, 0.45))
      $0.addLine(to: p(0.86, 0.80))
      $0.addArc(center: p(0.70, 0.80), radius: 0.16, startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false)
    }, t, 0.56, 0.18)
    add(run(p(0.60, 0.71), p(0.67, 0.79)), t, 0.66, 0.06)
    // 巴
    let b = 2.58
    add(Path {
      $0.move(to: p(0.04, 0.12))
      $0.addLine(to: p(0.70, 0.12))
      $0.addArc(center: p(0.70, 0.30), radius: 0.18, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
      $0.addLine(to: p(0.04, 0.48))
    }, b, 0.62, 0.26)
    add(run(p(0.46, 0.12), p(0.46, 0.48)), b, 0.74, 0.12)
    add(Path {
      $0.move(to: p(0.04, 0.12))
      $0.addLine(to: p(0.04, 0.76))
      $0.addArc(center: p(0.24, 0.76), radius: 0.20, startAngle: .degrees(180), endAngle: .degrees(90), clockwise: true)
      $0.addLine(to: p(0.76, 0.96))
      $0.addArc(center: p(0.76, 0.78), radius: 0.18, startAngle: .degrees(90), endAngle: .degrees(0), clockwise: true)
    }, b, 0.72, 0.28)
    return out
  }()
}

import SwiftUI

/// What the app knows about a 多読 story beyond its text: a line to draw you in, a short
/// introduction, and the picture on its cover. Written by hand, keyed by title.
struct StoryNote: Decodable {
  var title, hook, intro: String
  var scene: StoryScene.Kind
  var tint: StoryTint
  static let all: [String: StoryNote] = Dictionary(
    (resource("stories") as [StoryNote]).map { ($0.title, $0) }, uniquingKeysWith: { a, _ in a })
}
extension TadokuCard {
  var note: StoryNote? { StoryNote.all[title.plain] }
  /// A story without a note still gets a cover of its own, the same one every time.
  private var seed: Int { title.unicodeScalars.reduce(7) { ($0 &* 31 &+ Int($1.value)) & 0xffff } }
  var scene: StoryScene.Kind {
    let calm: [StoryScene.Kind] = [.peaks, .moon, .forest, .sea, .ripples, .petals]
    return note?.scene ?? calm[seed % calm.count]
  }
  var tone: StoryTint {
    note?.tint ?? tint.flatMap(StoryTint.init) ?? StoryTint.allCases[seed % StoryTint.allCases.count]
  }
  /// At a learner's unhurried 250 characters a minute.
  var minutes: Int { max(1, Int((Double(length) / 250).rounded())) }
}

enum StoryTint: String, Decodable, CaseIterable {
  case sakura, take, ai, kin, shu, sumi, yuki, fuji
  private var hex: (top: Int, bottom: Int, ink: Int, glow: Int) {
    switch self {
    case .sakura: (0xe9c3bb, 0xcf9188, 0x451c1c, 0xfff1ec)
    case .take: (0x58755f, 0x2a4335, 0xf3f0e2, 0xe2ecb4)
    case .ai: (0x37547f, 0x16223a, 0xf4eee2, 0xf4e2ac)
    case .kin: (0xe6c170, 0xbf8739, 0x38250f, 0xfff4d2)
    case .shu: (0xc05539, 0x7c281b, 0xfdf0e4, 0xffd59c)
    case .sumi: (0x4b4741, 0x1f1d1b, 0xece6da, 0xecce92)
    case .yuki: (0xecf1f3, 0xb7c7d2, 0x25303c, 0xffffff)
    case .fuji: (0x74689a, 0x332b50, 0xf4eff9, 0xeccbe8)
    }
  }
  private func color(_ h: Int) -> Color { .pair(h, h) }
  var top: Color { color(hex.top) }
  var bottom: Color { color(hex.bottom) }
  var ink: Color { color(hex.ink) }
  var glow: Color { color(hex.glow) }
}

/// A small moving picture, drawn in code: one image per story, not an illustration of the ending.
struct StoryScene: View {
  enum Kind: String, Decodable, CaseIterable {
    case thread, snow, stars, moon, sea, petals, forest, lamp, peaks, fruit, road, gate, strings,
      ripples, steam, rain, city
  }
  let kind: Kind
  let tint: StoryTint
  /// Only the cover in front moves.
  var live = false
  @Environment(\.accessibilityReduceMotion) var still
  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 30, paused: !live || still)) { time in
      Canvas { context, size in
        // A still cover shows the same moment every time.
        let t = still ? 4 : time.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 3600)
        var brush = SceneBrush(c: context, w: size.width, h: size.height, t: t, tint: tint)
        brush.draw(kind)
      }
    }
    .background(LinearGradient(colors: [tint.top, tint.bottom], startPoint: .top, endPoint: .bottom))
    .accessibilityHidden(true)
  }
}

private struct SceneBrush {
  var c: GraphicsContext
  let w, h: CGFloat
  let t: Double
  let tint: StoryTint
  var ink: Color { tint.ink }
  var glow: Color { tint.glow }

  /// A steady pseudo-random number in 0..<1.
  func r(_ i: Int, _ k: Int = 0) -> Double {
    let v = sin(Double(i) * 12.9898 + Double(k) * 78.233) * 43758.5453
    return v - floor(v)
  }
  func fract(_ v: Double) -> Double { v - floor(v) }
  func p(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: x * w, y: y * h) }
  func disc(_ x: Double, _ y: Double, _ radius: Double, _ color: Color) {
    let s = radius * w
    c.fill(
      Path(ellipseIn: CGRect(x: x * w - s, y: y * h - s, width: s * 2, height: s * 2)),
      with: .color(color))
  }
  func halo(_ x: Double, _ y: Double, _ radius: Double, _ color: Color, _ strength: Double) {
    let s = radius * w
    c.fill(
      Path(ellipseIn: CGRect(x: x * w - s, y: y * h - s, width: s * 2, height: s * 2)),
      with: .radialGradient(
        Gradient(colors: [color.opacity(strength), color.opacity(0)]), center: p(x, y),
        startRadius: 0, endRadius: s))
  }
  func line(_ path: Path, _ color: Color, _ width: Double) {
    c.stroke(
      path, with: .color(color), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
  }
  /// A curve sampled across the width, closed down to the bottom edge when filled.
  func curve(_ y: (Double) -> Double, closed: Bool) -> Path {
    var path = Path()
    for i in 0...48 {
      let x = Double(i) / 48
      i == 0 ? path.move(to: p(x, y(x))) : path.addLine(to: p(x, y(x)))
    }
    if closed {
      path.addLine(to: p(1, 1))
      path.addLine(to: p(0, 1))
      path.closeSubpath()
    }
    return path
  }

  /// One umbrella in the rain.
  func rain() {
    halo(0.36, 0.55, 0.6, glow, 0.3)
    for i in 0..<70 {
      let speed = 0.55 + r(i, 1) * 0.5
      let fall = fract(r(i) + t * speed)
      let x = r(i, 2) * 1.15 - fall * 0.07
      let long = 0.03 + r(i, 3) * 0.035
      // Nothing falls through the umbrella.
      if abs(x - 0.36) < 0.24, fall > 0.55 { continue }
      var drop = Path()
      drop.move(to: p(x, fall))
      drop.addLine(to: p(x - long * 0.12, fall + long))
      line(drop, glow.opacity(0.16 + r(i, 4) * 0.3), 1)
    }
    let sway = 0.006 * sin(t * 0.9)
    var stick = Path()
    stick.move(to: p(0.36 + sway, 0.56))
    stick.addLine(to: p(0.355, 0.83))
    stick.addQuadCurve(to: p(0.315, 0.83), control: p(0.337, 0.872))
    line(stick, ink.opacity(0.85), 2.2)
    var top = Path()
    top.move(to: p(0.12 + sway, 0.66))
    top.addCurve(to: p(0.6 + sway, 0.66), control1: p(0.14 + sway, 0.49), control2: p(0.58 + sway, 0.49))
    for i in 0..<4 {
      let x = 0.6 - Double(i) * 0.12
      top.addQuadCurve(to: p(x - 0.12 + sway, 0.66), control: p(x - 0.06 + sway, 0.632))
    }
    c.fill(
      top,
      with: .linearGradient(
        Gradient(colors: [.pair(0xd9573a, 0xd9573a), .pair(0x92301f, 0x92301f)]), startPoint: p(0.36, 0.52),
        endPoint: p(0.36, 0.68)))
    for x in [0.24, 0.36, 0.48] {
      var rib = Path()
      rib.move(to: p(0.36 + sway, 0.533))
      rib.addQuadCurve(to: p(x + sway, 0.655), control: p((0.36 + x * 2) / 3 + sway, 0.57))
      line(rib, .black.opacity(0.18), 1)
    }
    for i in 0..<7 {
      let grow = fract(t * (0.5 + r(i, 6) * 0.3) + r(i, 5))
      let rx = grow * 0.075 * w
      let x = r(i, 7) * w
      let y = (0.88 + r(i, 8) * 0.1) * h
      c.stroke(
        Path(ellipseIn: CGRect(x: x - rx, y: y - rx * 0.3, width: rx * 2, height: rx * 0.6)),
        with: .color(glow.opacity((1 - grow) * 0.55)), lineWidth: 1)
    }
  }

  /// Buildings at night, their windows going on and off, one lift climbing.
  func city() {
    halo(0.3, 0.2, 0.7, glow, 0.22)
    disc(0.26, 0.2, 0.06, glow.opacity(0.85))
    for i in 0..<14 { disc(r(i), r(i, 1) * 0.4, 0.004, glow.opacity(0.3 + 0.3 * sin(t * 1.3 + Double(i) * 2))) }
    let blocks: [(x: Double, y: Double, w: Double, deep: Double)] = [
      (0.0, 0.6, 0.24, 0.5), (0.7, 0.56, 0.3, 0.5), (0.5, 0.67, 0.26, 0.68), (0.14, 0.45, 0.36, 0.9),
    ]
    for (n, b) in blocks.enumerated() {
      let wall = CGRect(x: b.x * w, y: b.y * h, width: b.w * w, height: (1 - b.y) * h)
      c.fill(Path(wall), with: .color(tint.bottom.opacity(b.deep)))
      c.fill(Path(wall), with: .color(.black.opacity(b.deep * 0.35)))
      let cols = Int(b.w / 0.062)
      let rows = Int((1 - b.y) / 0.05)
      for row in 0..<rows {
        for col in 0..<cols {
          let k = n * 400 + row * 20 + col
          // Each window keeps its light for a while, then changes its mind.
          let on = r(k, Int(t * 0.09 + r(k, 3) * 7)) > 0.6
          let cell = CGRect(
            x: wall.minX + (Double(col) + 0.5) * wall.width / Double(cols) - w * 0.016,
            y: wall.minY + h * 0.022 + Double(row) * h * 0.05, width: w * 0.032, height: h * 0.022)
          c.fill(Path(cell), with: .color(on ? glow.opacity(0.55 + b.deep * 0.4) : ink.opacity(0.07)))
        }
      }
    }
    let shaft = 0.545
    let lift = 0.5 + 0.5 * cos(t * 0.35)
    var rail = Path()
    rail.move(to: p(shaft, 0.47))
    rail.addLine(to: p(shaft, 1))
    line(rail, glow.opacity(0.25), 1)
    halo(shaft, 0.5 + lift * 0.45, 0.09, glow, 0.6)
    c.fill(
      Path(CGRect(x: (shaft - 0.013) * w, y: (0.485 + lift * 0.45) * h, width: 0.026 * w, height: 0.03 * h)),
      with: .color(glow))
  }

  mutating func draw(_ kind: StoryScene.Kind) {
    switch kind {
    case .thread: thread()
    case .snow: snow()
    case .stars: stars()
    case .moon: moon()
    case .sea: sea()
    case .petals: petals()
    case .forest: forest()
    case .lamp: lamp()
    case .peaks: peaks()
    case .fruit: fruit()
    case .road: road()
    case .gate: gate()
    case .strings: strings()
    case .ripples: ripples()
    case .steam: steam()
    case .rain: rain()
    case .city: city()
    }
  }

  func thread() {
    halo(0.34, 0, 0.75, glow, 0.5)
    let sway = sin(t * 0.7) * 0.02
    var silk = Path()
    silk.move(to: p(0.34, 0))
    silk.addQuadCurve(to: p(0.34 + sway, 0.66), control: p(0.34 - sway, 0.34))
    line(silk, glow.opacity(0.9), 1)
    // Someone small, holding on.
    let x = 0.34 + sway
    disc(x, 0.675, 0.014, ink)
    var arms = Path()
    arms.move(to: p(x - 0.004, 0.645))
    arms.addLine(to: p(x - 0.022, 0.675))
    arms.addLine(to: p(x, 0.7))
    arms.addLine(to: p(x + 0.022, 0.672))
    arms.addLine(to: p(x + 0.004, 0.638))
    line(arms, ink, 1.8)
    var body = Path()
    body.move(to: p(x, 0.688))
    body.addLine(to: p(x + sway * 0.4, 0.735))
    body.addLine(to: p(x - 0.018 + sway, 0.775))
    body.move(to: p(x + sway * 0.4, 0.735))
    body.addLine(to: p(x + 0.02 + sway, 0.77))
    line(body, ink, 2.4)
    for i in 0..<3 {
      let k = Double(i)
      let shape = curve(
        { 0.85 + k * 0.05 + 0.012 * sin($0 * (9 + k * 3) + t * (0.7 + k * 0.2) + k) }, closed: true)
      c.fill(shape, with: .color(.pair(0x8a2a1c, 0x8a2a1c).opacity(0.38)))
    }
  }

  func snow() {
    halo(0.3, 0.26, 0.5, glow, 0.35)
    c.fill(curve({ 0.78 - 0.07 * sin($0 * 3 + 0.4) }, closed: true), with: .color(.white.opacity(0.35)))
    c.fill(curve({ 0.88 - 0.05 * sin($0 * 4 + 2.2) }, closed: true), with: .color(.white.opacity(0.6)))
    // A trail of small footprints over the near hill.
    for i in 0..<8 {
      let x = 0.12 + Double(i) * 0.075
      disc(x, 0.955 - 0.05 * sin(x * 4 + 2.2) + (i % 2 == 0 ? 0.008 : -0.004), 0.009, tint.bottom.opacity(0.7))
    }
    for i in 0..<54 {
      let fall = fract(r(i) + t * (0.025 + r(i, 1) * 0.035))
      let x = r(i, 2) + 0.03 * sin(t * 0.6 + Double(i))
      disc(x, fall * 1.05 - 0.02, 0.004 + r(i, 3) * 0.009, .white.opacity(0.5 + r(i, 4) * 0.45))
    }
  }

  func stars() {
    for i in 0..<70 {
      let twinkle = 0.35 + 0.6 * abs(sin(t * (0.4 + r(i, 3)) + Double(i)))
      disc(r(i), r(i, 1) * 0.78, 0.002 + r(i, 2) * 0.005, glow.opacity(twinkle))
    }
    let beat = 0.6 + 0.12 * sin(t * 1.4)
    halo(0.32, 0.36, 0.26, glow, beat)
    disc(0.32, 0.36, 0.018, .white)
    c.fill(curve({ 0.84 - 0.06 * sin($0 * 5 + 1) - 0.02 * sin($0 * 13) }, closed: true), with: .color(tint.bottom))
    c.fill(curve({ 0.93 - 0.04 * sin($0 * 4 + 3) }, closed: true), with: .color(.black.opacity(0.28)))
  }

  func moon() {
    halo(0.34, 0.33, 0.62, glow, 0.42)
    disc(0.34, 0.33, 0.17, glow.opacity(0.96))
    for i in 0..<4 {
      let k = Double(i)
      let drift = 0.05 * sin(t * 0.16 + k * 1.7)
      var mist = Path()
      mist.move(to: p(0.04 + drift + k * 0.05, 0.31 + k * 0.045))
      mist.addLine(to: p(0.42 + drift + k * 0.06, 0.31 + k * 0.045))
      line(mist, tint.bottom.opacity(0.42), 5 - k)
    }
    // Pampas grass, leaning with the wind.
    for i in 0..<26 {
      let x = r(i) * 1.05
      let tall = 0.12 + r(i, 1) * 0.2
      let lean = 0.05 + 0.025 * sin(t * 0.8 + x * 5)
      var blade = Path()
      blade.move(to: p(x, 1.02))
      blade.addQuadCurve(to: p(x + lean, 1 - tall), control: p(x, 1 - tall * 0.6))
      line(blade, ink.opacity(0.3 + r(i, 2) * 0.35), 1)
      if i % 2 == 0 {
        var ear = Path()
        ear.move(to: p(x + lean, 1 - tall))
        ear.addQuadCurve(to: p(x + lean + 0.05, 1 - tall + 0.035), control: p(x + lean + 0.035, 1 - tall))
        line(ear, glow.opacity(0.6), 2.6)
      }
    }
  }

  func sea() {
    halo(0.34, 0.5, 0.6, glow, 0.5)
    disc(0.34, 0.5, 0.15, glow.opacity(0.95))
    for i in 0..<6 {
      let k = Double(i)
      let shape = curve(
        {
          0.54 + k * 0.08 + (0.008 + k * 0.002) * sin($0 * (13 - k * 1.2) + t * (0.5 + k * 0.12) + k * 1.9)
        }, closed: true)
      c.fill(shape, with: .color(tint.bottom.opacity(0.42)))
      line(
        curve(
          {
            0.54 + k * 0.08 + (0.008 + k * 0.002) * sin($0 * (13 - k * 1.2) + t * (0.5 + k * 0.12) + k * 1.9)
          }, closed: false), ink.opacity(0.16), 0.8)
    }
    for i in 0..<5 {
      let y = 0.57 + Double(i) * 0.035
      let half = 0.09 - Double(i) * 0.013 + 0.012 * sin(t * 1.5 + Double(i) * 2)
      var glint = Path()
      glint.move(to: p(0.34 - half, y))
      glint.addLine(to: p(0.34 + half, y))
      line(glint, glow.opacity(0.55), 1.6)
    }
    var boat = c
    boat.translateBy(x: w * 0.6, y: h * (0.7 + 0.005 * sin(t * 1.1)))
    boat.rotate(by: .radians(0.05 * sin(t * 0.9)))
    let s = w * 0.0052
    var hull = Path()
    hull.move(to: CGPoint(x: -16 * s, y: 0))
    hull.addQuadCurve(to: CGPoint(x: 16 * s, y: 0), control: CGPoint(x: 0, y: 11 * s))
    hull.closeSubpath()
    boat.fill(hull, with: .color(ink))
    boat.fill(Path(ellipseIn: CGRect(x: -7 * s, y: -9 * s, width: 5 * s, height: 5 * s)), with: .color(ink))
    boat.fill(Path(CGRect(x: -6.4 * s, y: -5 * s, width: 3.8 * s, height: 6 * s)), with: .color(ink))
  }

  func petals() {
    halo(0.28, 0.2, 0.7, glow, 0.35)
    var branch = Path()
    branch.move(to: p(-0.02, 0.3))
    branch.addQuadCurve(to: p(0.56, 0.13), control: p(0.24, 0.27))
    line(branch, ink.opacity(0.75), 3.4)
    var twig = Path()
    twig.move(to: p(0.2, 0.245))
    twig.addQuadCurve(to: p(0.36, 0.36), control: p(0.3, 0.27))
    line(twig, ink.opacity(0.7), 1.8)
    func flower(_ x: Double, _ y: Double, _ s: Double) {
      for k in 0..<5 {
        let a = Double(k) / 5 * 2 * .pi + s * 40
        disc(x + cos(a) * s, y + sin(a) * s * w / h, s * 0.72, glow.opacity(0.92))
      }
      disc(x, y, s * 0.42, .pair(0xc05539, 0xc05539).opacity(0.8))
    }
    for (x, y, s) in [
      (0.07, 0.27, 0.03), (0.17, 0.2, 0.036), (0.28, 0.22, 0.026), (0.36, 0.35, 0.03),
      (0.42, 0.15, 0.028), (0.31, 0.3, 0.018), (0.54, 0.13, 0.02),
    ] { flower(x, y, s) }
    for i in 0..<20 {
      let fall = fract(r(i) + t * (0.02 + r(i, 1) * 0.025))
      let x = fract(r(i, 2) + fall * 0.25 + 0.03 * sin(t + Double(i)))
      var petal = c
      petal.translateBy(x: x * w, y: (0.15 + fall * 0.95) * h)
      petal.rotate(by: .radians(t * (0.3 + r(i, 3)) + Double(i)))
      let s = w * (0.012 + r(i, 4) * 0.012)
      petal.fill(
        Path(ellipseIn: CGRect(x: -s, y: -s * 0.55, width: s * 2, height: s * 1.1)),
        with: .color(glow.opacity(0.8)))
    }
    c.fill(curve({ 0.95 - 0.02 * sin($0 * 6) }, closed: true), with: .color(ink.opacity(0.14)))
  }

  func forest() {
    halo(0.32, 0.3, 0.7, glow, 0.4)
    for layer in 0..<3 {
      let k = Double(layer)
      for i in 0..<(9 - layer * 2) {
        let x = r(i, layer * 7) * 1.1 - 0.05
        let width = 0.012 + k * 0.014 + r(i, layer * 7 + 1) * 0.012
        var trunk = Path()
        trunk.move(to: p(x, -0.02))
        trunk.addLine(to: p(x + 0.012 * sin(t * 0.3 + x * 4), 1.02))
        line(trunk, tint.bottom.opacity(0.28 + k * 0.24), width * w)
      }
      c.fill(
        curve({ 0.9 + k * 0.035 - 0.02 * sin($0 * (6 + k * 3) + k) }, closed: true),
        with: .color(tint.bottom.opacity(0.5)))
    }
    for i in 0..<14 {
      let x = r(i, 40) + 0.05 * sin(t * 0.35 + Double(i) * 2)
      let y = 0.42 + r(i, 41) * 0.5 + 0.03 * cos(t * 0.5 + Double(i))
      let on = max(0, sin(t * (0.6 + r(i, 42)) + Double(i) * 3))
      halo(x, y, 0.045, glow, on * 0.7)
      disc(x, y, 0.006, glow.opacity(0.2 + on * 0.8))
    }
  }

  func lamp() {
    let flicker = 1 + 0.05 * sin(t * 6.1) + 0.04 * sin(t * 9.7)
    halo(0.34, 0.52, 0.72 * flicker, glow, 0.5)
    halo(0.34, 0.52, 0.3 * flicker, glow, 0.65)
    let lean = 0.008 * sin(t * 2.3)
    var flame = Path()
    flame.move(to: p(0.34 + lean, 0.44 - 0.012 * flicker))
    flame.addQuadCurve(to: p(0.34, 0.57), control: p(0.41, 0.54))
    flame.addQuadCurve(to: p(0.34 + lean, 0.44 - 0.012 * flicker), control: p(0.27, 0.54))
    c.fill(flame, with: .color(.pair(0xfff6df, 0xfff6df)))
    var wick = Path()
    wick.move(to: p(0.34, 0.565))
    wick.addLine(to: p(0.34, 0.59))
    line(wick, tint.bottom, 1.6)
    let candle = CGRect(x: w * 0.285, y: h * 0.59, width: w * 0.11, height: h * 0.27)
    c.fill(
      Path(roundedRect: candle, cornerRadius: w * 0.012),
      with: .linearGradient(
        Gradient(colors: [.pair(0xe06a48, 0xe06a48), .pair(0x8f2f1e, 0x8f2f1e)]), startPoint: candle.origin,
        endPoint: CGPoint(x: candle.minX, y: candle.maxY)))
    c.fill(
      Path(ellipseIn: CGRect(x: w * 0.2, y: h * 0.845, width: w * 0.28, height: h * 0.035)),
      with: .color(ink.opacity(0.55)))
    for i in 0..<9 {
      let rise = fract(r(i) + t * (0.05 + r(i, 1) * 0.05))
      disc(
        0.34 + (r(i, 2) - 0.5) * 0.3 * rise + 0.01 * sin(t * 2 + Double(i)), 0.48 - rise * 0.42, 0.005,
        glow.opacity((1 - rise) * 0.8))
    }
  }

  func peaks() {
    halo(0.32, 0.36, 0.6, glow, 0.45)
    disc(0.32, 0.36, 0.13, .pair(0xc8492f, 0xc8492f).opacity(tint == .shu ? 0 : 0.88))
    disc(0.32, 0.36, 0.13, glow.opacity(tint == .shu ? 0.92 : 0))
    for i in 0..<4 {
      let k = Double(i)
      let ridge = curve(
        {
          0.52 + k * 0.12 - 0.075 * abs(sin($0 * (4.2 + k * 1.1) + k * 1.4))
            - 0.02 * sin($0 * 17 + k * 3)
        }, closed: true)
      c.fill(
        ridge,
        with: .linearGradient(
          Gradient(colors: [tint.bottom.opacity(0.45 + k * 0.16), tint.bottom.opacity(0.12 + k * 0.2)]),
          startPoint: p(0, 0.44 + k * 0.12), endPoint: p(0, 0.72 + k * 0.12)))
    }
    for i in 0..<3 {
      let k = Double(i)
      let x = 0.06 * sin(t * 0.1 + k * 2)
      halo(0.3 + k * 0.28 + x, 0.62 + k * 0.1, 0.3, glow, 0.13)
    }
    for i in 0..<3 {
      let x = fract(0.15 + Double(i) * 0.05 + t * 0.008) * 1.1
      let y = 0.24 + Double(i % 2) * 0.03 + 0.01 * sin(t * 0.7 + Double(i))
      let flap = 0.008 + 0.005 * sin(t * 5 + Double(i))
      var bird = Path()
      bird.move(to: p(x - 0.022, y - flap))
      bird.addLine(to: p(x, y))
      bird.addLine(to: p(x + 0.022, y - flap))
      line(bird, ink.opacity(0.7), 1.2)
    }
  }

  func fruit() {
    let y = 0.63 + 0.004 * sin(t * 0.9)
    halo(0.36, 0.6, 0.6, glow, 0.4)
    c.fill(
      Path(ellipseIn: CGRect(x: w * 0.1, y: h * 0.8, width: w * 0.56, height: h * 0.05)),
      with: .color(.black.opacity(0.2)))
    let warm: (Int, Int) =
      switch tint {
      case .kin: (0xffe88a, 0xe0a51f)
      case .fuji: (0xa68fd0, 0x3f2a68)
      case .sakura: (0xfbe3d6, 0xd9786f)
      default: (0xffb066, 0xd9571d)
      }
    func ball(_ x: Double, _ y: Double, _ s: Double) {
      let rect = CGRect(x: (x - s) * w, y: y * h - s * w * 0.95, width: s * 2 * w, height: s * 1.9 * w)
      c.fill(
        Path(ellipseIn: rect),
        with: .radialGradient(
          Gradient(colors: [.pair(warm.0, warm.0), .pair(warm.1, warm.1)]),
          center: CGPoint(x: (x - s * 0.35) * w, y: y * h - s * w * 0.4), startRadius: 0,
          endRadius: s * w * 1.7))
      disc(x - s * 0.38, y - s * 0.42 * w / h, s * 0.13, .white.opacity(0.45))
    }
    if tint == .fuji {
      for (dx, dy) in [
        (-0.1, 0.0), (0.0, -0.01), (0.1, 0.0), (-0.05, 0.065), (0.05, 0.065), (0.0, 0.125),
      ] { ball(0.36 + dx, y - 0.06 + dy, 0.068) }
    } else {
      ball(0.36, y, 0.225)
    }
    let top = tint == .fuji ? y - 0.13 : y - 0.215 * w / h
    var stem = Path()
    stem.move(to: p(0.36, top + 0.012))
    stem.addQuadCurve(to: p(0.38, top - 0.045), control: p(0.355, top - 0.02))
    line(stem, .pair(0x4a3820, 0x4a3820), 2.4)
    var leaf = Path()
    leaf.move(to: p(0.375, top - 0.03))
    leaf.addQuadCurve(to: p(0.53, top - 0.055 + 0.006 * sin(t)), control: p(0.44, top - 0.1))
    leaf.addQuadCurve(to: p(0.375, top - 0.03), control: p(0.47, top - 0.01))
    c.fill(leaf, with: .color(.pair(0x4d6f47, 0x4d6f47)))
  }

  func road() {
    let v = (x: 0.34, y: 0.46)
    halo(v.x, v.y, 0.62, glow, 0.65)
    disc(v.x, v.y, 0.1, glow.opacity(0.95))
    c.fill(
      curve({ 0.47 + 0.012 * sin($0 * 9) }, closed: true), with: .color(tint.bottom.opacity(0.72)))
    guard tint == .take else { return path() }
    // Sleepers come towards you; the rails stay.
    for i in 0..<13 {
      let k = pow(fract(Double(i) / 13 + t * 0.045), 2.4)
      let y = 0.48 + k * 0.56
      let half = 0.012 + k * 0.42
      let mid = v.x + k * 0.1
      var tie = Path()
      tie.move(to: p(mid - half, y))
      tie.addLine(to: p(mid + half, y))
      line(tie, ink.opacity(0.12 + k * 0.4), 0.8 + k * 7)
    }
    for side in [-1.0, 1.0] {
      var rail = Path()
      rail.move(to: p(v.x + side * 0.008, 0.48))
      rail.addLine(to: p(v.x + 0.1 + side * 0.33, 1.04))
      line(rail, glow.opacity(0.7), 1.8)
    }
  }
  /// A dirt road to the horizon, its stones sliding by.
  func path() {
    let bed = Path { road in
      road.move(to: p(0.333, 0.475))
      road.addLine(to: p(0.347, 0.475))
      road.addQuadCurve(to: p(0.92, 1.02), control: p(0.4, 0.68))
      road.addLine(to: p(0.0, 1.02))
      road.addQuadCurve(to: p(0.333, 0.475), control: p(0.27, 0.68))
    }
    c.fill(
      bed,
      with: .linearGradient(
        Gradient(colors: [glow.opacity(0.75), glow.opacity(0.2)]), startPoint: p(0, 0.47), endPoint: p(0, 1)))
    for i in 0..<22 {
      let k = pow(fract(r(i) + t * 0.05), 2.6)
      let y = 0.48 + k * 0.54
      let x = 0.34 + (r(i, 1) - 0.4) * k * 0.72
      let s = (0.002 + k * 0.016) * w
      c.fill(
        Path(ellipseIn: CGRect(x: x * w - s * 2, y: y * h - s * 0.6, width: s * 4, height: s * 1.2)),
        with: .color(tint.bottom.opacity(0.25 + k * 0.3)))
    }
    for i in 0..<18 {
      let side = i % 2 == 0 ? -1.0 : 1.0
      let k = pow(fract(r(i, 5) + t * 0.05), 2.6)
      let x = 0.34 + side * (0.02 + k * 0.5) + k * 0.12
      let y = 0.48 + k * 0.5
      for blade in -1...1 {
        var grass = Path()
        grass.move(to: p(x, y))
        grass.addLine(to: p(x + Double(blade) * 0.02 * (0.3 + k), y - 0.07 * (0.1 + k)))
        line(grass, ink.opacity(0.2 + k * 0.3), 0.8 + k * 1.6)
      }
    }
  }

  func gate() {
    halo(0.38, 0.47, 0.34, .pair(0xf0a24c, 0xf0a24c), 0.45 + 0.08 * sin(t * 5) + 0.05 * sin(t * 8.3))
    let dark = Color.pair(0x12110f, 0x12110f)
    func roof(_ y: Double, _ half: Double, _ rise: Double) {
      var path = Path()
      path.move(to: p(0.38 - half, y))
      path.addQuadCurve(to: p(0.38 - half * 0.6, y - rise), control: p(0.38 - half * 0.72, y - 0.005))
      path.addLine(to: p(0.38 + half * 0.6, y - rise))
      path.addQuadCurve(to: p(0.38 + half, y), control: p(0.38 + half * 0.72, y - 0.005))
      path.addQuadCurve(to: p(0.38 - half, y), control: p(0.38, y + 0.03))
      c.fill(path, with: .color(dark))
    }
    roof(0.42, 0.33, 0.085)
    c.fill(Path(CGRect(x: w * 0.18, y: h * 0.5, width: w * 0.4, height: h * 0.018)), with: .color(dark))
    for i in 0..<5 {
      c.fill(
        Path(CGRect(x: w * (0.19 + Double(i) * 0.09), y: h * 0.42, width: w * 0.012, height: h * 0.09)),
        with: .color(dark))
    }
    roof(0.57, 0.37, 0.05)
    for i in 0..<4 {
      c.fill(
        Path(CGRect(x: w * (0.14 + Double(i) * 0.145), y: h * 0.57, width: w * 0.034, height: h * 0.31)),
        with: .color(dark))
    }
    c.fill(curve({ 0.87 + 0.008 * sin($0 * 8) }, closed: true), with: .color(dark))
    for i in 0..<60 {
      let fall = fract(r(i) + t * (0.7 + r(i, 1) * 0.4))
      let x = r(i, 2) * 1.1
      var drop = Path()
      drop.move(to: p(x, fall * 1.1 - 0.06))
      drop.addLine(to: p(x - 0.012, fall * 1.1 - 0.01))
      line(drop, ink.opacity(0.16 + r(i, 3) * 0.16), 0.8)
    }
  }

  func strings() {
    halo(0.3, 0.55, 0.65, glow, 0.35)
    for i in 0..<5 {
      let x = 0.14 + Double(i) * 0.1
      // Each string is plucked in turn and rings out.
      let ring = fract(t * 0.22 - Double(i) * 0.17)
      let swing = 0.018 * exp(-ring * 3.6) * sin(ring * 150)
      var string = Path()
      for k in 0...40 {
        let y = Double(k) / 40
        let at = p(x + swing * sin(y * .pi), y)
        k == 0 ? string.move(to: at) : string.addLine(to: at)
      }
      line(string, glow.opacity(0.5 + 0.45 * exp(-ring * 3)), 1 + Double(i) * 0.35)
    }
    var bow = Path()
    let slide = 0.05 * sin(t * 0.8)
    bow.move(to: p(-0.02 + slide, 0.8))
    bow.addLine(to: p(0.78 + slide, 0.62))
    line(bow, ink.opacity(0.85), 3)
    var hair = Path()
    hair.move(to: p(0.0 + slide, 0.82))
    hair.addLine(to: p(0.76 + slide, 0.648))
    line(hair, ink.opacity(0.5), 1.2)
  }

  func ripples() {
    halo(0.3, 0.1, 0.8, glow, 0.35)
    for (n, spot) in [(0.32, 0.5), (0.62, 0.74), (0.18, 0.84)].enumerated() {
      for k in 0..<4 {
        let grow = fract(t * 0.11 + Double(k) / 4 + Double(n) * 0.13)
        let rx = (0.02 + grow * 0.34) * w
        let ry = rx * 0.36
        c.stroke(
          Path(ellipseIn: CGRect(x: spot.0 * w - rx, y: spot.1 * h - ry, width: rx * 2, height: ry * 2)),
          with: .color(glow.opacity((1 - grow) * 0.75)), lineWidth: 1.4)
      }
    }
    // Light from the surface, wavering on the way down.
    for i in 0..<5 {
      let x = 0.06 + Double(i) * 0.2 + 0.02 * sin(t * 0.5 + Double(i))
      var ray = Path()
      ray.move(to: p(x, 0))
      ray.addLine(to: p(x + 0.08, 0))
      ray.addLine(to: p(x + 0.2, 1))
      ray.addLine(to: p(x + 0.06, 1))
      ray.closeSubpath()
      c.fill(ray, with: .color(glow.opacity(0.05 + 0.025 * sin(t * 0.8 + Double(i) * 1.6))))
    }
    for i in 0..<10 {
      let rise = fract(r(i) + t * (0.03 + r(i, 1) * 0.03))
      disc(0.2 + r(i, 2) * 0.6 + 0.01 * sin(t + Double(i)), 1 - rise, 0.004 + r(i, 3) * 0.006, glow.opacity(0.45))
    }
  }

  func steam() {
    halo(0.34, 0.6, 0.55, glow, 0.3)
    for i in 0..<4 {
      let x = 0.22 + Double(i) * 0.08
      for part in 0..<44 {
        let a = Double(part) / 44
        let b = Double(part + 1) / 44
        func at(_ v: Double) -> CGPoint {
          p(x + (0.012 + v * 0.05) * sin(v * 5 + t * 0.9 + Double(i) * 1.7), 0.73 - v * 0.5)
        }
        var wisp = Path()
        wisp.move(to: at(a))
        wisp.addLine(to: at(b))
        // Flat ends: round ones overlap and show as beads.
        c.stroke(
          wisp, with: .color(glow.opacity((1 - a) * min(1, a * 9) * 0.42)),
          style: StrokeStyle(lineWidth: 5 + a * 9, lineCap: .butt))
      }
    }
    var bowl = Path()
    bowl.move(to: p(0.12, 0.74))
    bowl.addQuadCurve(to: p(0.26, 0.89), control: p(0.13, 0.86))
    bowl.addLine(to: p(0.42, 0.89))
    bowl.addQuadCurve(to: p(0.56, 0.74), control: p(0.55, 0.86))
    bowl.closeSubpath()
    c.fill(bowl, with: .color(ink.opacity(0.88)))
    c.fill(
      Path(ellipseIn: CGRect(x: w * 0.12, y: h * 0.722, width: w * 0.44, height: h * 0.036)),
      with: .color(glow.opacity(0.85)))
    c.fill(Path(CGRect(x: w * 0.28, y: h * 0.885, width: w * 0.12, height: h * 0.02)), with: .color(ink.opacity(0.88)))
  }
}

/// A title set from top to bottom, one character per cell.
struct VerticalTitle: View {
  let text: String
  let size: CGFloat
  var body: some View {
    VStack(spacing: size * 0.08) {
      ForEach(Array(text.enumerated()), id: \.offset) { _, ch in
        Text(String(ch)).font(.custom("HiraMinProN-W3", fixedSize: size))
          .rotationEffect("ー〜「」".contains(ch) ? .degrees(90) : .zero)
          .offset(shift(ch)).frame(width: size, height: size)
      }
    }
  }
  /// Commas and small kana sit in the upper right of their cell when text runs down.
  func shift(_ ch: Character) -> CGSize {
    if "、。".contains(ch) { return CGSize(width: size * 0.6, height: -size * 0.6) }
    if "っゃゅょッャュョァィゥェォ".contains(ch) { return CGSize(width: size * 0.1, height: -size * 0.1) }
    return .zero
  }
}

/// The cover of a story: its picture with the title and author down the right side.
struct StoryCover: View {
  let card: TadokuCard
  var live = false
  /// Room for the status bar and buttons when the cover fills the top of a page.
  var inset: CGFloat = 0
  var body: some View {
    GeometryReader { g in
      let title = card.title.plain
      let room = (g.size.height - inset) * 0.8 / CGFloat(max(1, title.count)) / 1.08
      let size = min(g.size.width * 0.135, room, 46)
      ZStack(alignment: .topTrailing) {
        StoryScene(kind: card.scene, tint: card.tone, live: live)
        HStack(alignment: .top, spacing: size * 0.42) {
          if let author = card.author {
            VerticalTitle(text: author.plain, size: max(10, size * 0.34)).opacity(0.85)
              .padding(.top, size * 1.5)
          }
          VerticalTitle(text: title, size: size)
        }.foregroundStyle(card.tone.ink)
          .shadow(color: card.tone.bottom.opacity(card.tone == .yuki ? 0 : 0.35), radius: 5)
          .padding(.top, inset + g.size.height * 0.065).padding(.trailing, g.size.width * 0.085)
      }
    }
  }
}
extension View {
  /// A bound book: square corners softened, a crease by the spine, a shadow underneath.
  func bound(_ radius: CGFloat = 7) -> some View {
    overlay(alignment: .leading) {
      LinearGradient(
        colors: [.black.opacity(0.2), .white.opacity(0.14), .black.opacity(0.08), .clear],
        startPoint: .leading, endPoint: .trailing
      ).frame(width: 15).allowsHitTesting(false)
    }
    .clipShape(.rect(cornerRadius: radius, style: .continuous))
    .shadow(color: .black.opacity(0.16), radius: 3, y: 2)
    .shadow(color: .black.opacity(0.2), radius: 20, y: 14)
  }
}

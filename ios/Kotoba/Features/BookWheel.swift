import SwiftUI

/// The shelf as a wheel: the books stand like teeth around a large gear, most of which is below the
/// edge of the screen. Turning it clicks from book to book; it keeps its momentum, always comes to
/// rest on one, and goes round and round. A tap on a book brings it to the top.
///
/// The turning itself is an ordinary scroll view, so it moves the way everything else on the phone
/// does. Each book is laid out in a straight row and bent onto the circle as it is drawn.
struct BookWheel: View {
  let list: [TadokuCard]
  @Binding var current: Int?
  /// True while a finger, or the momentum it left, is turning the wheel.
  @Binding var turning: Bool
  let width: CGFloat
  let open: (TadokuCard) -> Void

  /// The distance from one book to the next along the rim, and the wheel's radius.
  nonisolated static let pitch: CGFloat = 30
  nonisolated static let radius: CGFloat = 400
  /// From the top of the tallest book to the rim, and the part of the rim that takes up room.
  nonisolated static let stand: CGFloat = 116
  static let rim: CGFloat = 26

  @State private var position: ScrollPosition
  /// The place at the top, counted along the whole row.
  @State private var slot: Int
  @State private var turn: Turn
  @State private var shown = Date.distantPast
  @State private var clicked = Date.distantPast
  @Environment(\.accessibilityReduceMotion) var still

  /// Read by the rim alone, so that turning redraws nothing else.
  @MainActor @Observable final class Turn {
    var x: CGFloat
    init(x: CGFloat) { self.x = x }
  }

  /// A handful of books would come round too soon; those stand in a row with two ends.
  static func rounds(_ count: Int) -> Int { count >= 16 ? 41 : 1 }
  /// The place of a book nearest to where the wheel is, so it never takes the long way round.
  static func nearest(_ index: Int, to slot: Int, count: Int) -> Int {
    guard rounds(count) > 1 else { return index }
    var d = (index - slot) % count
    if d > count / 2 { d -= count }
    if d < -(count / 2) { d += count }
    return slot + d
  }

  init(
    list: [TadokuCard], current: Binding<Int?>, turning: Binding<Bool>, width: CGFloat,
    open: @escaping (TadokuCard) -> Void
  ) {
    self.list = list
    self.width = width
    self.open = open
    _current = current
    _turning = turning
    let index = list.firstIndex { $0.id == current.wrappedValue } ?? 0
    let start = Self.rounds(list.count) / 2 * list.count + index
    _slot = State(initialValue: start)
    _turn = State(initialValue: Turn(x: CGFloat(start) * Self.pitch))
    _position = State(initialValue: ScrollPosition(x: CGFloat(start) * Self.pitch))
  }

  var total: Int { list.count * Self.rounds(list.count) }
  func card(_ slot: Int) -> TadokuCard { list[((slot % list.count) + list.count) % list.count] }

  var body: some View {
    ScrollView(.horizontal) {
      LazyHStack(alignment: .bottom, spacing: 0) {
        ForEach(0..<total, id: \.self) { place($0) }
      }.padding(.horizontal, max(0, (width - Self.pitch) / 2)).frame(height: Self.stand)
    }
    .scrollIndicators(.hidden).scrollClipDisabled()
    .scrollTargetBehavior(Detent()).scrollPosition($position)
    .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.x } action: { _, x in
      turn.x = x
      let now = min(max(0, Int((x / Self.pitch).rounded())), total - 1)
      if now != slot { pass(now) }
    }
    .onScrollPhaseChange { old, phase in
      switch phase {
      case .tracking, .interacting, .decelerating: turning = true
      case .idle: rest(byHand: old != .animating)
      default: break
      }
    }
    .onChange(of: current) { _, id in
      guard !turning, let index = list.firstIndex(where: { $0.id == id }) else { return }
      go(Self.nearest(index, to: slot, count: list.count))
    }
    .frame(height: Self.stand)
    .mask {
      LinearGradient(
        stops: [
          .init(color: .black.opacity(0.35), location: 0), .init(color: .black, location: 0.12),
          .init(color: .black, location: 0.88), .init(color: .black.opacity(0.35), location: 1),
        ], startPoint: .leading, endPoint: .trailing
      ).padding(.top, -40).padding(.bottom, -90)
    }
    .padding(.bottom, Self.rim)
    .overlay(alignment: .top) {
      Rim(turn: turn, marks: marks, count: list.count, loops: Self.rounds(list.count) > 1)
        .frame(height: 420).padding(.top, Self.stand - 10).allowsHitTesting(false)
        .accessibilityHidden(true)
    }
    .accessibilityElement(children: .contain).accessibilityLabel("书架转轮")
  }

  /// Where each level begins, engraved on the rim.
  var marks: [Int: String] {
    var found = [Int: String](), last = 0
    for (i, c) in list.enumerated() where c.level != last {
      found[i] = "N\(c.level)"
      last = c.level
    }
    // Only when the shelf is in order of level; otherwise the rim would be full of them.
    return found.count <= 5 ? found : [:]
  }

  func place(_ k: Int) -> some View {
    let c = card(k), on = k == slot
    return Button {
      if on {
        open(c)
      } else {
        Haptic.select()
        go(k)
        withAnimation(still ? nil : .smooth(duration: 0.45)) { current = c.id }
      }
    } label: {
      Spine(card: c).frame(width: Self.pitch, height: Self.stand, alignment: .bottom)
        .contentShape(Rectangle())
    }.buttonStyle(.plain)
      .visualEffect { [width] view, g in
        // `d` along the straight row becomes an angle on the wheel.
        let d = g.frame(in: .scrollView(axis: .horizontal)).midX - width / 2
        let angle = d / Self.radius
        let near = max(0, 1 - abs(d) / (Self.pitch * 1.15))
        let lift = near * near * (3 - 2 * near)
        // The neighbours make room for the book at the top.
        let push = 4 * max(-1, min(1, d / Self.pitch))
        let far = min(1, abs(d) / (width / 2))
        return view.scaleEffect(1 + 0.2 * lift, anchor: .bottom)
          .offset(y: -2 * lift)
          .rotationEffect(.radians(angle), anchor: .bottom)
          .offset(x: Self.radius * sin(angle) - d + push, y: Self.radius * (1 - cos(angle)))
          .brightness(-0.05 * far).saturation(1 - 0.25 * far)
      }
      .accessibilityLabel(c.title.plain).accessibilityAddTraits(on ? .isSelected : [])
      .accessibilityIdentifier("story-spine")
  }

  func go(_ k: Int) {
    guard k != slot else { return }
    withAnimation(still ? nil : .spring(response: 0.5, dampingFraction: 0.86)) {
      position.scrollTo(x: CGFloat(k) * Self.pitch)
    }
  }

  /// One tooth further.
  func pass(_ now: Int) {
    let level = card(now).level != card(slot).level
    slot = now
    guard turning else { return }
    Haptic.tooth(strong: level)
    // Turned slowly, the covers above slide along; spun, they flick past, a few of them to a glance.
    let time = Date.now
    let spinning = time.timeIntervalSince(clicked) < 0.14
    clicked = time
    if !spinning || time.timeIntervalSince(shown) > 0.09 { show(sliding: !spinning) }
  }
  func show(sliding: Bool) {
    shown = .now
    let id = card(slot).id
    guard id != current else { return }
    var change = Transaction(animation: sliding && !still ? .snappy(duration: 0.26, extraBounce: 0) : nil)
    change.disablesAnimations = !sliding
    withTransaction(change) { current = id }
  }

  func rest(byHand: Bool) {
    if turning && byHand {
      show(sliding: false)
      Haptic.settle()
    }
    turning = false
    // Back to the middle of the row, on the same book, long before an end comes near.
    let n = list.count, rounds = Self.rounds(n)
    guard rounds > 1, abs(slot / n - rounds / 2) > rounds / 4 else { return }
    slot = rounds / 2 * n + slot % n
    position.scrollTo(x: CGFloat(slot) * Self.pitch)
  }

  /// However it is let go, the wheel stops with a book at the top.
  struct Detent: ScrollTargetBehavior {
    func updateTarget(_ target: inout ScrollTarget, context: TargetContext) {
      target.rect.origin.x = (target.rect.origin.x / BookWheel.pitch).rounded() * BookWheel.pitch
    }
  }
}

/// A cloth spine, as thick as the story is long.
private struct Spine: View {
  let card: TadokuCard
  var body: some View {
    let title = card.title.plain
    let tall = 76 + CGFloat(((card.id * 37 % 5) + 5) % 5) * 4
    let thick = 23 + min(5, CGFloat(card.length) / 1200)
    let size = min(11.5, (tall - 22) / CGFloat(max(1, title.count)) / 1.08)
    VerticalTitle(text: title, size: size).foregroundStyle(card.tone.ink)
      .frame(width: thick, height: tall)
      .background {
        ZStack {
          LinearGradient(colors: [card.tone.top, card.tone.bottom], startPoint: .top, endPoint: .bottom)
          // Round, lit from the left.
          LinearGradient(
            stops: [
              .init(color: .black.opacity(0.22), location: 0), .init(color: .white.opacity(0.2), location: 0.28),
              .init(color: .clear, location: 0.55), .init(color: .black.opacity(0.24), location: 1),
            ], startPoint: .leading, endPoint: .trailing)
          VStack {
            Rectangle().frame(height: 0.8)
            Spacer()
            Rectangle().frame(height: 0.8)
          }.foregroundStyle(card.tone.ink.opacity(0.45)).padding(.vertical, 6)
        }
      }
      .clipShape(.rect(topLeadingRadius: 2.5, topTrailingRadius: 2.5))
      .shadow(color: .black.opacity(0.14), radius: 2, x: 1, y: 1)
  }
}

/// The gear the books stand on: its teeth, a fine line under each book and the levels, all turning,
/// and one vermilion mark that stays where it is.
private struct Rim: View {
  let turn: BookWheel.Turn
  let marks: [Int: String]
  let count: Int
  let loops: Bool
  var body: some View {
    Canvas { context, size in
      let r = BookWheel.radius, step = BookWheel.pitch / r
      let hub = CGPoint(x: size.width / 2, y: 10 + r)
      let place = turn.x / BookWheel.pitch
      let reach = asin(min(1, (size.width / 2 + 20) / r))
      func point(_ angle: CGFloat, _ depth: CGFloat) -> CGPoint {
        CGPoint(x: hub.x + sin(angle) * (r - depth), y: hub.y - cos(angle) * (r - depth))
      }
      // Two teeth to a book, one of them right under it.
      let half = step / 2
      let first = Int(((-reach) / half + place * 2).rounded(.down)) - 1
      let last = Int((reach / half + place * 2).rounded(.up)) + 1
      var gear = Path()
      gear.move(to: point((CGFloat(first) - place * 2) * half - half / 2, 5))
      for t in first...last {
        let a = (CGFloat(t) - place * 2) * half
        gear.addLine(to: point(a - half * 0.31, 5))
        gear.addQuadCurve(to: point(a - half * 0.14, 0), control: point(a - half * 0.21, 0.3))
        gear.addLine(to: point(a + half * 0.14, 0))
        gear.addQuadCurve(to: point(a + half * 0.31, 5), control: point(a + half * 0.21, 0.3))
      }
      gear.addLine(to: CGPoint(x: size.width + 60, y: size.height))
      gear.addLine(to: CGPoint(x: -60, y: size.height))
      gear.closeSubpath()
      context.drawLayer { c in
        c.addFilter(.shadow(color: .black.opacity(0.16), radius: 7, y: -1))
        c.fill(
          gear,
          with: .linearGradient(
            Gradient(stops: [
              .init(color: .kami, location: 0), .init(color: .kami.opacity(0.82), location: 0.3),
              .init(color: .kami.opacity(0.3), location: 1),
            ]), startPoint: CGPoint(x: 0, y: 0), endPoint: CGPoint(x: 0, y: 230)))
      }
      context.stroke(gear, with: .color(.ink.opacity(0.22)), lineWidth: 0.7)
      // Rings turned into the face.
      for (depth, strength) in [(CGFloat(9), 0.16), (30, 0.1), (32.5, 0.1)] {
        let ring = CGRect(x: hub.x - r + depth, y: hub.y - r + depth, width: (r - depth) * 2, height: (r - depth) * 2)
        context.stroke(Path(ellipseIn: ring), with: .color(.ink.opacity(strength)), lineWidth: 0.7)
      }
      let from = Int((-reach / step + place).rounded(.down)), to = Int((reach / step + place).rounded(.up))
      for k in from...to {
        let a = (CGFloat(k) - place) * step
        let index = ((k % count) + count) % count
        let real = loops || (0..<count).contains(k)
        if real, let level = marks[index] {
          var c = context
          let at = point(a, 20)
          c.translateBy(x: at.x, y: at.y)
          c.rotate(by: .radians(a))
          c.draw(
            Text(level).font(.custom("HiraMinProN-W6", fixedSize: 10.5)).foregroundStyle(Color.ink.opacity(0.8)),
            at: .zero)
        } else {
          var line = Path()
          line.move(to: point(a, 13))
          line.addLine(to: point(a, 18))
          context.stroke(line, with: .color(.ink.opacity(real ? 0.34 : 0.12)), lineWidth: 0.8)
        }
      }
      // The mark: a small wedge pointing at the book on top.
      var mark = Path()
      mark.move(to: CGPoint(x: hub.x, y: 12.5))
      mark.addLine(to: CGPoint(x: hub.x - 4, y: 19))
      mark.addLine(to: CGPoint(x: hub.x + 4, y: 19))
      mark.closeSubpath()
      context.fill(mark, with: .color(.shu))
    }
  }
}

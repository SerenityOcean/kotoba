import SwiftUI
import UIKit

/// How the app feels in the hand: presses that give, small haptics, things that arrive instead of
/// popping in, and paper with a grain. Everything here respects Reduce Motion.

// MARK: Press

/// A button that gives a little under the finger, like pressing on paper.
struct PressStyle: ButtonStyle {
  @Environment(\.isEnabled) var enabled
  @Environment(\.accessibilityReduceMotion) var still
  var depth: CGFloat = 0.97
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(configuration.isPressed && !still ? depth : 1)
      .opacity(enabled ? (configuration.isPressed ? 0.82 : 1) : 0.4)
      .brightness(configuration.isPressed ? -0.015 : 0)
      .animation(
        configuration.isPressed
          ? .spring(response: 0.18, dampingFraction: 0.9) : .spring(response: 0.42, dampingFraction: 0.62),
        value: configuration.isPressed)
  }
}
extension ButtonStyle where Self == PressStyle {
  static var press: PressStyle { PressStyle() }
  /// For big cards: a deeper press.
  static var pressDeep: PressStyle { PressStyle(depth: 0.955) }
}

// MARK: Haptics

/// Imperative haptics for places where no SwiftUI value changes (a submit, a wrong answer).
@MainActor enum Haptic {
  private static let light = UIImpactFeedbackGenerator(style: .light)
  private static let soft = UIImpactFeedbackGenerator(style: .soft)
  private static let notice = UINotificationFeedbackGenerator()
  private static let pick = UISelectionFeedbackGenerator()
  private static let click = UIImpactFeedbackGenerator(style: .rigid)
  /// One tooth of the wheel going by; `strong` where a new level begins.
  static func tooth(strong: Bool) {
    click.impactOccurred(intensity: strong ? 0.95 : 0.5)
    click.prepare()
  }
  /// The wheel dropping into place.
  static func settle() { soft.impactOccurred(intensity: 0.9) }
  static func tap() { light.impactOccurred(intensity: 0.7) }
  static func press() { soft.impactOccurred() }
  static func select() { pick.selectionChanged() }
  static func success() { notice.notificationOccurred(.success) }
  static func warning() { notice.notificationOccurred(.warning) }
  static func error() { notice.notificationOccurred(.error) }
}

// MARK: Arrival

/// Content that rises a few points and fades in when it first appears; later rows wait a beat.
struct Arrive: ViewModifier {
  var index: Int
  @State private var shown = false
  @Environment(\.accessibilityReduceMotion) var still
  func body(content: Content) -> some View {
    content
      .opacity(shown || still ? 1 : 0)
      .offset(y: shown || still ? 0 : 10)
      .onAppear {
        guard !shown else { return }
        withAnimation(.spring(response: 0.5, dampingFraction: 0.86).delay(Double(min(index, 8)) * 0.04)) {
          shown = true
        }
      }
  }
}
extension View {
  func arrive(_ index: Int = 0) -> some View { modifier(Arrive(index: index)) }
}

/// A short side-to-side shake, for a wrong answer.
struct Shake: GeometryEffect {
  var amount: CGFloat = 7
  var animatableData: CGFloat
  func effectValue(size: CGSize) -> ProjectionTransform {
    ProjectionTransform(CGAffineTransform(translationX: amount * sin(animatableData * .pi * 4), y: 0))
  }
}

// MARK: Loading

/// Placeholder lines in the shape of what is coming, with a slow sheen; instead of a spinner.
struct Skeleton: View {
  var rows = 4
  var lines = 2
  @State private var phase: CGFloat = -1
  @Environment(\.accessibilityReduceMotion) var still
  var body: some View {
    VStack(alignment: .leading, spacing: 26) {
      ForEach(0..<rows, id: \.self) { r in
        VStack(alignment: .leading, spacing: 10) {
          bar(width: r % 2 == 0 ? 0.46 : 0.6, height: 17)
          ForEach(0..<lines, id: \.self) { l in
            bar(width: l == lines - 1 ? 0.7 : 0.94, height: 10)
          }
        }
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .mask {
      LinearGradient(
        colors: [.black.opacity(0.55), .black, .black.opacity(0.55)],
        startPoint: UnitPoint(x: phase, y: 0.5), endPoint: UnitPoint(x: phase + 1, y: 0.5))
    }
    .onAppear {
      guard !still else { return }
      withAnimation(.easeInOut(duration: 1.3).repeatForever(autoreverses: false)) { phase = 1 }
    }
    .accessibilityElement().accessibilityLabel("正在加载")
  }
  func bar(width: CGFloat, height: CGFloat) -> some View {
    GeometryReader { g in
      Capsule().fill(Color.ink.opacity(0.07)).frame(width: g.size.width * width)
    }.frame(height: height)
  }
}

// MARK: Grain

/// A fine paper grain, drawn once and tiled. Light enough to feel rather than see.
enum Grain {
  @MainActor static let image: UIImage = {
    let side = 160
    let renderer = UIGraphicsImageRenderer(size: CGSize(width: side, height: side))
    return renderer.image { ctx in
      var seed: UInt32 = 0x9E37_79B9
      func next() -> CGFloat {
        seed ^= seed << 13
        seed ^= seed >> 17
        seed ^= seed << 5
        return CGFloat(seed % 10_000) / 10_000
      }
      for _ in 0..<5200 {
        let x = next() * CGFloat(side)
        let y = next() * CGFloat(side)
        let dark = next() > 0.5
        let a = 0.05 + next() * 0.11
        UIColor(white: dark ? 0 : 1, alpha: a).setFill()
        let s = 0.6 + next() * 0.9
        ctx.fill(CGRect(x: x, y: y, width: s, height: s))
      }
      // A few longer fibres, as in washi.
      for _ in 0..<26 {
        let x = next() * CGFloat(side)
        let y = next() * CGFloat(side)
        let p = UIBezierPath()
        p.move(to: CGPoint(x: x, y: y))
        p.addQuadCurve(
          to: CGPoint(x: x + (next() - 0.5) * 40, y: y + (next() - 0.5) * 22),
          controlPoint: CGPoint(x: x + (next() - 0.5) * 30, y: y + (next() - 0.5) * 30))
        UIColor(white: 0.35, alpha: 0.05 + next() * 0.05).setStroke()
        p.lineWidth = 0.5
        p.stroke()
      }
    }
  }()
}
struct GrainLayer: View {
  var opacity: Double = 1
  @Environment(\.colorScheme) var scheme
  var body: some View {
    Image(uiImage: Grain.image).resizable(resizingMode: .tile)
      .opacity((scheme == .dark ? 0.22 : 0.3) * opacity)
      .blendMode(scheme == .dark ? .plusLighter : .multiply)
      .allowsHitTesting(false).accessibilityHidden(true)
  }
}

/// While the app checks who is signed in: the fox and the name, breathing slowly.
struct Splash: View {
  @State private var breathe = false
  @Environment(\.accessibilityReduceMotion) var still
  var body: some View {
    VStack(spacing: 16) {
      Fox(size: 76)
      Text("可特巴").font(.song(26)).tracking(9)
    }
    .opacity(breathe ? 1 : 0.55)
    .frame(maxWidth: .infinity, maxHeight: .infinity).paper()
    .onAppear {
      guard !still else { return }
      withAnimation(.easeInOut(duration: 1.1).repeatForever()) { breathe = true }
    }
    .accessibilityElement().accessibilityLabel("正在打开")
  }
}

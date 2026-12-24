import AVFoundation
import SwiftUI

extension UIColor {
  convenience init(hex: Int) {
    self.init(
      red: CGFloat(hex >> 16) / 255, green: CGFloat(hex >> 8 & 255) / 255,
      blue: CGFloat(hex & 255) / 255, alpha: 1)
  }
}
extension Color {
  static func pair(_ light: Int, _ dark: Int) -> Color {
    Color(
      uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) }
    )
  }
  static let paper = pair(0xf6f1e7, 0x1a2130), kami = pair(0xfffdf8, 0x222b3c),
    ink = pair(0x2a2723, 0xece6da), muted = pair(0x686259, 0xa3abb8), ai = pair(0x26456e, 0x9db5d9),
    shu = pair(0xae4029, 0xe07a5f), rule = pair(0xe4dbca, 0x323c50),
    hairline = pair(0xebe3d4, 0x2c3547),
    /// The deep card the prototype uses for "continue" on 今日.
    yoru = pair(0x24304a, 0x2b3854), yoruInk = pair(0xf4eee2, 0xf1ece2)
}
/// Songti SC is a system font asset that iOS downloads on first use. Until it arrives,
/// Chinese headings fall back to Hiragino Mincho so the page never switches to a sans face.
@MainActor @Observable final class Serif {
  static let shared = Serif()
  nonisolated static let name = "STSongti-SC-Regular"
  var ready = UIFont(name: Serif.name, size: 12) != nil
  func load() {
    guard !ready else { return }
    Self.download()
  }
  /// CoreText calls back on its own queue, so this stays off the main actor.
  nonisolated static func download() {
    let descriptor = UIFontDescriptor(fontAttributes: [.name: name])
    CTFontDescriptorMatchFontDescriptorsWithProgressHandler([descriptor] as CFArray, nil) {
      @Sendable state, _ in
      if state == .didFinish {
        Task { @MainActor in Serif.shared.ready = UIFont(name: Serif.name, size: 12) != nil }
      }
      return true
    }
  }
}
extension Font {
  /// Japanese text: kana and kanji keep their Japanese forms.
  static func mincho(_ size: CGFloat = 18) -> Font {
    .custom("HiraMinProN-W3", size: size, relativeTo: .body)
  }
  /// Chinese headings and UI words in a serif face (宋体), as in the prototype.
  @MainActor static func song(_ size: CGFloat = 18, relativeTo style: Font.TextStyle = .body) -> Font {
    .custom(Serif.shared.ready ? Serif.name : "HiraMinProN-W3", size: size, relativeTo: style)
  }
}
struct Fox: View {
  var size: CGFloat = 84
  var body: some View {
    ZStack {
      Image("logo-fox").renderingMode(.template).resizable().foregroundStyle(Color.ink)
      Image("logo-leaf").renderingMode(.template).resizable().foregroundStyle(Color.shu)
    }.frame(width: size, height: size).accessibilityHidden(true)
  }
}
/// A small vermilion seal. Used sparingly: one per screen at most.
struct Seal: View {
  let title: String
  var size: CGFloat = 40
  init(_ title: String, size: CGFloat = 40) {
    self.title = title
    self.size = size
  }
  var body: some View {
    Text(title).font(.mincho(size * 0.48)).foregroundStyle(Color.pair(0xfffdf8, 0xfffdf8))
      .frame(width: size, height: size)
      .background(Color.shu, in: .rect(cornerRadius: size * 0.2))
  }
}
/// A boxed tag, like 「N2 読解」 on the exam cards.
struct Mark: View {
  var text: String
  var level = false
  var body: some View {
    Text(text).font(.mincho(11.5)).tracking(0.8).lineLimit(1).padding(.horizontal, 6)
      .padding(.vertical, 2.5).overlay(Rectangle().stroke(lineWidth: 0.8))
      .foregroundStyle(level ? Color.shu : Color.ink.opacity(0.75))
  }
}
/// The paper the reader picked in 我的 (or the season's, if 随四季换纸 is on).
struct PaperChoice {
  static func current(_ paper: Int, _ season: Bool) -> PaperKind {
    if season {
      switch Calendar.current.component(.month, from: .now) {
      case 3...5: return .sakura
      case 6...8: return .seigaiha
      case 9...11: return .momiji
      default: return .yukiyo
      }
    }
    return PaperKind(rawValue: paper) ?? .washi
  }
  /// Same colours as the web's :root[data-paper=…]; at night the light papers sit on night ink.
  static let colors: [PaperKind: Color] = [
    .washi: .paper, .sakura: .pair(0xe5eddc, 0x1a2130), .seigaiha: .pair(0xe8eef2, 0x1a2130),
    .momiji: .pair(0xf5eee2, 0x1a2130), .yukiyo: .pair(0x1c2433, 0x1c2433),
  ]
}
/// The page colour, for anything that must sit flush on the paper.
struct PaperFill: View {
  @AppStorage("paper") var paper = 0
  @AppStorage("season") var season = false
  var body: some View { PaperChoice.colors[PaperChoice.current(paper, season)] ?? .paper }
}
struct Paper: ViewModifier {
  @AppStorage("paper") var paper = 0
  @AppStorage("season") var season = false
  func body(content: Content) -> some View {
    let kind = PaperChoice.current(paper, season)
    content.scrollContentBackground(.hidden).background {
      ZStack {
        PaperFill()
        GrainLayer(opacity: kind == .yukiyo ? 0.6 : 1)
        if kind == .washi {
          // Three long, barely-there brush lines, as on the prototype's endpaper.
          Canvas { context, size in
            let w = size.width
            for (y, lift) in [(0.22, -23.0), (0.55, 34.0), (0.89, -16.0)] {
              let top = size.height * y
              var p = Path()
              p.move(to: CGPoint(x: -10, y: top))
              p.addQuadCurve(
                to: CGPoint(x: w + 10, y: top - lift * 0.05),
                control: CGPoint(x: w * 0.4, y: top + lift))
              context.stroke(p, with: .color(.hairline), lineWidth: 0.9)
            }
          }
        } else {
          PaperPattern(kind: kind)
        }
      }
      .ignoresSafeArea()
    }.foregroundStyle(Color.ink)
  }
}
extension View {
  func paper() -> some View { modifier(Paper()) }
  /// A sheet of white paper with a hairline edge and a soft drop.
  func panel(_ padding: CGFloat = 18) -> some View {
    self.padding(padding).frame(maxWidth: .infinity, alignment: .leading).background(
      Color.kami, in: .rect(cornerRadius: 16, style: .continuous)
    ).overlay(
      RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(
        LinearGradient(
          colors: [Color.white.opacity(0.7), Color.hairline], startPoint: .top, endPoint: .bottom),
        lineWidth: 0.7)
    )
      .shadow(color: Color(red: 0.3, green: 0.22, blue: 0.06).opacity(0.045), radius: 1, y: 1)
      .shadow(color: Color(red: 0.3, green: 0.22, blue: 0.06).opacity(0.10), radius: 14, y: 10)
  }
  /// The deep indigo card used for the one thing to continue on a page.
  /// In a list the row cuts a wide shadow off along its edge, so there it stays close.
  func hero(listed: Bool = false) -> some View {
    padding(20).frame(maxWidth: .infinity, alignment: .leading)
      .background {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        ZStack {
          Color.yoru
          // Light from the top left, a little indigo depth at the bottom right.
          LinearGradient(
            colors: [.white.opacity(0.09), .clear, .black.opacity(0.18)],
            startPoint: .topLeading, endPoint: .bottomTrailing)
          RadialGradient(
            colors: [Color.shu.opacity(0.16), .clear], center: .bottomTrailing, startRadius: 4,
            endRadius: 220)
          Image(uiImage: Grain.image).resizable(resizingMode: .tile).blendMode(.plusLighter)
            .opacity(0.16)
        }
        .clipShape(shape)
        .overlay(
          shape.strokeBorder(
            LinearGradient(
              colors: [.white.opacity(0.22), .white.opacity(0.03)], startPoint: .top,
              endPoint: .bottom), lineWidth: 0.8))
      }
      .foregroundStyle(Color.yoruInk)
      .shadow(color: Color(red: 0.08, green: 0.1, blue: 0.2).opacity(0.10), radius: 2, y: 1)
      .shadow(color: Color(red: 0.08, green: 0.1, blue: 0.2).opacity(listed ? 0.2 : 0.22), radius: listed ? 7 : 22, y: listed ? 5 : 14)
  }
  /// Primary action: an ink capsule.
  func actionLabel() -> some View {
    font(.system(size: 16, weight: .semibold)).tracking(1.5)
      .frame(maxWidth: .infinity, minHeight: 52)
      .background {
        ZStack {
          Color.ink
          LinearGradient(colors: [.white.opacity(0.12), .clear], startPoint: .top, endPoint: .center)
        }.clipShape(.capsule)
      }
      .foregroundStyle(Color.paper)
      .shadow(color: Color.ink.opacity(0.18), radius: 10, y: 6)
  }
  /// Secondary pill: hairline when off, ink when on.
  func chip(_ on: Bool = false) -> some View {
    font(.subheadline).lineLimit(1).padding(.horizontal, 14).padding(.vertical, 8)
      .background(on ? Color.ink : Color.kami.opacity(0.7), in: Capsule())
      .overlay(Capsule().stroke(on ? Color.clear : Color.rule, lineWidth: 0.7))
      .foregroundStyle(on ? Color.paper : Color.ink)
  }
  func message(_ value: Binding<String>) -> some View {
    alert(
      value.wrappedValue,
      isPresented: Binding(
        get: { !value.wrappedValue.isEmpty }, set: { if !$0 { value.wrappedValue = "" } })
    ) { Button("好") { value.wrappedValue = "" } }
  }
}
struct Ribbon<Content: View>: View {
  @ViewBuilder var content: Content
  var body: some View {
    ScrollView(.horizontal) { HStack(spacing: 8) { content }.padding(.vertical, 3) }
      .scrollIndicators(.hidden).buttonStyle(.plain)
  }
}
/// Text filters with an ink underline, used instead of segmented controls.
struct Tabs: View {
  let items: [String]
  var counts: [Int?] = []
  @Binding var selection: Int
  var size: CGFloat = 16
  @Namespace private var line
  var body: some View {
    ScrollViewReader { proxy in
      ScrollView(.horizontal) {
        HStack(spacing: 22) {
          ForEach(items.indices, id: \.self) { i in
            let on = i == selection
            Button {
              guard i != selection else { return }
              withAnimation(.spring(response: 0.34, dampingFraction: 0.82)) {
                selection = i
                proxy.scrollTo(i, anchor: .center)
              }
            } label: {
              HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(items[i]).font(.song(size))
                if counts.indices.contains(i), let n = counts[i] {
                  Text("\(n)").font(.system(size: size * 0.78)).monospacedDigit()
                    .contentTransition(.numericText(value: Double(n)))
                    .opacity(on ? 0.7 : 0.85)
                }
              }
              .foregroundStyle(on ? Color.ink : Color.muted)
              .padding(.vertical, 9)
              .overlay(alignment: .bottom) {
                if on {
                  Capsule().fill(Color.ink).frame(height: 1.6)
                    .matchedGeometryEffect(id: "line", in: line)
                }
              }
              .contentShape(Rectangle())
            }.buttonStyle(.press).id(i).accessibilityAddTraits(on ? .isSelected : [])
          }
        }.padding(.horizontal, 1)
          .animation(.smooth(duration: 0.3), value: counts.compactMap { $0 })
      }.scrollIndicators(.hidden)
    }.sensoryFeedback(.selection, trigger: selection)
  }
}
/// A quiet search field on paper.
struct SearchField: View {
  let hint: String
  @Binding var text: String
  @State private var focus = false
  var body: some View {
    HStack(spacing: 8) {
      Image(systemName: "magnifyingglass").foregroundStyle(Color.muted)
      WordField(text: $text, focus: $focus, hint: hint, serif: false, size: 15, height: 40) {
        focus = false
      }
      if !text.isEmpty {
        Button {
          text = ""
        } label: {
          Image(systemName: "xmark.circle.fill").foregroundStyle(Color.muted)
        }.buttonStyle(.plain).accessibilityLabel("清空")
      }
    }.font(.subheadline).padding(.horizontal, 14).frame(minHeight: 42)
      .background(Color.kami.opacity(0.75), in: .capsule)
      .overlay(Capsule().stroke(Color.rule, lineWidth: 0.6))
  }
}
/// A thin progress line, as under the prototype's book jackets.
struct Meter: View {
  var value: Double
  var width: CGFloat? = 60
  var tint = Color.ink
  var body: some View {
    GeometryReader { g in
      ZStack(alignment: .leading) {
        Capsule().fill(tint.opacity(0.16))
        Capsule().fill(tint).frame(width: max(0, min(1, value)) * g.size.width)
      }.animation(.spring(response: 0.6, dampingFraction: 0.85), value: value)
    }.frame(width: width, height: 2.5).accessibilityValue("\(Int(value * 100))%")
  }
}
/// Section heading: serif, a little letter-spacing, an optional muted note.
struct Heading: View {
  var title: String
  var note: String
  init(_ title: String, _ note: String = "") {
    self.title = title
    self.note = note
  }
  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 10) {
      Text(title).font(.song(21, relativeTo: .title3)).tracking(1.2)
      if !note.isEmpty { Text(note).font(.caption).foregroundStyle(Color.muted) }
      Spacer(minLength: 0)
    }.padding(.top, 14)
  }
}
/// A row on paper separated by a hairline, used instead of boxed cards for lists.
struct Hairline: View {
  var body: some View { Rectangle().fill(Color.hairline).frame(height: 0.75) }
}
@MainActor final class Voice {
  static let shared = Voice()
  let synth = AVSpeechSynthesizer()
  var audio: AVAudioPlayer?
  lazy var japanese = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("ja") }
    .max { $0.quality.rawValue < $1.quality.rawValue }
  /// A tap on a speaker is heard even with the ring switch off; what plays by itself stays quiet.
  private func route(_ asked: Bool) {
    try? AVAudioSession.sharedInstance().setCategory(asked ? .playback : .ambient, options: .mixWithOthers)
  }
  func speak(_ text: String, asked: Bool = true) {
    synth.stopSpeaking(at: .immediate)
    route(asked)
    let u = AVSpeechUtterance(string: text.plain)
    u.voice = japanese
    u.rate = 0.44
    synth.speak(u)
  }
  func play(_ path: String, asked: Bool = true) async throws {
    let data = try await api.send(path)
    route(asked)
    audio = try AVAudioPlayer(data: data)
    audio?.play()
  }
}
struct Speak: View {
  let text: String
  var body: some View {
    if Voice.shared.japanese != nil {
      Button {
        Voice.shared.speak(text)
      } label: {
        Image(systemName: "speaker.wave.2").frame(width: 40, height: 40)
      }.buttonStyle(.plain).foregroundStyle(Color.ai).accessibilityLabel("朗读")
    }
  }
}

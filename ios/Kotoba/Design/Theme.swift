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
  static let paper = pair(0xf6f1e7, 0x1c2433), kami = pair(0xfffdf8, 0x232d40),
    ink = pair(0x2a2723, 0xe8e3d8), muted = pair(0x6e6862, 0xa7afbd), ai = pair(0x26456e, 0x8eaad4),
    shu = pair(0xb4472e, 0xe07a5f), rule = pair(0xe4dccd, 0x36415a)
}
extension Font {
  static func mincho(_ size: CGFloat = 18) -> Font {
    .custom("HiraMinProN-W3", size: size, relativeTo: .body)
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
struct Seal: View {
  let title: String
  init(_ title: String) { self.title = title }
  var body: some View {
    Text(title).font(.mincho(21)).foregroundStyle(.white).frame(minWidth: 44, minHeight: 44)
      .background(Color.shu, in: .rect(cornerRadius: 10)).overlay(
        RoundedRectangle(cornerRadius: 8).stroke(.white.opacity(0.6)).padding(3))
  }
}
struct Mark: View {
  var text: String
  var level = false
  var body: some View {
    Text(text).font(.caption).padding(.horizontal, 6).padding(.vertical, 3).overlay(
      RoundedRectangle(cornerRadius: 4).stroke(lineWidth: 0.7)
    ).foregroundStyle(level ? Color.shu : Color.muted).rotationEffect(.degrees(level ? -5 : 0))
  }
}
struct Paper: ViewModifier {
  @AppStorage("paper") var paper = 0
  @AppStorage("season") var season = false
  @Environment(\.colorScheme) var scheme
  var index: Int { season ? Calendar.current.component(.month, from: .now) % 12 / 3 : paper }
  func body(content: Content) -> some View {
    let colors = [
      Color.paper, Color.pair(0xe5eddc, 0x1c2433), Color.pair(0xe8eef2, 0x1c2433),
      Color.pair(0xf5eee2, 0x1c2433),
    ]
    content.scrollContentBackground(.hidden).background {
      ZStack {
        colors.indices.contains(index) ? colors[index] : Color.paper
        Canvas { context, size in
          for i in 0..<4 {
            let y = size.height * CGFloat(i + 1) / 5
            var p = Path()
            p.move(to: CGPoint(x: 0, y: y))
            p.addCurve(
              to: CGPoint(x: size.width, y: y - 8), control1: CGPoint(x: 112, y: y - 19),
              control2: CGPoint(x: 196, y: y + 15))
            context.stroke(p, with: .color(.rule.opacity(0.55)), lineWidth: 0.7)
          }
          if scheme == .dark {
            for i in 0..<40 {
              let x = CGFloat(i * 137 % 397) / 397 * size.width
              let y = CGFloat(i * 173 % 809) / 809 * size.height
              context.fill(
                Path(ellipseIn: CGRect(x: x, y: y, width: 2, height: 2)),
                with: .color(.white.opacity(0.15)))
            }
          }
        }
      }
      .ignoresSafeArea()
    }.foregroundStyle(Color.ink)
  }
}
extension View {
  func paper() -> some View { modifier(Paper()) }
  func panel() -> some View {
    padding(16).frame(maxWidth: .infinity, alignment: .leading).background(
      Color.kami, in: .rect(cornerRadius: 16)
    ).overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.rule, lineWidth: 0.7)).shadow(
      color: .black.opacity(0.035), radius: 6, y: 3)
  }
  func actionLabel() -> some View {
    font(.headline).frame(maxWidth: .infinity, minHeight: 49).background(
      Color.ai, in: .rect(cornerRadius: 15)
    ).foregroundStyle(Color.kami)
  }
  func chip(_ on: Bool = false) -> some View {
    font(.subheadline).padding(.horizontal, 13).padding(.vertical, 9).background(
      on ? Color.ai : Color.ink.opacity(0.06), in: Capsule()
    ).foregroundStyle(on ? Color.kami : Color.ink)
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
struct Heading: View {
  var title: String
  var note: String
  init(_ title: String, _ note: String = "") {
    self.title = title
    self.note = note
  }
  var body: some View {
    HStack(alignment: .firstTextBaseline) {
      Text(title).font(.mincho(21))
      Text(note).font(.caption).foregroundStyle(Color.muted)
      Spacer()
    }.padding(.top, 6)
  }
}
@MainActor final class Voice {
  static let shared = Voice()
  let synth = AVSpeechSynthesizer()
  var audio: AVAudioPlayer?
  lazy var japanese = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.hasPrefix("ja") }
    .max { $0.quality.rawValue < $1.quality.rawValue }
  func speak(_ text: String) {
    synth.stopSpeaking(at: .immediate)
    let u = AVSpeechUtterance(string: text.plain)
    u.voice = japanese
    u.rate = 0.44
    synth.speak(u)
  }
  func play(_ path: String) async throws {
    audio = try AVAudioPlayer(data: await api.send(path))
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

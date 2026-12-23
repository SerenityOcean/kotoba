import AVFoundation
import SwiftUI

private final class AnswerField: UITextField {
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      Task { @MainActor [weak self] in
        if self?.window != nil { self?.becomeFirstResponder() }
      }
    }
  }
}
struct KanaInput: UIViewRepresentable {
  @Binding var value: String
  let hint: String
  let sound: Bool
  let submit: () -> Void
  func makeCoordinator() -> Coordinator { Coordinator(self) }
  func makeUIView(context: Context) -> UITextField {
    let field = AnswerField()
    field.textAlignment = .center
    field.borderStyle = .none
    field.adjustsFontForContentSizeCategory = true
    field.font = UIFont.preferredFont(forTextStyle: .title3)
    field.returnKeyType = .done
    field.autocorrectionType = .no
    field.autocapitalizationType = .none
    field.delegate = context.coordinator
    field.addTarget(context.coordinator, action: #selector(Coordinator.edit), for: .editingChanged)
    field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    return field
  }
  func updateUIView(_ v: UITextField, context: Context) {
    context.coordinator.parent = self
    v.placeholder = hint
    if v.markedTextRange == nil && v.text != value { v.text = value }
  }
  @MainActor class Coordinator: NSObject, UITextFieldDelegate {
    var parent: KanaInput
    init(_ p: KanaInput) { parent = p }
    @objc func edit(_ field: UITextField) {
      guard field.markedTextRange == nil else { return }
      let s = Kana.convert(field.text ?? "", final: false)
      if s != field.text { field.text = s }
      parent.value = s
      if parent.sound { AudioServicesPlaySystemSound(1104) }
    }
    func textFieldShouldReturn(_ t: UITextField) -> Bool {
      // A Chinese keyboard holds the letters as unfinished text: Return finishes it and answers.
      if t.markedTextRange != nil {
        t.unmarkText()
        edit(t)
      }
      parent.submit()
      return false
    }
  }
}
struct Review: View {
  @Environment(AppState.self) var state
  @Environment(\.dismiss) var dismiss
  @AppStorage("type") var typing = true
  @AppStorage("sound") var sound = false
  let deck: Deck?
  @State var queue = [Card]()
  @State var failed = Set<Int>()
  @State var total = 0
  @State var count = 0
  @State var revealed = false
  @State var wrong = false
  @State var attempt = ""
  @State var input = ""
  @State var busy = false
  @State var loading = true
  @State var message = ""
  @State var extra = 0
  @State var missing = false
  @State var empty = false
  @State var shake: CGFloat = 0
  func reset() {
    revealed = false
    wrong = false
    input = ""
    attempt = ""
  }
  func load() async {
    loading = true
    defer { loading = false }
    do {
      let path =
        "cards/due?" + zone + (deck.map { "&deckId=\($0.id)" } ?? "") + "&extraNew=\(extra)"
      queue = try await api.get(path)
      total += queue.count
      if extra > 0 && queue.isEmpty {
        empty = true
        message = "没有新卡了"
      }
    } catch { message = error.localizedDescription }
  }
  func fill(_ c: Card) async {
    guard c.readingMissing, typing, state.user?.demo != true else { return }
    struct Result: Decodable {
      struct Row: Decodable {
        var id: Int
        var reading: String
      }
      var readings: [Row]
    }
    missing = true
    defer { missing = false }
    if let r: Result = try? await api.get("cards/readings/fill-cards", "POST", ["ids": [c.id]]),
      let row = r.readings.first, queue.first?.id == row.id
    {
      queue[0].reading = row.reading
    }
  }
  func rate(_ rating: String) {
    guard let c = queue.first, !busy else { return }
    rating == "AGAIN" ? Haptic.warning() : Haptic.tap()
    busy = true
    Task {
      defer { busy = false }
      do {
        if state.user?.demo != true && !(rating == "AGAIN" && failed.contains(c.id)) {
          try await api.send("cards/\(c.id)/review", "POST", ["rating": rating])
        }
        withAnimation(.spring(response: 0.45, dampingFraction: 0.86)) {
          queue.removeFirst()
          if rating == "AGAIN" {
            failed.insert(c.id)
            queue.insert(c, at: min(5, queue.count))
          } else {
            count += 1
          }
          reset()
        }
        if queue.isEmpty { await state.refresh() }
      } catch { message = error.localizedDescription }
    }
  }
  func answer(_ c: Card) {
    let s = Kana.convert(input.trim)
    if Kana.correct(s, c.reading ?? "") {
      if wrong {
        rate("AGAIN")
      } else {
        attempt = s
        Haptic.success()
        withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) { revealed = true }
        play(c, asked: false)
      }
    } else {
      attempt = s
      Haptic.error()
      withAnimation(.linear(duration: 0.42)) { shake += 1 }
      withAnimation(.smooth(duration: 0.25)) { wrong = true }
      input = ""
    }
  }
  func play(_ c: Card, _ kind: String = "word", asked: Bool = true) {
    if kind == "word" && !c.wordAudio {
      Voice.shared.speak(c.reading ?? c.front, asked: asked)
      return
    }
    Task {
      do { try await Voice.shared.play("cards/\(c.id)/audio/" + kind, asked: asked) } catch {
        message = error.localizedDescription
      }
    }
  }
  var body: some View {
    VStack(spacing: 14) {
      HStack {
        Button {
          dismiss()
        } label: {
          Image(systemName: "xmark").frame(width: 40, height: 40)
        }.buttonStyle(.glass).accessibilityLabel("退出复习")
        Spacer()
        Tabs(
          items: ["打字", "翻卡"], selection: Binding(get: { typing ? 0 : 1 }, set: { typing = $0 == 0 }),
          size: 15
        ).frame(width: 118).disabled(wrong || revealed).opacity(wrong || revealed ? 0.5 : 1)
        Spacer()
        Button {
          sound.toggle()
        } label: {
          Image(systemName: sound ? "speaker.wave.2" : "speaker.slash")
        }.accessibilityLabel("打字音效")
      }
      if loading {
        Spacer()
        ProgressView()
        Spacer()
      } else if let c = queue.first {
        HStack {
          Text(deck?.name ?? "全部")
          Text("\(count+1) / \(total)")
          Meter(value: Double(count) / Double(max(1, total)), width: nil)
          if failed.contains(c.id) { Text("再考一次").foregroundStyle(Color.shu) }
        }.font(.caption)
        ScrollView {
          VStack(spacing: 18) {
            Text(c.front.plain).font(.mincho(46)).multilineTextAlignment(.center).padding(.top, 26)
            if revealed || wrong {
              if wrong && !attempt.isEmpty {
                let indexes = Kana.mistakes(attempt, c.reading ?? "")
                HStack(spacing: 0) {
                  ForEach(Array(attempt.enumerated()), id: \.offset) { i, ch in
                    Text(String(ch)).foregroundStyle(indexes.contains(i) ? Color.shu : Color.muted)
                      .strikethrough()
                  }
                }
              }
              HStack {
                Text((c.reading ?? "") + (typing && revealed ? " ✓" : "")).font(.mincho(24))
                Button {
                  play(c)
                } label: {
                  Image(systemName: "speaker.wave.2")
                }
              }
              .foregroundStyle(Color.ai)
              Rectangle().fill(Color.rule).frame(width: 60, height: 0.75)
              RubyText(text: c.back ?? "（无背面）", size: 19)
              if c.sentenceAudio { Button("听例句") { play(c, "sentence") } }
            } else if typing && c.reading == nil {
              Text(missing ? "正在查这张的读音…" : "这张不考读音，翻卡就好").font(.footnote)
            }
          }.frame(maxWidth: .infinity).padding(.bottom, 26).panel(22)
            .modifier(Shake(animatableData: shake))
            .id(c.id)
            .transition(
              .asymmetric(
                insertion: .move(edge: .trailing).combined(with: .opacity),
                removal: .move(edge: .leading).combined(with: .opacity))
            )
            .padding(.vertical, 6)
        }.scrollClipDisabled()
        if revealed {
          HStack {
            ForEach(["忘了", "一般", "记住了"], id: \.self) { s in
              Button {
                rate(s == "忘了" ? "AGAIN" : s == "一般" ? "HARD" : "GOOD")
              } label: {
                Text(s).font(.song(17)).frame(maxWidth: .infinity, minHeight: 52).background(
                  s == "记住了" ? Color.ink : Color.kami, in: .capsule
                ).overlay(Capsule().stroke(s == "记住了" ? Color.clear : Color.rule, lineWidth: 0.7))
                  .foregroundStyle(s == "记住了" ? Color.paper : s == "忘了" ? Color.shu : Color.ink)
              }.buttonStyle(.press)
            }
          }.transition(.move(edge: .bottom).combined(with: .opacity))
        } else if typing && c.reading != nil {
          KanaInput(value: $input, hint: wrong ? "照着答案再打一遍" : "输入读音", sound: sound) { answer(c) }
            .frame(minHeight: 54).fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 16).background(Color.kami, in: .capsule)
            .overlay(Capsule().stroke(wrong ? Color.shu.opacity(0.6) : Color.rule, lineWidth: 0.8))
          HStack {
            Text(wrong ? "打对之后这张记为「忘了」" : "罗马字会自动变成假名").font(.caption)
            Spacer()
            if !wrong {
              Button {
                input = ""
                answer(c)
              } label: {
                Text("不会").frame(minWidth: 60, minHeight: 44).contentShape(Rectangle())
              }
            }
            Button {
              answer(c)
            } label: {
              Text("提交").frame(minWidth: 60, minHeight: 44).contentShape(Rectangle())
            }.disabled(input.isEmpty)
          }
        } else {
          Button {
            Haptic.press()
            withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) { revealed = true }
          } label: {
            Text("显示答案").actionLabel()
          }.buttonStyle(.press).disabled(missing)
        }
      } else {
        Spacer()
        Finished(count: count)
        if (state.stats?.newWaiting ?? 0) > 0 && !empty {
          Button("再来 10 个") {
            extra = 10
            Task { await load() }
          }
        }
        Spacer()
        Button {
          dismiss()
        } label: {
          Text("回卡片").actionLabel()
        }
      }
    }.padding(20).disabled(busy).paper().message($message).task { await load() }.task(
      id: queue.first?.id
    ) { if let c = queue.first { await fill(c) } }.onChange(of: typing) { reset() }
  }
}

/// The end of a session: the fox, and a 済 seal pressed down onto the page.
struct Finished: View {
  let count: Int
  @State private var stamped = false
  @Environment(\.accessibilityReduceMotion) var still
  var body: some View {
    VStack(spacing: 18) {
      ZStack(alignment: .bottomTrailing) {
        Fox(size: 110)
        Seal("済", size: 50).rotationEffect(.degrees(-8))
          .scaleEffect(stamped || still ? 1 : 1.9).opacity(stamped || still ? 0.92 : 0)
          .offset(x: 26, y: 10)
      }
      Text(count > 0 ? "复习完了 \(count) 张" : "今日已清空").font(.mincho(28))
        .opacity(stamped || still ? 1 : 0)
    }.onAppear {
      withAnimation(.spring(response: 0.32, dampingFraction: 0.55).delay(0.25)) { stamped = true }
    }.sensoryFeedback(.success, trigger: stamped) { _, new in new }
  }
}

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
    field.borderStyle = .roundedRect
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
      if t.markedTextRange == nil { parent.submit() }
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
    busy = true
    Task {
      defer { busy = false }
      do {
        if state.user?.demo != true && !(rating == "AGAIN" && failed.contains(c.id)) {
          try await api.send("cards/\(c.id)/review", "POST", ["rating": rating])
        }
        queue.removeFirst()
        if rating == "AGAIN" {
          failed.insert(c.id)
          queue.insert(c, at: min(5, queue.count))
        } else {
          count += 1
        }
        reset()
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
        revealed = true
        play(c)
      }
    } else {
      attempt = s
      wrong = true
      input = ""
    }
  }
  func play(_ c: Card, _ kind: String = "word") {
    if kind == "word" && !c.wordAudio {
      Voice.shared.speak(c.reading ?? c.front)
      return
    }
    Task {
      do { try await Voice.shared.play("cards/\(c.id)/audio/" + kind) } catch {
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
        Picker("模式", selection: $typing) {
          Text("打字").tag(true)
          Text("翻卡").tag(false)
        }.pickerStyle(.segmented).frame(maxWidth: 160).disabled(wrong || revealed)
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
          ProgressView(value: Double(count), total: Double(max(1, total)))
          if failed.contains(c.id) { Text("再考一次").foregroundStyle(Color.shu) }
        }.font(.caption)
        ScrollView {
          VStack(spacing: 18) {
            Text(c.front.plain).font(.mincho(46)).multilineTextAlignment(.center).padding(.top, 50)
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
              Divider().frame(width: 75)
              RubyText(text: c.back ?? "（无背面）", size: 19)
              if c.sentenceAudio { Button("听例句") { play(c, "sentence") } }
            } else if typing && c.reading == nil {
              Text(missing ? "正在查这张的读音…" : "这张不考读音，翻卡就好").font(.footnote)
            }
          }
        }
        if revealed {
          HStack {
            ForEach(["忘了", "一般", "记住了"], id: \.self) { s in
              Button {
                rate(s == "忘了" ? "AGAIN" : s == "一般" ? "HARD" : "GOOD")
              } label: {
                Text(s).frame(maxWidth: .infinity, minHeight: 52).background(
                  s == "记住了" ? Color.ai : Color.kami, in: .rect(cornerRadius: 15)
                ).foregroundStyle(s == "记住了" ? Color.kami : s == "忘了" ? Color.shu : Color.ink)
              }
            }
          }
        } else if typing && c.reading != nil {
          KanaInput(value: $input, hint: wrong ? "照着答案再打一遍" : "输入读音", sound: sound) { answer(c) }
            .frame(minHeight: 54).fixedSize(horizontal: false, vertical: true)
          HStack {
            Text(wrong ? "打对之后这张记为「忘了」" : "罗马字会自动变成假名").font(.caption)
            Spacer()
            if !wrong {
              Button("不会") {
                input = ""
                answer(c)
              }
            }
            Button("提交") { answer(c) }.disabled(input.isEmpty)
          }
        } else {
          Button {
            revealed = true
          } label: {
            Text("显示答案").actionLabel()
          }.disabled(missing)
        }
      } else {
        Spacer()
        Fox(size: 110)
        Text(count > 0 ? "复习完了 \(count) 张" : "今日已清空").font(.mincho(28))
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

import SwiftUI

struct SaveCard: View {
  @Environment(AppState.self) var state
  let front, back: String
  var label = "＋ 存成卡片"
  /// A dictionary word needs one card only; answers from AI may share a front.
  var once = false
  /// The lower button of the card that comes up while reading.
  var small = false
  var didSave: () -> Void = {}
  @State var saved = false
  /// It was there before this page opened: the same words on the button, without the celebration.
  @State var found = false
  @State var saving = false
  @State var message = ""
  var body: some View {
    Button {
      if state.guest {
        state.signing = true
        return
      }
      if saved || found {
        state.tab = 1; state.reading = 1
        return
      }
      guard !saving else { return }
      saving = true
      Task {
        defer { saving = false }
        do {
          try await api.send("cards", "POST", ["front": front, "back": back])
          saved = true
          state.fronts?.insert(front.plain)
          didSave()
          state.changed()
        } catch { message = error.localizedDescription }
      }
    } label: {
      let words =
        state.guest ? "登录后存成卡片" : saved || found ? "✓ 已存成卡片 · 去卡片" : saving ? "存卡片中…" : label
      if small {
        Text(words).font(.system(size: 15, weight: .semibold)).tracking(0.5)
          .frame(maxWidth: .infinity, minHeight: 42).background(Color.ink, in: .capsule)
          .foregroundStyle(Color.paper)
      } else {
        Text(words).actionLabel()
      }
    }.buttonStyle(.press).disabled(saving).message($message)
      .task {
        guard once else { return }
        await state.know()
        if state.fronts?.contains(front.plain) == true { found = true }
      }
      .sensoryFeedback(.success, trigger: saved) { _, new in new }
  }
}
struct EntryDetail: View {
  let entry: Entry
  var search: (String) -> Void
  @State var text = ""
  @State var saved = false
  @State var toast = false
  @State var focus = false
  @Environment(AppState.self) var state
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 14) {
        if let reading = entry.reading {
          Text(reading).font(.mincho(17)).foregroundStyle(Color.muted)
        }
        HStack {
          Text(entry.title).font(.mincho(entry.kind == "word" ? 43 : 27))
          Speak(text: entry.reading ?? entry.title)
        }
        Badges(entry: entry)
        if let more = entry.spellings ?? entry.variants, !more.isEmpty {
          Text("也写作 " + more.joined(separator: "、")).font(.footnote)
        }
        Rectangle().frame(height: 2)
        SaveCard(front: entry.title, back: entry.back, once: true) {
          saved = true
          toast = true
        }
        Heading("意味", entry.senses?.isEmpty == true ? "暂无中文释义，先看英文" : "意思")
        ForEach(Array(entry.definitions.enumerated()), id: \.offset) { i, d in Text("\(i+1)　\(d)") }
        if let en = entry.english, !en.isEmpty, entry.senses?.isEmpty == false {
          DisclosureGroup("英文释义（\(en.count) 条，JMdict）") { Text(en.joined(separator: "\n")) }
        }
        if let usage = entry.usage {
          Heading("使い方", "用法")
          Text(usage.joined(separator: "\n")).font(.mincho()).lineSpacing(7)
        }
        if let connection = entry.connection {
          Heading("接続", "接在什么后面")
          Text(connection.joined(separator: "\n"))
          Heading("解説", "讲解")
          Text(entry.explanation ?? "")
        }
        ForEach(entry.compare ?? [], id: \.self) { c in Text(c.pattern + " · " + c.difference) }
        if !entry.examples.isEmpty { Heading("例文", "例句") }
        ForEach(entry.examples, id: \.self) { ex in
          HStack {
            RubyText(text: ex.ja)
            Speak(text: ex.ja)
          }
          Text(ex.zh).font(.subheadline).foregroundStyle(Color.muted)
          Divider()
        }
        if let note = entry.note {
          Heading("注意")
          Text(note)
        }
        if !entry.forms.isEmpty {
          Heading("活用", "变形")
          ForEach(entry.forms, id: \.0) { label, value in
            HStack {
              Text(label).font(.caption).frame(width: 85, alignment: .leading)
              RubyText(text: value)
            }
          }
        }
        ForEach((entry.related ?? []) + [entry.pair].compactMap { $0 }, id: \.self) { id in
          if let other = Lexicon.entries.first(where: { $0.id == id }) {
            Button("関連　" + other.title) { search(other.title) }
          }
        }
        Heading("もっと", "还想知道")
        Ask(text: entry.title, context: "", prompt: "讲讲别的用法，与近义词的区别。")
        Text(licenseText).font(.caption).foregroundStyle(Color.muted)
      }.padding(22)
    }.safeAreaInset(edge: .bottom) {
      VStack {
        if toast {
          Button("✓ 已存成卡片 · 去卡片") { state.tab = 1; state.reading = 1 }.buttonStyle(.glass).task {
            try? await Task.sleep(for: .seconds(2))
            toast = false
          }
        }
        Dock(text: $text, focus: $focus, hint: "もう一つ引く") {
          if !text.trim.isEmpty { search(text.trim) } else { focus = true }
        }.padding(.horizontal, 16).padding(.bottom, 8)
      }
    }.paper().navigationTitle("辞書").toolbar { if saved { Button("✓ 已存") { state.tab = 1; state.reading = 1 } } }
  }
}
struct Ask: View {
  @Environment(AppState.self) var state
  let text, context: String
  @State var prompt: String
  @State var history = [[String: String]]()
  @State var question = ""
  @State var answer = ""
  @State var errorText = ""
  @State var busy = false
  var body: some View {
    if state.guest {
      SignInLine(text: "登录后可以问 AI")
    } else {
      asking
    }
  }
  var asking: some View {
    VStack(alignment: .leading, spacing: 12) {
      ForEach(history.indices, id: \.self) { i in
        Text(history[i]["question"] ?? "").foregroundStyle(Color.ai)
        Text(history[i]["answer"] ?? "").textSelection(.enabled)
      }
      if busy { Text(answer.isEmpty ? "正在回答…" : answer) }
      if !errorText.isEmpty { Text(errorText).foregroundStyle(Color.shu) }
      HStack {
        TextField("想问什么？", text: $prompt, axis: .vertical)
        Button("问问 AI") {
          question = prompt.trim
          busy = true
        }.disabled(prompt.trim.isEmpty || busy)
      }.panel()
      if let last = history.last, !busy {
        SaveCard(front: text, back: last["answer"] ?? "").id(history.count)
      }
    }.task(id: busy) {
      guard busy else { return }
      answer = ""
      errorText = ""
      do {
        _ = try await api.stream(
          "analyze/ask/stream",
          ["text": text, "question": question, "context": context, "history": history]
        ) { answer = $0 }
        history.append(["question": question, "answer": answer])
        prompt = ""
      } catch { errorText = error.localizedDescription }
      busy = false
    }
  }
}

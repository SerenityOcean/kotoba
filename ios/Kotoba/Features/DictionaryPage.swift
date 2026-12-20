import SwiftUI

@MainActor @Observable final class Lookup {
  var hits = [Hit]()
  var loading = false
  var offline = false
  var filter = "全部"
  var translate = false
  var query = ""
  func find(_ q: String) async {
    query = q
    loading = !q.isEmpty
    offline = false
    filter = "全部"
    hits = []
    translate = Lexicon.chinese(q) && q.count >= 4
    guard !q.isEmpty else { return }
    let (forms, path) = Lexicon.query(q)
    let local = Lexicon.search(q, forms)
    hits = local
    do {
      try await Task.sleep(for: .milliseconds(180))
      let remote: [Hit] = try await api.get(path)
      try Task.checkCancellation()
      hits = Lexicon.merge(local, remote)
    } catch {
      if Task.isCancelled { return }
      offline = true
    }
    loading = false
    if hits.isEmpty && Lexicon.chinese(q) { translate = true }
  }
}
struct Dock: View {
  @Binding var text: String
  var focus: FocusState<Bool>.Binding
  var hint = "ことばを入れて…"
  var submit: () -> Void
  var body: some View {
    HStack {
      Image(systemName: "magnifyingglass").foregroundStyle(Color.muted)
      TextField(hint, text: $text).focused(focus).font(.mincho(20)).submitLabel(.search).onSubmit(
        submit
      ).autocorrectionDisabled().textInputAutocapitalization(.never)
      if !text.isEmpty {
        Button {
          text = ""
          focus.wrappedValue = true
        } label: {
          Image(systemName: "xmark.circle.fill").foregroundStyle(Color.muted)
        }.accessibilityLabel("清空")
      }
      Button(action: submit) { Seal("引") }.accessibilityLabel("查词")
    }.padding(8).padding(.leading, 10).glassEffect(.regular, in: .rect(cornerRadius: 21)).padding(
      .horizontal, 16
    ).padding(.bottom, 7)
  }
}
struct DictionaryPage: View {
  @Environment(AppState.self) var state
  @State var text = ""
  @State var model = Lookup()
  @Environment(\.dynamicTypeSize) var typeSize
  @State var history = [String]()
  @State var selected: Entry?
  @State var summary: [String: Int] = [:]
  @FocusState var focused: Bool
  var q: String { text.trim }
  func pick(_ s: String) {
    text = s
    focused = false
    remember(s)
  }
  func remember(_ s: String) {
    history = s.isEmpty ? [] : Array(([s] + history.filter { $0 != s }).prefix(12))
    UserDefaults.standard.set(history, forKey: state.scope + "lookups")
  }
  var recent: some View {
    Ribbon {
      ForEach(history, id: \.self) { s in
        Button {
          pick(s)
        } label: {
          Text(s).chip()
        }
      }
    }
  }
  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 16) {
        Header("辞書") { Fox(size: 43) }
        if q.isEmpty {
          browse
        } else if model.query == q {
          VStack(alignment: .leading, spacing: 16) { results }.id(q)
        }
      }.padding(.horizontal, 21).padding(.vertical, 12)
        .opacity(focused && q.isEmpty ? 0.35 : 1)
    }.scrollDismissesKeyboard(.interactively).refreshable { focused = true }
      .safeAreaInset(edge: .bottom) {
        VStack(spacing: 6) {
          if focused && q.isEmpty {
            VStack(alignment: .leading) {
              recent
              Text("漢字 · かな · romaji · 中文 · 活用形，都能查").font(.caption)
            }.padding(.horizontal, 20).padding(.vertical, 8).background(Color.paper)
          }
          Dock(text: $text, focus: $focused) { if q.isEmpty { focused = true } else { pick(q) } }
        }
      }
      .paper().onChange(of: state.focus) { focused = true }
      .task {
        history = UserDefaults.standard.stringArray(forKey: state.scope + "lookups") ?? []
        summary = (try? await api.get("dict/summary")) ?? [:]
      }
      .task(id: q) { await model.find(q) }
      .navigationDestination(item: $selected) { entry in
        EntryDetail(entry: entry) {
          pick($0)
          selected = nil
        }
      }
  }
  @ViewBuilder var browse: some View {
    if !history.isEmpty {
      HStack {
        Heading("最近", "查过的")
        Button("清空") { remember("") }.font(.caption)
      }
      recent
    }
    if let word = Lexicon.today {
      Heading("今日の一語", "每天换一个")
      Button {
        selected = word
      } label: {
        let layout =
          typeSize.isAccessibilitySize
          ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 15))
        layout {
          VStack(alignment: .leading, spacing: 14) {
            if typeSize.isAccessibilitySize {
              Text(word.title).font(.mincho(26))
              Text(word.reading ?? "").font(.caption)
            }
            Badges(entry: word)
            Text(word.definitions.first ?? "").font(.mincho(20))
            if let example = word.examples.first {
              RubyText(text: example.ja, size: 16)
              Text(example.zh).font(.caption).foregroundStyle(Color.muted)
            }
          }
          if !typeSize.isAccessibilitySize {
            Spacer(minLength: 0)
            Divider()
            HStack(alignment: .top, spacing: 4) {
              Text((word.reading ?? "").map(String.init).joined(separator: "\n")).font(.mincho(12))
                .foregroundStyle(Color.muted)
              Text(word.title.map(String.init).joined(separator: "\n")).font(.mincho(37))
            }.fixedSize()
          }
        }.padding(6).panel().overlay(
          RoundedRectangle(cornerRadius: 11).stroke(Color.rule).padding(7))
      }.buttonStyle(.plain)
    }
    Heading("文型", "句型索引")
    ForEach(Lexicon.grammar) { e in
      Button {
        selected = e
      } label: {
        let layout =
          typeSize.isAccessibilitySize
          ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
        layout {
          Text(e.title).font(.mincho(16)).layoutPriority(1)
          if !typeSize.isAccessibilitySize {
            Rectangle().fill(Color.rule).frame(minWidth: 12, maxHeight: 1)
          }
          Text(e.meaning ?? "").font(.caption).foregroundStyle(Color.muted).multilineTextAlignment(
            .trailing)
        }
      }.buttonStyle(.plain)
    }
    Heading("語", "五十音")
    ForEach(
      [
        "あいうえお", "かきくけこがぎぐげご", "さしすせそざじずぜぞ", "たちつてとだぢづでど", "なにぬねの", "はひふへほばびぶべぼぱぴぷぺぽ", "まみむめも",
        "やゆよ", "らりるれろ", "わをん",
      ], id: \.self
    ) { row in
      let group = Lexicon.words.filter { row.contains($0.reading?.first ?? " ") }
      if !group.isEmpty {
        HStack {
          Text(String(row.prefix(1))).foregroundStyle(Color.shu)
          Ribbon { ForEach(group) { e in Button(e.title) { selected = e }.font(.mincho()) } }
        }
      }
    }
    Text(
      "词库 \(summary["words"] ?? Lexicon.words.count) 语 · 精选 \(Lexicon.words.count) 语 · \(Lexicon.grammar.count) 文型\n"
        + licenseText
    ).font(.caption).foregroundStyle(Color.muted)
  }
  @ViewBuilder var results: some View {
    if model.translate { TranslationCard(query: q, pick: pick).id("translation:" + q) }
    if model.loading { ProgressView() }
    if model.offline { Text("服务器上的词库没连上，只查了手写的精选条目。").font(.footnote) }
    if Set(model.hits.map { $0.entry.kind }).count > 1 {
      Picker("分类", selection: $model.filter) {
        ForEach(["全部", "語", "文型"], id: \.self) { Text($0) }
      }.pickerStyle(.segmented)
    }
    ForEach(
      model.hits.filter {
        model.filter == "全部" || ($0.entry.kind == "word" ? "語" : "文型") == model.filter
      }
    ) { h in
      let e = h.entry
      Button {
        remember(q)
        focused = false
        selected = e
      } label: {
        VStack(alignment: .leading, spacing: 8) {
          if let r = e.reading, r != e.title {
            Text(r).font(.mincho(14)).foregroundStyle(Color.muted)
          }
          Text(e.title).font(.mincho(25))
          Badges(entry: e)
          Text(
            (e.senses?.isEmpty == true ? "EN  " : "")
              + e.definitions.prefix(3).joined(separator: "；")
          ).fixedSize(horizontal: false, vertical: true)
          if let via = h.via { Text("↳ 「\(q)」是\(via)").font(.caption).foregroundStyle(Color.ai) }
          Divider()
        }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
      }.buttonStyle(.plain)
    }
    if !model.loading && model.hits.isEmpty && !model.translate {
      Text("空").font(.mincho(48))
      Text("词库里没找到。可以先问问 AI。")
      Ask(text: q, context: "", prompt: "请讲讲读音、词性、中文意思、用法和例句。").id("question:" + q)
    }
  }
}
let licenseText =
  "词条来自 JMdict（© EDRDG，CC BY-SA 4.0），中文释义和例句来自维基词典（CC BY-SA 4.0），JLPT 级别来自 Jonathan Waller 的词表（CC BY）。"
struct Badges: View {
  let entry: Entry
  @Environment(\.dynamicTypeSize) var typeSize
  var body: some View {
    let layout =
      typeSize.isAccessibilitySize
      ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
    layout {
      Mark(text: entry.pos ?? "文型")
      if let t = entry.transitivity { Mark(text: t + "動詞") }
      if let n = entry.level { Mark(text: "N\(n)", level: true) }
    }
  }
}
struct TranslationCard: View {
  let query: String
  let pick: (String) -> Void
  @State var partial = ""
  @State var result: Translation?
  @State var problem = ""
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack {
        Mark(text: "訳", level: true)
        Text("译成日语").font(.mincho())
      }
      if let result {
        HStack {
          RubyText(text: result.annotated)
          Speak(text: result.ja)
        }
        Ribbon {
          ForEach(Array(result.words.enumerated()), id: \.offset) { _, t in
            Button {
              pick(t.baseForm)
            } label: {
              Text(t.surface).chip()
            }
          }
        }
        Text("AI 翻译，仅供参考 · 点一个词去查它").font(.caption).foregroundStyle(Color.muted)
        Button("复制译文") { UIPasteboard.general.string = result.ja }
        SaveCard(front: result.ja, back: query, label: "整句存成卡片")
      } else if !problem.isEmpty {
        Text(problem + "，先看下面的词典结果。").font(.footnote)
      } else {
        Text(partial.isEmpty ? "訳しています…" : partial + "▏").font(.mincho())
      }
    }.panel().task {
      do {
        try await Task.sleep(for: .milliseconds(600))
        let data = try await api.stream("dict/translate", ["text": query]) { partial = $0 }
        result = try JSONDecoder().decode(Translation.self, from: data)
      } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
  }
}

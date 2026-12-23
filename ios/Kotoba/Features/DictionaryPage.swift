import SwiftUI

@MainActor @Observable final class Lookup {
  var hits = [Hit]()
  var loading = false
  var offline = false
  var filter = "全部"
  var translate = false
  var query = ""
  func find(_ q: String, remote online: Bool = true) async {
    guard !q.isEmpty else {
      query = q
      hits = []
      return
    }
    let (forms, path) = Lexicon.query(q)
    let curated = Lexicon.search(q, forms)
    let words = await PocketDict.shared.search(q, forms)
    if Task.isCancelled { return }
    // The page shows results once `query` is what is typed, so everything above appears at once.
    query = q
    filter = "全部"
    offline = false
    translate = Lexicon.chinese(q) && q.count >= 4
    hits = Lexicon.merge(curated, words)
    loading = online
    // The server only adds the rare words; asking it needs an account.
    guard online else { return }
    do {
      try await Task.sleep(for: .milliseconds(180))
      let remote: [Hit] = try await api.get(path)
      try Task.checkCancellation()
      hits = Lexicon.merge(curated, words + remote)
    } catch {
      if Task.isCancelled { return }
      offline = true
    }
    loading = false
    if hits.isEmpty && Lexicon.chinese(q) { translate = true }
  }
}
/// The one field on 辞書. Large and quiet; the only thing that asks for attention.
struct Dock: View {
  @Binding var text: String
  @Binding var focus: Bool
  var hint = "ことばを入れて…"
  var submit: () -> Void
  var body: some View {
    HStack(spacing: 10) {
      Image(systemName: "magnifyingglass").font(.system(size: 17)).foregroundStyle(Color.muted)
      WordField(text: $text, focus: $focus, hint: hint, submit: submit)
      if !text.isEmpty {
        Button {
          text = ""
          focus = true
        } label: {
          Image(systemName: "xmark.circle.fill").font(.system(size: 18)).foregroundStyle(Color.muted)
            .frame(width: 36, height: 36)
        }.buttonStyle(.press).accessibilityLabel("清空")
      }
    }.padding(.leading, 18).padding(.trailing, 8).frame(minHeight: 56)
      .background(Color.kami, in: .capsule)
      .overlay(Capsule().stroke(focus ? Color.ink.opacity(0.35) : Color.rule, lineWidth: 0.8))
      .shadow(color: Color(red: 0.3, green: 0.22, blue: 0.06).opacity(0.08), radius: 16, y: 8)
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
  @State var focused = false
  var q: String { text.trim }
  func pick(_ s: String) {
    Haptic.tap()
    text = s
    focused = false
    remember(s)
  }
  func remember(_ s: String) {
    history = s.isEmpty ? [] : Array(([s] + history.filter { $0 != s }).prefix(12))
    UserDefaults.standard.set(history, forKey: state.scope + "lookups")
  }
  /// Nothing typed and not focused: the page is a title, a field and a word for today.
  var resting: Bool { q.isEmpty && !focused }
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        if resting {
          VStack(spacing: 10) {
            Text("辞書").font(.mincho(40)).tracking(10)
            Text("漢字・かな・romaji・中文，都能查").font(.caption).foregroundStyle(Color.muted)
          }.frame(maxWidth: .infinity).padding(.top, 96).padding(.bottom, 34)
            .transition(.opacity.combined(with: .move(edge: .top)))
        }
        HStack(spacing: 12) {
          Dock(text: $text, focus: $focused) { if q.isEmpty { focused = true } else { pick(q) } }
          if !resting {
            Button("取消") {
              text = ""
              focused = false
            }.font(.body).foregroundStyle(Color.ink).buttonStyle(.press)
              .transition(.move(edge: .trailing).combined(with: .opacity))
          }
        }.padding(.top, resting ? 0 : 14)
        if q.isEmpty {
          quiet.padding(.top, 26)
        } else if model.query == q {
          VStack(alignment: .leading, spacing: 16) { results }.id(q).padding(.top, 22)
        }
      }.padding(.horizontal, 24).padding(.bottom, 40)
        .frame(maxWidth: .infinity, minHeight: 600, alignment: .top)
        .contentShape(Rectangle())
        .onTapGesture { if q.isEmpty { focused = false } }
        .animation(.smooth(duration: 0.3), value: resting)
    }.scrollDismissesKeyboard(.interactively).refreshable { focused = true }
      .scrollBounceBehavior(.basedOnSize)
      .paper().onChange(of: state.focus) { focused = true }
      .task {
        history = UserDefaults.standard.stringArray(forKey: state.scope + "lookups") ?? []
        if !state.guest { summary = (try? await api.get("dict/summary")) ?? [:] }
      }
      .task(id: q) { await model.find(q, remote: !state.guest) }
      .navigationDestination(item: $selected) { entry in
        EntryDetail(entry: entry) {
          pick($0)
          selected = nil
        }
      }
  }
  /// Under the field: a few recent words as plain text, today's word in one line, a door to browse.
  @ViewBuilder var quiet: some View {
    VStack(alignment: .leading, spacing: 22) {
      if !history.isEmpty {
        VStack(alignment: .leading, spacing: 10) {
          HStack {
            Text("最近").font(.caption).tracking(2).foregroundStyle(Color.muted)
            Spacer()
            Button("清空") { remember("") }.font(.caption).foregroundStyle(Color.muted)
          }
          FlowRow(spacing: 18) {
            ForEach(history.prefix(focused ? 12 : 5), id: \.self) { s in
              Button(s) { pick(s) }.font(.mincho(16)).foregroundStyle(Color.ink)
            }
          }.buttonStyle(.press)
        }
      }
      if !focused, let word = Lexicon.today {
        Button {
          selected = word
        } label: {
          HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 2) {
              Text("今日の一語").font(.caption).tracking(2).foregroundStyle(Color.muted)
              HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(word.title).font(.mincho(24))
                Text(word.reading ?? "").font(.mincho(13)).foregroundStyle(Color.muted)
              }
              Text(word.definitions.first ?? "").font(.song(15)).foregroundStyle(Color.muted)
                .lineLimit(1)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.caption).foregroundStyle(Color.muted)
          }.padding(.vertical, 14).padding(.horizontal, 18)
            .background(Color.kami.opacity(0.55), in: .rect(cornerRadius: 16))
            .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.hairline, lineWidth: 0.6))
            .contentShape(Rectangle())
        }.buttonStyle(.press)
        NavigationLink {
          DictBrowse(summary: summary) { selected = $0 }
        } label: {
          HStack(spacing: 6) {
            Text("翻翻句型和词表")
            Image(systemName: "arrow.right").font(.caption)
          }.font(.footnote).foregroundStyle(Color.muted).frame(maxWidth: .infinity)
        }.buttonStyle(.press).padding(.top, 10)
      }
    }
  }
  @ViewBuilder var results: some View {
    if model.translate { TranslationCard(query: q, pick: pick).id("translation:" + q) }
    if model.loading && model.hits.isEmpty { Skeleton(rows: 3, lines: 1) }
    if Set(model.hits.map { $0.entry.kind }).count > 1 {
      Tabs(
        items: ["全部", "語", "文型"],
        selection: Binding(
          get: { ["全部", "語", "文型"].firstIndex(of: model.filter) ?? 0 },
          set: { model.filter = ["全部", "語", "文型"][$0] }))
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
          Text(e.title).font(.mincho(26))
          Badges(entry: e)
          Text(
            (e.senses?.isEmpty == true ? "EN  " : "")
              + e.definitions.prefix(3).joined(separator: "；")
          ).fixedSize(horizontal: false, vertical: true)
          if let via = h.via { Text("↳ 「\(q)」是\(via)").font(.caption).foregroundStyle(Color.ai) }
          Hairline().padding(.top, 8)
        }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
      }.buttonStyle(.press).arrive()
    }
    if !model.loading && model.hits.isEmpty && !model.translate {
      Text("空").font(.mincho(56)).foregroundStyle(Color.muted.opacity(0.6))
        .frame(maxWidth: .infinity).padding(.top, 20)
      Text(
        state.guest
          ? "手机里的词库没有这个词。登录后还能查更多生僻词。"
          : model.offline ? "手机里的词库没有这个词，网上的词库没连上。" : "词库里没找到。可以先问问 AI。"
      ).multilineTextAlignment(.center).frame(maxWidth: .infinity)
      Ask(text: q, context: "", prompt: "请讲讲读音、词性、中文意思、用法和例句。").id("question:" + q)
        .padding(.top, 8)
    }
  }
}
let licenseText =
  "词条来自 JMdict（© EDRDG，CC BY-SA 4.0），中文释义和例句来自维基词典（CC BY-SA 4.0），JLPT 级别来自 Jonathan Waller 的词表（CC BY）。部分基础词的中文释义由 AI 补写。"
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
  @Environment(AppState.self) var state
  let query: String
  let pick: (String) -> Void
  @State var partial = ""
  @State var result: Translation?
  @State var problem = ""
  var body: some View {
    if state.guest {
      SignInLine(text: "登录后可以整句译成日语")
    } else {
      translating
    }
  }
  var translating: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(spacing: 8) {
        Mark(text: "訳", level: true)
        Text("译成日语").font(.song(17))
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

/// Grammar index and the curated word list, one tap away from 辞書 so the page itself stays empty.
struct DictBrowse: View {
  var summary: [String: Int]
  var open: (Entry) -> Void
  @State var pocket = 0
  @Environment(\.dismiss) var dismiss
  @Environment(\.dynamicTypeSize) var typeSize
  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 10) {
        Heading("文型", "句型索引")
        ForEach(Lexicon.grammar) { e in
          Button {
            dismiss()
            open(e)
          } label: {
            HStack {
              Text(e.title).font(.mincho(16)).layoutPriority(1)
              if !typeSize.isAccessibilitySize {
                Rectangle().fill(Color.hairline).frame(minWidth: 12, maxHeight: 0.75)
              }
              Text(e.meaning ?? "").font(.caption).foregroundStyle(Color.muted)
                .multilineTextAlignment(.trailing)
            }.padding(.vertical, 6).contentShape(Rectangle())
          }.buttonStyle(.press)
        }
        Heading("語", "五十音")
        ForEach(
          [
            "あいうえお", "かきくけこがぎぐげご", "さしすせそざじずぜぞ", "たちつてとだぢづでど", "なにぬねの", "はひふへほばびぶべぼぱぴぷぺぽ",
            "まみむめも", "やゆよ", "らりるれろ", "わをん",
          ], id: \.self
        ) { row in
          let group = Lexicon.words.filter { row.contains($0.reading?.first ?? " ") }
          if !group.isEmpty {
            HStack {
              Text(String(row.prefix(1))).font(.mincho(15)).foregroundStyle(Color.shu).frame(width: 22)
              Ribbon {
                ForEach(group) { e in
                  Button(e.title) {
                    dismiss()
                    open(e)
                  }.font(.mincho())
                }
              }
            }
          }
        }
        Text(
          "手机里 \(pocket) 语\(summary["words"].map { " · 联网共 \($0) 语" } ?? "") · 精选 \(Lexicon.words.count) 语 · \(Lexicon.grammar.count) 文型\n"
            + licenseText
        ).font(.caption).foregroundStyle(Color.muted).padding(.top, 20)
      }.padding(.horizontal, 24).padding(.bottom, 30)
    }.task { pocket = await PocketDict.shared.count }
      .paper().navigationTitle("词表").navigationBarTitleDisplayMode(.inline)
      .toolbar(.visible, for: .navigationBar)
  }
}
/// Wraps short items onto as many lines as they need.
struct FlowRow: Layout {
  var spacing: CGFloat = 12
  var lineSpacing: CGFloat = 10
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width ?? .infinity
    var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0, widest: CGFloat = 0
    for v in subviews {
      let s = v.sizeThatFits(.unspecified)
      if x > 0 && x + s.width > width {
        y += line + lineSpacing
        x = 0
        line = 0
      }
      x += s.width + spacing
      widest = max(widest, x - spacing)
      line = max(line, s.height)
    }
    return CGSize(width: min(widest, width), height: y + line)
  }
  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var x = bounds.minX, y = bounds.minY, line: CGFloat = 0
    for v in subviews {
      let s = v.sizeThatFits(.unspecified)
      if x > bounds.minX && x + s.width > bounds.maxX {
        y += line + lineSpacing
        x = bounds.minX
        line = 0
      }
      v.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(s))
      x += s.width + spacing
      line = max(line, s.height)
    }
  }
}

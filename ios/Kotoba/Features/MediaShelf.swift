import SwiftUI

struct MediaShelf: View {
  @Environment(AppState.self) var state
  @State var mode = 0
  @State var level = 0
  @State var kind = ""
  @State var later = false
  @State var list = [TadokuCard]()
  @State var genres = [String]()
  @State var page = 0
  @State var more = false
  @State var errorText = ""
  @State var loading = false
  @State var tick = 0
  @Binding var selected: ReadingSource?
  static let audio: [ListenPiece] = resource("listening")
  static let real: [RealiaItem] = resource("realia")
  var options: [String] {
    switch mode {
    case 1: Array(Set(Self.audio.map { $0.kind })).sorted()
    case 2: Self.real.map { $0.kind }
    default: genres
    }
  }
  var filters: String { "&level=\(level)&kind=" + kind.escaped + "&saved=\(later)&mode=\(mode)" }
  func match(_ n: Int, _ k: String) -> Bool {
    (level == 0 || level == n) && (kind == "" || kind == k)
  }
  func moreItems(_ n: Int) async {
    guard mode == 0 else { return }
    let before = filters
    loading = true
    defer { loading = false }
    do {
      let path =
        "tadoku?page=\(n)" + (level == 0 ? "" : "&level=\(level)")
        + (kind == "" ? "" : "&kind=" + kind.escaped) + (later ? "&saved=true" : "")
      let result: TadokuPage = try await api.get(path)
      guard before == filters else { return }
      list = (n == 0 ? [] : list) + result.items
      genres = result.kinds
      page = n
      more = result.hasMore
    } catch { if !Task.isCancelled { errorText = error.localizedDescription } }
  }
  func bookmark(_ c: TadokuCard) {
    Task {
      do {
        try await api.send("tadoku/\(c.id)/saved", "PUT", ["saved": !c.saved])
        if later {
          list.removeAll { $0.id == c.id }
        } else if let i = list.firstIndex(where: { $0.id == c.id }) {
          list[i].saved.toggle()
        }
      } catch { errorText = error.localizedDescription }
    }
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(spacing: 23) {
        ForEach(["読む", "聴く", "生の日本語"].indices, id: \.self) { i in
          Button {
            kind = ""
            mode = i
          } label: {
            Text(["読む", "聴く", "生の日本語"][i]).font(.mincho(17)).foregroundStyle(
              i == mode ? Color.ink : Color.muted
            ).padding(.bottom, 8).overlay(alignment: .bottom) {
              if i == mode { Rectangle().fill(Color.shu).frame(height: 2) }
            }
          }
        }
      }
      HStack {
        Picker("难度", selection: $level) {
          Text("全部难度").tag(0)
          ForEach([5, 4, 3, 2, 1], id: \.self) { Text("N\($0)").tag($0) }
        }
        Picker("题材", selection: $kind) {
          Text("全部题材").tag("")
          ForEach(options, id: \.self) { Text($0) }
        }
        Spacer()
        if mode == 0 {
          Button("稍后读", systemImage: later ? "bookmark.fill" : "bookmark") { later.toggle() }.font(
            .caption)
        }
      }
    }.task(id: filters) { await moreItems(0) }.message($errorText)

      .onAppear { tick += 1 }
    if mode == 0 {
      ForEach(list) { c in
        VStack(alignment: .leading, spacing: 10) {
          HStack {
            Mark(text: "N\(c.level)", level: true)
            Text(c.kind).font(.caption)
            Spacer()
            if c.read { Mark(text: "読了") }
            Button {
              bookmark(c)
            } label: {
              Image(systemName: c.saved ? "bookmark.fill" : "bookmark")
            }.accessibilityLabel("稍后读")
          }
          Button {
            selected = .tadoku(c.id)
          } label: {
            VStack(alignment: .leading, spacing: 9) {
              Text(c.title.plain).font(.mincho(23))
              Text(c.excerpt.plain).lineLimit(3).lineSpacing(5).multilineTextAlignment(.leading)
                .font(.mincho(15))
              Text((c.author ?? c.source) + " · \(c.length) 字").font(.caption).foregroundStyle(
                Color.muted)
            }.multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
          }.buttonStyle(.plain)
        }.panel()
      }
      if loading {
        ProgressView()
      } else if more {
        Button("加载更多") { Task { await moreItems(page + 1) } }
      } else if list.isEmpty {
        Text("这一档还没有文章")
      }
    } else if mode == 1 {
      let audio = Self.audio.filter { match($0.level, $0.kind) }
      Text("共 \(audio.count) 段").font(.caption)
      ForEach(audio, id: \.slug) { a in
        NavigationLink {
          Listening(piece: a)
        } label: {
          row(
            a.title, a.kind, a.level, a.scene, a.slug,
            a.lines.allSatisfy { $0.audio != nil } ? "录音" : "合成语音")
        }.buttonStyle(.plain).accessibilityIdentifier("audio-piece")
      }
    } else {
      ForEach(Self.real.filter { match($0.level, $0.kind) }, id: \.slug) { a in
        NavigationLink {
          RealPage(item: a)
        } label: {
          row(a.title, a.kind, a.level, a.scene, a.slug, "")
        }.buttonStyle(.plain).accessibilityIdentifier("realia-piece")
      }
    }
  }
  func row(_ title: String, _ k: String, _ n: Int, _ scene: String, _ slug: String, _ note: String)
    -> some View
  {
    VStack(alignment: .leading, spacing: 9) {
      HStack {
        Mark(text: "N\(n)", level: true)
        Text(k)
        Spacer()
        Text(note)
        if tick >= 0 && UserDefaults.standard.bool(forKey: state.scope + slug) { Mark(text: "済") }
      }.font(.caption)
      Text(title.plain).font(.mincho(21))
      Text(scene).font(.footnote).foregroundStyle(Color.muted)
    }.panel()
  }
}
struct RealPage: View {
  let item: RealiaItem
  @Environment(AppState.self) var state
  @State var answer: Int?
  var b: SceneBody { item.body }
  func marked(_ s: String) -> String {
    s.replacingOccurrences(of: #"\{(\d+)\|([^}]+)\}"#, with: "$2⁽$1⁾", options: .regularExpression)
  }
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 18) {
        Text(item.scene).font(.footnote)
        VStack(alignment: .leading, spacing: 13) {
          if let badge = b.badge { Mark(text: badge, level: true) }
          Text(b.heading ?? b.with ?? item.title).font(.mincho(25)).frame(maxWidth: .infinity)
          Divider()
          if let intro = b.intro { Text(marked(intro)) }
          ForEach(b.paragraphs ?? b.steps ?? b.lines ?? [], id: \.self) { Text(marked($0)) }
          ForEach(b.sections ?? [], id: \.self) { s in
            Text(s.name).bold()
            ForEach(s.items, id: \.self) { i in
              HStack {
                Text(marked(i.name))
                Spacer()
                Text(i.price)
              }
            }
          }
          ForEach(b.messages ?? [], id: \.self) { m in
            HStack {
              if m.me { Spacer() }
              Text(marked(m.text)).padding(11).background(
                m.me ? Color.green.opacity(0.25) : Color.kami, in: .rect(cornerRadius: 14))
              Text(m.time).font(.caption2)
              if !m.me { Spacer() }
            }
          }
          ForEach(b.fields ?? [], id: \.self) { f in
            Text(marked(f.label))
            Text(marked(f.hint)).font(.caption)
            Divider()
          }
          ForEach(b.cautions ?? [], id: \.self) { Text(marked($0)).foregroundStyle(Color.shu) }
          if let sign = b.highlight ?? b.price {
            Text(marked(sign)).foregroundStyle(Color.shu).bold()
          }
          if let foot = b.sign ?? b.foot {
            Text(marked(foot)).frame(maxWidth: .infinity, alignment: .trailing)
          }
        }.font(.mincho(17)).lineSpacing(7).padding(18).background(
          b.type == "chat" ? Color.ai.opacity(0.15) : Color.kami, in: .rect(cornerRadius: 10))
        Heading("要点")
        ForEach(Array(item.notes.enumerated()), id: \.offset) { i, n in
          VStack(alignment: .leading) {
            Text("\(i+1)　" + n.phrase).font(.mincho())
            Text(n.reading).font(.caption)
            Text(n.note).font(.subheadline)
          }
        }
        Text(item.question.q).bold()
        ForEach(item.question.options.indices, id: \.self) { i in
          Button {
            answer = i
            UserDefaults.standard.set(true, forKey: state.scope + item.slug)
          } label: {
            Text(item.question.options[i]).chip(answer == i)
          }
        }
        if let answer {
          Text((answer == item.question.answer ? "✓ " : "再想想　") + item.question.why)
            .foregroundStyle(answer == item.question.answer ? Color.ai : Color.shu)
        }
      }.padding(20)
    }.paper().navigationTitle(item.kind).toolbar(.hidden, for: .tabBar)
  }
}

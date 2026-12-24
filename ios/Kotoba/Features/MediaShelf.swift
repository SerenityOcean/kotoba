import SwiftUI

struct MediaShelf: View {
  @Environment(AppState.self) var state
  @State var mode = 0
  @State var level = 0
  @State var kind = ""
  @State var later = false
  /// Everything on the shelf, before the filters; what is in front of the reader is `list`.
  @State var all = [TadokuCard]()
  @State var fetched = Date.distantPast
  @State var tick = 0
  /// The story in front, and its colour for the page behind it.
  @State var current: Int?
  @Binding var list: [TadokuCard]
  @Binding var tone: StoryTint?
  /// The server's part of the shelf. Kept by the page, which marks 稍后读 on it.
  @Binding var server: [TadokuCard]
  let space: Namespace.ID
  @Binding var selected: TadokuCard?
  /// The recorded pieces first, then the ones the system voice reads.
  static let audio: [ListenPiece] = {
    let all: [ListenPiece] = resource("listening")
    return all.filter(\.recorded) + all.filter { !$0.recorded }
  }()
  static let real: [RealiaItem] = resource("realia")
  var options: [String] {
    switch mode {
    case 1: Array(Set(Self.audio.map { $0.kind })).sorted()
    case 2: Self.real.map { $0.kind }
    default:
      all.reduce(into: [String]()) { found, card in if !found.contains(card.kind) { found.append(card.kind) } }
    }
  }
  func match(_ n: Int, _ k: String) -> Bool {
    (level == 0 || level == n) && (kind == "" || kind == k)
  }
  /// Puts the shelf together and applies the filters. All on the phone, so a filter answers at once.
  func arrange() {
    all = Bookshelf.merge(server, Bookshelf.cards(state.scope))
    list = all.filter { match($0.level, $0.kind) && (!later || $0.saved) }
    if !list.contains(where: { $0.id == current }) { current = list.first?.id }
    if mode == 0 { tone = list.first { $0.id == current }?.tone }
  }
  /// The app's own books are there from the start; the server's join when they arrive. Last time's
  /// copy stands in until then, and without a network.
  func load() async {
    let key = state.scope + "stories.all"
    if server.isEmpty, let data = UserDefaults.standard.data(forKey: key) {
      server = (try? JSONDecoder().decode([TadokuCard].self, from: data)) ?? []
    }
    arrange()
    guard Date().timeIntervalSince(fetched) > 300 else { return }
    var found = [TadokuCard]()
    do {
      for n in 0..<20 {
        let page: TadokuPage = try await api.get("tadoku?page=\(n)")
        found += page.items
        if !page.hasMore { break }
      }
    } catch { return }
    server = found
    fetched = .now
    UserDefaults.standard.set(try? JSONEncoder().encode(found), forKey: key)
    arrange()
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Tabs(items: ["読む", "聴く", "生の日本語"], selection: $mode, size: 17)
        .onChange(of: mode) { kind = "" }
      HStack {
        FilterSentence(verb: ["想读", "想听", "想看"][mode], level: $level, kind: $kind, kinds: options)
        Spacer(minLength: 0)
        if mode == 0 {
          NavigationLink {
            AllBooks(server: $server, current: $current)
          } label: {
            Image(systemName: "square.grid.2x2").foregroundStyle(Color.muted)
              .frame(width: 44, height: 44)
          }.buttonStyle(.press).accessibilityLabel("全部的书").accessibilityIdentifier("all-books")
          Button {
            later.toggle()
          } label: {
            Image(systemName: later ? "bookmark.fill" : "bookmark")
              .foregroundStyle(later ? Color.shu : Color.muted).frame(width: 44, height: 44)
          }.buttonStyle(.press).accessibilityLabel(later ? "看全部" : "只看稍后读")
        }
      }
    }.task { await load() }
      .onAppear {
        tick += 1
        // Coming back from a book: it may have been finished or set aside.
        arrange()
      }
      .onChange(of: level) { arrange() }.onChange(of: kind) { arrange() }
      .onChange(of: later) { arrange() }
      .onChange(of: current) { _, id in tone = list.first { $0.id == id }?.tone }
      .onChange(of: mode, initial: true) { _, m in
        tone = m == 0 ? list.first { $0.id == current }?.tone : nil
      }
    if mode == 0 {
      if !list.isEmpty {
        StoryDeck(list: list, current: $current, space: space) { selected = $0 }
          .padding(.horizontal, -24)
      } else {
        Text(later ? "还没有放进稍后读的故事" : "这一档还没有故事").font(.song(17))
          .foregroundStyle(Color.muted).frame(maxWidth: .infinity).padding(.vertical, 90)
      }
      // The wheel runs off the bottom of the page, so this only stands in for an empty shelf; with
      // books on it, the line is at the end of 全部的书.
      if state.guest && !later && list.isEmpty {
        SignInLine(text: "登录后还能读 N2、N1 的名作").padding(.top, 12)
      }
    } else {
      LazyVGrid(columns: [GridItem(spacing: 14), GridItem()], spacing: 16) {
        if mode == 1 {
          ForEach(Self.audio.filter { match($0.level, $0.kind) }, id: \.slug) { a in
            NavigationLink {
              Listening(piece: a)
            } label: {
              SceneTile(
                title: a.title, scene: a.scene, slug: a.slug, kind: a.kind, level: a.level,
                note: a.recorded ? "录音" : "", done: done(a.slug))
            }.buttonStyle(.press).accessibilityIdentifier("audio-piece")
          }
        } else {
          ForEach(Self.real.filter { match($0.level, $0.kind) }, id: \.slug) { a in
            NavigationLink {
              RealPage(item: a)
            } label: {
              SceneTile(
                title: a.title, scene: a.scene, slug: a.slug, kind: a.kind, level: a.level,
                done: done(a.slug))
            }.buttonStyle(.press).accessibilityIdentifier("realia-piece")
          }
        }
      }.padding(.top, 4)
    }
  }
  func done(_ slug: String) -> Bool {
    tick >= 0 && UserDefaults.standard.bool(forKey: state.scope + slug)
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

import SwiftUI

enum ReadingSource: Hashable {
  case article(Int)
  case book(BookMeta, Int)
  case tadoku(Int)
  var path: String {
    switch self {
    case .article(let i): "articles/\(i)"
    case .book(let b, let i): "books/\(b.id.escaped)/chapters/\(i)"
    case .tadoku(let i): "tadoku/\(i)"
    }
  }
}
struct Reader: View {
  @Environment(AppState.self) var state
  @AppStorage("ruby") var ruby = 0
  @AppStorage("readerSize") var size = 19.0
  @State var source: ReadingSource
  @State private var title = ""
  @State private var text = ""
  @State private var url: String?
  @State private var previous: ReadingSource?
  @State private var next: ReadingSource?
  @State private var selection: Selection?
  @State private var progress = 0.0
  @State private var position = ScrollPosition()
  @State private var restored = false
  @State private var message = ""
  @State private var article: Article?
  @State private var editing = false
  @State private var loading = true
  var key: String { state.scope + source.path }
  func load() async {
    loading = true
    restored = false
    previous = nil
    next = nil
    url = nil
    article = nil
    progress = UserDefaults.standard.double(forKey: key)
    do {
      switch source {
      case .article(let id):
        let a: Article = try await api.get(source.path)
        title = a.title
        text = a.body
        url = a.sourceUrl
        article = a
        if let links: ArticleNeighbors = try? await api.get(source.path + "/neighbors") {
          previous = links.previous.map { .article($0.id) }
          next = links.next.map { .article($0.id) }
        }
        UserDefaults.standard.set(id, forKey: state.scope + "lastArticle")
        if !a.read && state.user?.demo == false {
          _ = try? await api.send("articles/read", "POST", ["ids": [id], "read": true])
        }
      case .tadoku:
        let a: TadokuArticle = try await api.get(source.path)
        title = a.title
        text = a.body
        url = a.sourceUrl
        if !a.read && state.user?.demo == false {
          _ = try? await api.send(source.path + "/read", "POST")
        }
      case .book(let b, let i):
        guard b.chapters.indices.contains(i) else { throw Problem("没有这一章") }
        let chapter: [String: String] = try await api.get(source.path)
        title = b.chapters[i].title
        text = chapter["text"] ?? ""
        if i == b.position.chapter { progress = b.position.ratio }
        if i > 0 { previous = .book(b, i - 1) }
        if i + 1 < b.chapters.count { next = .book(b, i + 1) }
      }
      loading = false
    } catch { if !Task.isCancelled { message = error.localizedDescription } }
  }
  func save() {
    guard !loading else { return }
    UserDefaults.standard.set(progress, forKey: key)
    if case .book(let b, let i) = source, state.user?.demo == false {
      let ratio = progress
      Task {
        _ = try? await api.send(
          "books/" + b.id.escaped, "PATCH",
          [
            "position": ["chapter": i as Any, "ratio": ratio],
            "openedAt": Int(Date().timeIntervalSince1970 * 1000),
          ])
      }
    }
  }
  func go(_ to: ReadingSource?) {
    if let to {
      save()
      source = to
    }
  }
  var body: some View {
    Group {
      if loading {
        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
      } else {
        ScrollView {
          VStack(alignment: .leading, spacing: 26) {
            Text(title.plain).font(.mincho(26))
            RubyText(
              text: text, size: size, storageKey: key + ".marks", onSelect: { selection = $0 })
          }.padding(24)
        }.scrollPosition($position)
          .onScrollGeometryChange(for: [CGFloat].self) { g in
            [
              g.contentOffset.y + g.contentInsets.top,
              g.contentSize.height - g.containerSize.height + g.contentInsets.top
                + g.contentInsets.bottom,
            ]
          } action: { _, v in
            guard v[1] > 0 else {
              if !text.isEmpty { progress = 1 }
              return
            }
            if !restored {
              restored = true
              position.scrollTo(y: progress * v[1])
            } else {
              progress = min(1, max(0, v[0] / v[1]))
              UserDefaults.standard.set(progress, forKey: key)
            }
          }
      }
    }.safeAreaInset(edge: .bottom) {
      HStack {
        Button("上一篇") { go(previous) }.disabled(previous == nil)
        ProgressView(value: progress)
        Text(progress, format: .percent.precision(.fractionLength(0))).font(.caption)
        Button("下一篇") { go(next) }.disabled(next == nil)
      }
      .font(.subheadline).padding(16).glassEffect().padding(.horizontal)
    }.paper().toolbar(.hidden, for: .tabBar).toolbar(.visible, for: .navigationBar).toolbar {
      ToolbarItemGroup(placement: .topBarTrailing) {
        Menu("あ") {
          Picker("振り仮名", selection: $ruby) {
            Text("全部").tag(0)
            Text("只注难字").tag(1)
            Text("隐藏").tag(2)
          }
        }.accessibilityLabel("振假名")
        Menu("Aa") {
          Button("放大") { size = min(36, size + 2) }
          Button("缩小") { size = max(15, size - 2) }
          Button("还原") { size = 19 }
        }
        if case .book(let b, _) = source {
          Menu("目录") {
            ForEach(b.chapters.indices, id: \.self) { i in
              Button(b.chapters[i].title.plain) { go(.book(b, i)) }
            }
          }
        }
        if url != nil || article != nil {
          Menu {
            if let url, let u = URL(string: url), ["https", "http"].contains(u.scheme) {
              Link("原文", destination: u)
            }
            if article != nil { Button("编辑") { editing = true } }
          } label: {
            Image(systemName: "ellipsis")
          }
        }
      }
    }
    .sheet(isPresented: $editing, onDismiss: { Task { await load() } }) {
      ArticleEditor(article: article)
    }
    .sheet(item: $selection) { AnalysisSheet(item: $0) }
    .message($message).task(id: source) { await load() }.onDisappear { save() }
  }
}

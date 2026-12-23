import SwiftUI

/// 读: your articles, your cards and the library, under one set of tabs.
struct ReadingPage: View {
  @Environment(AppState.self) var state
  @State var reader: ReadingSource?
  @State var creating = false
  @State var refresh = 0
  var tabs: some View {
    @Bindable var state = state
    return VStack(spacing: 0) {
      Tabs(items: ["阅读", "卡片", "资料"], selection: $state.reading, size: 17)
      Hairline()
    }
  }
  var body: some View {
    Group {
      if state.reading == 1 {
        // Cards keep their own list and toolbar; the 读 tabs sit under its header.
        CardsPage(tabs: AnyView(tabs))
      } else {
        ScrollView {
          LazyVStack(alignment: .leading, spacing: 15, pinnedViews: [.sectionHeaders]) {
            Header("读") {
              if state.reading == 0 {
                Button {
                  creating = true
                } label: {
                  Image(systemName: "plus")
                }.accessibilityLabel("存一篇")
              }
            }
            Section {
              if state.reading == 0 {
                Articles(reader: $reader).id(refresh)
              } else {
                LibraryPage()
              }
            } header: {
              tabs.background { PaperFill().padding(.horizontal, -24) }
            }
          }.padding(.horizontal, 24).padding(.vertical, 12)
        }.paper()
      }
    }.navigationDestination(item: $reader) { Reader(source: $0) }.sheet(
      isPresented: $creating,
      onDismiss: {
        refresh += 1
        state.reading = 0
      }
    ) { ArticleEditor() }
  }
}
/// 多読: graded reading, listening and real Japanese. Open without an account; the hardest books need one.
struct ShelfPage: View {
  @Environment(AppState.self) var state
  @State var story: TadokuCard?
  @State var stories = [TadokuCard]()
  @State var server = [TadokuCard]()
  /// The page takes a little of the colour of the cover in front.
  @State var tone: StoryTint?
  @Namespace var space
  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 12) {
        Header("多読")
        MediaShelf(
          list: $stories, tone: $tone, server: $server, space: space, selected: $story)
      }.padding(.horizontal, 24).padding(.top, 12).padding(.bottom, 28)
    }
    .background {
      LinearGradient(
        colors: [(tone?.top ?? .clear).opacity(tone == .sumi || tone == .ai || tone == .fuji ? 0.24 : 0.42), .clear], startPoint: .top, endPoint: .bottom
      ).ignoresSafeArea().animation(.smooth(duration: 0.7), value: tone)
    }
    .paper().navigationDestination(item: $story) { card in
      StoryIntro(card: card) { saved in
        if let i = stories.firstIndex(where: { $0.id == card.id }) { stories[i].saved = saved }
        if let i = server.firstIndex(where: { $0.id == card.id }) { server[i].saved = saved }
      }.navigationTransition(.zoom(sourceID: card.id, in: space))
    }
  }
}
struct Articles: View {
  @Environment(AppState.self) var state
  @State var list: ArticleList?
  @State var stats: ArticleStats?
  @State var books = [BookMeta]()
  @State var folders = [Folder]()
  @State var folder: Int?
  @State var filter = 0
  @State var search = ""
  @State var message = ""
  @State var editing: Article?
  @State var deleting: ArticleSummary?
  @State var resume: Article?
  @State var readCount = 0
  @State var working = false
  /// The filters the list on screen was loaded with.
  @State var shown = ""
  @Binding var reader: ReadingSource?
  var key: String { state.scope + "lastArticle" }
  var params: String {
    "&q=" + search.trim.escaped + (folder.map { "&folder=\($0)" } ?? "")
      + (filter == 0 ? "" : "&read=" + (filter == 2 ? "true" : "false"))
  }
  func load(_ page: Int = 0) async {
    let request = params
    working = true
    defer { working = false }
    do {
      let result: ArticleList = try await api.get("articles?page=\(page)&size=20" + request)
      guard request == params else { return }
      shown = request
      if page == 0 {
        list = result
      } else {
        list?.articles += result.articles
        list?.page = result.page
      }
    } catch { if !Task.isCancelled { message = error.localizedDescription } }
  }
  @State var loadedAt: Date?
  /// Coming back to the tab shows what is already here; the server is asked again only after a minute.
  func appear() async {
    if let loadedAt, list != nil, Date().timeIntervalSince(loadedAt) < 60 { return }
    await refresh()
  }
  func refresh() async {
    // All six at once instead of one after another.
    let id = UserDefaults.standard.integer(forKey: key)
    async let first: Void = load()
    async let s: ArticleStats? = try? api.get("articles/stats")
    async let read: ArticleList? = try? api.get("articles?page=0&size=1&read=true")
    async let b: [BookMeta]? = try? api.get("books")
    async let grouping: FolderListing? = try? api.get("folders?kind=ARTICLE")
    async let last: Article? = id > 0 ? try? api.get("articles/\(id)") : nil
    await first
    stats = await s
    readCount = await read?.total ?? 0
    books = await b ?? []
    folders = await grouping?.folders ?? []
    resume = await last
    if !Task.isCancelled { loadedAt = .now }
  }
  func mutate(_ path: String, _ body: [String: Any]? = nil) {
    Task {
      do {
        try await api.send("articles/" + path, body == nil ? "DELETE" : "POST", body)
        await refresh()
      } catch { message = error.localizedDescription }
    }
  }
  func position(_ id: Int) -> Double {
    UserDefaults.standard.double(forKey: state.scope + "articles/\(id)")
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      if let stats {
        Text("\(stats.count) 篇 · \(stats.chars) 字 · \(readCount) 读过").font(.caption)
          .foregroundStyle(Color.muted).padding(.top, 4)
      }
      if let id = resume?.id ?? list?.articles.first(where: { !$0.read })?.id {
        let item = list?.articles.first { $0.id == id }
        Button {
          reader = .article(id)
        } label: {
          VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 6) {
              Image(systemName: "bookmark.fill").foregroundStyle(Color.shu)
              Text(resume == nil ? "还没读" : "続きから").tracking(2)
            }.font(.caption).opacity(0.8)
            Text((resume?.title ?? item?.title ?? "").plain).font(.mincho(25))
              .multilineTextAlignment(.leading).lineLimit(3)
            HStack(spacing: 10) {
              Meter(value: position(id), width: 70, tint: .yoruInk)
              Text("\(Int(position(id)*100))%").font(.caption).monospacedDigit().opacity(0.75)
              Spacer()
              HStack(spacing: 6) {
                Text(resume == nil ? "开始读" : "继续阅读")
                Image(systemName: "arrow.right")
              }.font(.subheadline.weight(.medium))
            }
          }.hero()
        }.buttonStyle(.press)
      }
      if !books.isEmpty {
        Heading("我的书")
        Ribbon {
          ForEach(books) { b in
            Button {
              reader = .book(b, b.position.chapter)
            } label: {
              VStack(alignment: .leading, spacing: 8) {
                Jacket(title: b.title.plain, seed: b.id.unicodeScalars.reduce(0) { $0 + Int($1.value) }).frame(width: 112, height: 138)
                Text(b.finishedAt == nil ? "第 \(b.position.chapter+1) 章" : "読了").font(.caption)
                  .foregroundStyle(Color.muted)
              }
            }
          }
        }
      }
      HStack {
        Tabs(items: ["全部", "未读", "已读"], selection: $filter)
        Spacer(minLength: 0)
        Picker("集", selection: $folder) {
          Text("全部的集").tag(Int?.none)
          Text("未归档").tag(Optional(0))
          ForEach(folders) { Text($0.name).tag(Optional($0.id)) }
        }
      }
      SearchField(hint: "搜标题", text: $search)
    }.task { await appear() }.task(id: params) {
      if list != nil && params != shown {
        try? await Task.sleep(for: .milliseconds(220))
        if !Task.isCancelled { await load() }
      }
    }
    .sheet(item: $editing, onDismiss: { Task { await refresh() } }) { a in ArticleEditor(article: a)
    }

    .alert(
      "删除这篇文章？", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
      presenting: deleting
    ) { a in
      Button("删除", role: .destructive) { mutate(String(a.id)) }
      Button("取消", role: .cancel) {}
    }
    .message($message)
    if let list {
      if list.articles.isEmpty { Text("没有符合条件的文章。").foregroundStyle(Color.muted) }
      ForEach(Array(list.articles.enumerated()), id: \.element.id) { i, a in
        if i == 0 || group(a) != group(list.articles[i - 1]) { Heading(group(a)).padding(.bottom, -4) }
        Button {
          reader = .article(a.id)
        } label: {
          VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .firstTextBaseline) {
              Text(a.title.plain).font(.mincho(19)).foregroundStyle(a.read ? Color.muted : Color.ink)
              Spacer()
              if a.read { Mark(text: "読了", level: true) }
            }
            Text(a.excerpt.plain.components(separatedBy: .newlines).map(\.trim).joined()).lineSpacing(4).font(.subheadline).foregroundStyle(Color.muted)
              .lineLimit(2)
            HStack(spacing: 10) {
              if !a.read { Circle().fill(Color.shu).frame(width: 5, height: 5) }
              Text("\(a.length) 字").font(.caption).foregroundStyle(Color.muted)
              if position(a.id) > 0 { Meter(value: position(a.id), width: 48) }
            }
            Hairline().padding(.top, 8)
          }.multilineTextAlignment(.leading).contentShape(Rectangle())
        }.buttonStyle(.press).arrive(i).contextMenu {
          Button("打开") { reader = .article(a.id) }
          Button("编辑") {
            Task {
              do { editing = try await api.get("articles/\(a.id)") } catch {
                message = error.localizedDescription
              }
            }
          }
          Button(a.read ? "标成没读" : "标成读过") { mutate("read", ["ids": [a.id], "read": !a.read]) }
          Menu("挪到…") {
            Button("未归档") { mutate("move", ["ids": [a.id], "folderId": NSNull()]) }
            ForEach(folders) { f in
              Button(f.name) { mutate("move", ["ids": [a.id], "folderId": f.id]) }
            }
          }
          Button("删除", role: .destructive) { deleting = a }
        }
      }
      if list.page + 1 < list.totalPages {
        Button("加载更多") { Task { await load(list.page + 1) } }.disabled(working)
      }
    }
    if working {
      if list == nil {
        Skeleton(rows: 4)
      } else {
        ProgressView().frame(maxWidth: .infinity)
      }
    }
  }
  func group(_ a: ArticleSummary) -> String {
    let c = Calendar(identifier: .iso8601)
    let weeks =
      c.dateComponents(
        [.weekOfYear],
        from: c.dateInterval(of: .weekOfYear, for: a.createdAt.instant ?? .distantPast)?.start
          ?? .now, to: .now
      ).weekOfYear ?? 0
    return weeks == 0 ? "这周" : weeks == 1 ? "上周" : "更早"
  }
}
struct ArticleEditor: View {
  @Environment(\.dismiss) var dismiss
  var article: Article?
  @State var title = ""
  @State var content = ""
  @State var url = ""
  @State var message = ""
  @State var saving = false
  var body: some View {
    NavigationStack {
      Form {
        TextField("标题", text: $title)
        TextField("原文链接（可选）", text: $url)
        Section("正文 · 保存时加上振假名") { TextEditor(text: $content).frame(minHeight: 260) }
      }
      .paper().navigationTitle(article == nil ? "存一篇" : "编辑文章").toolbar {
        ToolbarItem(placement: .cancellationAction) { Button("取消") { dismiss() } }
        ToolbarItem(placement: .confirmationAction) {
          Button(saving ? "注音中…" : "保存") { save() }.disabled(
            saving || title.trim.isEmpty || content.trim.isEmpty)
        }
      }.message($message).onAppear {
        title = article?.title ?? ""
        content = article?.body ?? ""
        url = article?.sourceUrl ?? ""
      }
    }
  }
  func save() {
    saving = true
    Task {
      defer { saving = false }
      do {
        var body = content
        if article?.body != content {
          var rest = content.plain[...]
          body = ""
          while !rest.isEmpty {
            let chunk = String(rest.prefix(700))
            rest = rest.dropFirst(chunk.count)
            let result: [String: String] = try await api.get("furigana", "POST", ["text": chunk])
            body += result["text"] ?? chunk
          }
        }
        try await api.send(
          "articles" + (article.map { "/\($0.id)" } ?? ""), article == nil ? "POST" : "PUT",
          ["title": title, "body": body, "sourceUrl": url])
        dismiss()
      } catch { message = error.localizedDescription }
    }
  }
}

/// A book jacket in the prototype's manner: a quiet colour, a spine shadow, the title set vertically.
struct Jacket: View {
  let title: String
  var seed = 0
  static let palettes: [(Int, Int, Int)] = [
    (0x24304a, 0xf4eee2, 0xf1e6c8), (0xfaf6ee, 0x2a2723, 0xae4029), (0xe4eadb, 0x2f3a2c, 0xd98f86),
    (0xdde6ec, 0x26456e, 0xae4029), (0xeadcc4, 0x4a3a24, 0xb88a4a),
  ]
  var body: some View {
    let (bg, ink, accent) = Self.palettes[abs(seed) % Self.palettes.count]
    ZStack(alignment: .topTrailing) {
      Color(uiColor: UIColor(hex: bg))
      Circle().fill(Color(uiColor: UIColor(hex: accent))).frame(width: 22, height: 22)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading).padding(14)
      Text(title.prefix(14).map(String.init).joined(separator: "\n")).font(.mincho(15))
        .lineSpacing(0).multilineTextAlignment(.center)
        .foregroundStyle(Color(uiColor: UIColor(hex: ink))).padding(.top, 12).padding(.trailing, 12)
      Rectangle().fill(.black.opacity(0.07)).frame(width: 6)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    .clipShape(UnevenRoundedRectangle(topLeadingRadius: 3, bottomLeadingRadius: 3, bottomTrailingRadius: 8, topTrailingRadius: 8))
    .shadow(color: .black.opacity(0.08), radius: 1, y: 1)
    .shadow(color: .black.opacity(0.14), radius: 10, y: 8)
    .accessibilityHidden(true)
  }
}

import SwiftUI

struct ReadingPage: View {
  @State var reader: ReadingSource?
  @State var segment = 0
  @State var creating = false
  @State var refresh = 0
  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 15, pinnedViews: [.sectionHeaders]) {
        Header("读") {
          if segment != 2 {
            Button {
              creating = true
            } label: {
              Image(systemName: "plus").font(.title2)
            }.accessibilityLabel("存一篇")
          }
        }
        Section {
          switch segment {
          case 0: Articles(reader: $reader).id(refresh)
          case 1: MediaShelf(selected: $reader)
          default: LibraryPage()
          }
        } header: {
          Picker("读", selection: $segment) {
            Text("阅读").tag(0)
            Text("多読").tag(1)
            Text("资料").tag(2)
          }.pickerStyle(.segmented).padding(.vertical, 6).background(.regularMaterial, in: .capsule)
        }
      }.padding(20)
    }.paper().navigationDestination(item: $reader) { Reader(source: $0) }.sheet(
      isPresented: $creating,
      onDismiss: {
        refresh += 1
        segment = 0
      }
    ) { ArticleEditor() }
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
      if page == 0 {
        list = result
      } else {
        list?.articles += result.articles
        list?.page = result.page
      }
    } catch { if !Task.isCancelled { message = error.localizedDescription } }
  }
  func refresh() async {
    await load()
    stats = try? await api.get("articles/stats")
    let read: ArticleList? = try? await api.get("articles?page=0&size=1&read=true")
    readCount = read?.total ?? 0
    books = (try? await api.get("books")) ?? []
    let grouping: FolderListing? = try? await api.get("folders?kind=ARTICLE")
    folders = grouping?.folders ?? []
    let id = UserDefaults.standard.integer(forKey: key)
    if id > 0 { resume = try? await api.get("articles/\(id)") } else { resume = nil }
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
        Text("\(stats.count) 篇　 ·　\(stats.chars) 字　 ·　\(readCount) 读过").font(.caption)
          .foregroundStyle(Color.muted)
      }
      if let id = resume?.id ?? list?.articles.first(where: { !$0.read })?.id {
        let item = list?.articles.first { $0.id == id }
        Button {
          reader = .article(id)
        } label: {
          VStack(alignment: .leading, spacing: 13) {
            Text(resume == nil ? "还没读" : "続きから").font(.caption).tracking(3)
            Text((resume?.title ?? item?.title ?? "").plain).font(.mincho(24))
              .multilineTextAlignment(
                .leading)
            HStack {
              Text("\(Int(position(id)*100))%").font(.caption)
              Spacer()
              Text(resume == nil ? "开始读 →" : "接着读 →").foregroundStyle(Color.ai)
            }
            ProgressView(value: position(id))
          }.panel()
        }.buttonStyle(.plain)
      }
      if !books.isEmpty {
        Heading("我的书")
        Ribbon {
          ForEach(books) { b in
            Button {
              reader = .book(b, b.position.chapter)
            } label: {
              VStack(alignment: .leading) {
                Text(b.title.plain).font(.mincho(17)).lineLimit(3)
                Spacer()
                Text(b.finishedAt == nil ? "第 \(b.position.chapter+1) 章" : "読了").font(.caption)
              }
              .padding(12).frame(width: 116, height: 143).background(
                Color.ai.opacity(0.1), in: .rect(cornerRadius: 8)
              ).overlay(alignment: .leading) { Rectangle().fill(Color.ai).frame(width: 3) }
            }
          }
        }
      }
      HStack {
        Picker("状态", selection: $filter) {
          Text("全部").tag(0)
          Text("未读").tag(1)
          Text("已读").tag(2)
        }.pickerStyle(.segmented)
        Picker("集", selection: $folder) {
          Text("全部的集").tag(Int?.none)
          Text("未归档").tag(Optional(0))
          ForEach(folders) { Text($0.name).tag(Optional($0.id)) }
        }
      }
      TextField("搜标题", text: $search).textFieldStyle(.roundedBorder)
    }.task { await refresh() }.task(id: params) {
      if list != nil {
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
        if i == 0 || group(a) != group(list.articles[i - 1]) { Heading(group(a)) }
        Button {
          reader = .article(a.id)
        } label: {
          VStack(alignment: .leading, spacing: 8) {
            HStack {
              if !a.read { Circle().fill(Color.shu).frame(width: 6, height: 6) }
              Text(a.title.plain).font(.mincho(19))
              Spacer()
              if a.read { Mark(text: "読了", level: true) }
            }
            Text(a.excerpt.plain).lineSpacing(4).font(.subheadline).foregroundStyle(Color.muted)
              .lineLimit(2)
            Text("\(a.length) 字").font(.caption)
            if position(a.id) > 0 { ProgressView(value: position(a.id)) }
          }.multilineTextAlignment(.leading).panel()
        }.buttonStyle(.plain).contextMenu {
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
    if working { ProgressView() }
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

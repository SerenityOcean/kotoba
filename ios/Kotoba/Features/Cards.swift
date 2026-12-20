import SwiftUI
import UniformTypeIdentifiers

extension Card {
  var fresh: Bool { repetitions == 0 && lapses == 0 }
  var due: Bool { !fresh && (dueAt.instant ?? .distantPast) <= Date() }
  func matches(_ index: Int) -> Bool {
    switch index {
    case 1: return due
    case 2: return fresh
    case 3: return !fresh && !due
    case 4: return lapses >= 3
    default: return true
    }
  }
  var status: String {
    if fresh { return "新卡" }
    if due { return "待复习" }
    let d = Day.between(.now, dueAt.instant ?? .now)
    return d == 0 ? "今天" : d == 1 ? "明天" : "\(d) 天后"
  }
  var gist: String {
    for part in (back ?? "").plain.components(separatedBy: CharacterSet(charactersIn: "｜|\n")) {
      var s = part.trim
      for r in (reading ?? "").components(separatedBy: "／")
      where !r.isEmpty && (s == r || s.hasPrefix(r + " ")) { s = String(s.dropFirst(r.count)).trim }
      if !s.isEmpty
        && s.range(
          of:
            #"^(?:(?:名詞|動詞|自動詞|他動詞|形容詞|い形容詞|な形容詞|形容動詞|副詞|連体詞|接続詞|感動詞|助詞|助動詞|代名詞|サ変|五段|一段|カ変|接尾辞|接頭辞|名|動|形|一段动词|五段动词|名词)[・･、/／\s]*)+$"#,
          options: .regularExpression) == nil
      {
        return s
      }
    }
    return ""
  }
}
struct DailyLimit: View {
  @Environment(AppState.self) var state
  @State var show = false
  @State var value = ""
  @State var message = ""
  func set(_ n: Int?) {
    Task {
      do {
        try await api.send("study-settings", "PUT", ["dailyNewLimit": n as Any? ?? NSNull()])
        state.changed()
      } catch { message = error.localizedDescription }
    }
  }
  var body: some View {
    Button("每天学 \(state.stats?.dailyNewLimit.map(String.init) ?? "不限") 个新词 ›") {
      value = state.stats?.dailyNewLimit.map(String.init) ?? ""
      show = true
    }.font(.subheadline).foregroundStyle(Color.ai)
      .alert("每天学几个新词？", isPresented: $show) {
        TextField("0 表示只复习旧卡", text: $value).keyboardType(.numberPad)
        Button("保存") { if let n = Int(value) { set(n) } }.disabled((Int(value) ?? -1) < 0)
        Button("不限") { set(nil) }
        Button("取消", role: .cancel) {}
      }.message($message)
  }
}
struct CardsPage: View {
  @Environment(AppState.self) var state
  @State var deck: Deck?
  @State var decks = [Deck]()
  @State var cards = [Card]()
  @State var status = 0
  @State var search = ""
  @State var detail: Card?
  @State var deleting: Card?
  @State var editing = false
  @State var creating = false
  @State var managing = false
  @State var reviewing = false
  @State var message = ""
  @State var loading = true
  let filters = ["全部", "旧卡到期", "新卡", "学习中", "难记"]
  var visible: [Card] {
    cards.filter { card in
      card.matches(status)
        && (search.isEmpty
          || [card.front, card.back ?? "", card.reading ?? ""].joined()
            .localizedCaseInsensitiveContains(search))
    }
  }
  func load() async {
    loading = true
    do {
      let list: [Deck] = try await api.get("decks?" + zone)
      let active = list.first { $0.id == deck?.id }
      let results: [Card] = try await api.get("cards" + (active.map { "?deckId=\($0.id)" } ?? ""))
      try Task.checkCancellation()
      decks = list
      deck = active
      cards = results
    } catch {
      if Task.isCancelled { return }
      message = error.localizedDescription
    }
    loading = false
  }
  func fill() {
    Task {
      do {
        var n = 0
        var after = ""
        repeat {
          let r: ReadingFill = try await api.get("cards/readings/fill" + after, "POST")
          n += r.filled
          after = r.nextAfterId.map { "?afterId=\($0)" } ?? ""
        } while !after.isEmpty
        message = "补上了 \(n) 张"
        state.changed()
      } catch { message = error.localizedDescription }
    }
  }
  var body: some View {
    List {
      Section {
        VStack(alignment: .leading, spacing: 13) {
          Header("卡片") {
            Menu {
              Button("管理包 / 文本和 Anki 导入") { managing = true }
              Button("补读音") { fill() }
            } label: {
              Image(systemName: "ellipsis.circle").font(.title2)
            }
            Button {
              creating = true
            } label: {
              Image(systemName: "plus").font(.title2)
            }.accessibilityLabel("新卡片")
          }
          if let stats = state.stats { today(stats) }
          Ribbon {
            Button {
              deck = nil
            } label: {
              Text("全部 \(state.stats?.totalCards ?? 0)").chip(deck == nil)
            }
            ForEach(decks) { d in
              Button {
                deck = d
              } label: {
                Text(d.name + " \(d.cardCount) · 到期 \(d.dueCount)").chip(deck?.id == d.id)
              }
            }
          }
          Ribbon {
            ForEach(filters.indices, id: \.self) { i in
              Button {
                status = i
              } label: {
                Text(filters[i] + " \(cards.filter{$0.matches(i)}.count)").font(.footnote).padding(
                  .vertical, 8
                ).foregroundStyle(i == status ? Color.ai : Color.muted).overlay(alignment: .bottom)
                { if i == status { Rectangle().fill(Color.ai).frame(height: 2) } }
              }
            }
          }
          HStack {
            Image(systemName: "magnifyingglass")
            TextField("搜索正面、背面或读音", text: $search)
            if !search.isEmpty { Button("清空") { search = "" } }
          }.font(.subheadline).padding(10).background(Color.kami, in: .rect(cornerRadius: 12))
        }.listRowSeparator(.hidden)
        if loading {
          ProgressView()
        } else if visible.isEmpty {
          Text(cards.isEmpty ? "还没有卡片。查词或拆解文章时可以存成卡片。" : "没有符合条件的卡片。").foregroundStyle(Color.muted)
        }
        ForEach(visible) { card in
          Button {
            editing = false
            detail = card
          } label: {
            HStack {
              VStack(alignment: .leading, spacing: 6) {
                Text(card.front.plain).font(.mincho(21))
                if let reading = card.reading {
                  Text(reading).font(.caption).foregroundStyle(Color.muted)
                }
                Text(card.gist).font(.subheadline).foregroundStyle(Color.muted).lineLimit(2)
              }
              Spacer()
              Text(card.status).font(.caption).foregroundStyle(card.due ? Color.ai : Color.muted)
            }
          }.buttonStyle(.plain).swipeActions(allowsFullSwipe: false) {
            Button("删除", role: .destructive) { deleting = card }
            Button("编辑") {
              editing = true
              detail = card
            }.tint(.gray)
          }
        }
      }.listRowBackground(Color.clear)
    }.listStyle(.plain).paper().refreshable {
      await state.refresh()
      await load()
    }
    .task(id: "\(deck?.id ?? 0)-\(state.revision)") { await load() }
    .sheet(item: $detail) { c in
      CardSheet(card: c, decks: decks, selected: deck?.id, editing: editing).presentationDetents([
        .medium, .large,
      ])
    }
    .sheet(isPresented: $creating) {
      CardSheet(card: nil, decks: decks, selected: deck?.id, editing: true)
    }
    .sheet(isPresented: $managing) { DeckSheet(decks: decks, initial: deck) }
    .fullScreenCover(isPresented: $reviewing, onDismiss: { state.changed() }) { Review(deck: deck) }
    .alert(
      "删除这张卡？", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
      presenting: deleting
    ) { c in
      Button("删除", role: .destructive) {
        Task {
          do {
            try await api.send("cards/\(c.id)", "DELETE")
            state.changed()
          } catch { message = error.localizedDescription }
        }
      }
      Button("取消", role: .cancel) {}
    } message: { _ in
      Text("复习记录也会一起删掉")
    }
    .message($message)
  }
  func today(_ s: Stats) -> some View {
    let n = deck?.dueCount ?? s.dueToday
    return VStack(alignment: .leading, spacing: 9) {
      HStack {
        Text(deck == nil ? "今日" : "这个包").font(.mincho())
        Spacer()
        Text("今天已复习 \(s.reviewedToday)").font(.caption)
      }
      HStack(alignment: .firstTextBaseline) {
        Text("\(n)").font(.mincho(46)).foregroundStyle(Color.ai)
        Text("待复习")
        Spacer()
        if deck == nil { Text("旧卡 \(s.dueReviews) · 新词 \(s.newToday)").font(.caption) }
      }
      if deck == nil { DailyLimit() }
      if n > 0 {
        Button {
          reviewing = true
        } label: {
          Text(deck == nil ? "开始复习" : "复习这个包").actionLabel()
        }.buttonStyle(.plain)
      } else if s.totalCards > 0 {
        Text(deck == nil ? "今日已清空，明天再来。" : "这个包今天清空了。").font(.footnote)
      }
    }.panel()
  }
}
struct CardSheet: View {
  @Environment(AppState.self) var state
  @Environment(\.dismiss) var dismiss
  let card: Card?
  let decks: [Deck]
  @State var selected: Int?
  @State var editing: Bool
  @State private var front = ""
  @State private var back = ""
  @State private var reading = ""
  @State private var message = ""
  @State private var busy = false
  @State private var deleting = false
  func save(_ delete: Bool = false) {
    guard !busy else { return }
    busy = true
    Task {
      defer { busy = false }
      do {
        if let card {
          try await api.send(
            "cards/\(card.id)", delete ? "DELETE" : "PUT",
            delete ? nil : ["front": front, "back": back, "reading": reading])
        } else {
          try await api.send(
            "cards" + (selected.map { "?deckId=\($0)" } ?? ""), "POST",
            ["front": front, "back": back])
        }
        state.changed()
        dismiss()
      } catch { message = error.localizedDescription }
    }
  }
  var body: some View {
    NavigationStack {
      Form {
        if editing {
          Section("正面") { TextField("勉強[べんきょう]", text: $front, axis: .vertical) }
          if card != nil { TextField("读音", text: $reading) }
          Section("背面") { TextField("学习", text: $back, axis: .vertical).lineLimit(3...12) }
          if card == nil {
            Picker("存到", selection: $selected) {
              Text("默认包").tag(Int?.none)
              ForEach(decks) { Text($0.name).tag(Optional($0.id)) }
            }
          }
        } else if let card {
          Section {
            Text(card.front.plain).font(.mincho(30))
            Text(reading)
            RubyText(text: back)
          }
          Section {
            Text("复习 \(card.repetitions) 次 · 忘过 \(card.lapses) 次")
            Text("下次 " + (card.dueAt.instant?.formatted() ?? card.dueAt))
          }
          Button("删除", role: .destructive) { deleting = true }
        }
      }.paper().navigationTitle(card == nil ? "新卡片" : "卡片").navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) { Button("关闭") { dismiss() } }
          ToolbarItem(placement: .confirmationAction) {
            Button(editing ? "保存" : "编辑") { if editing { save() } else { editing = true } }
              .disabled(busy || (editing && front.trim.isEmpty))
          }
        }
        .alert("删除这张卡？复习记录也会一起删掉", isPresented: $deleting) {
          Button("删除", role: .destructive) { save(true) }
          Button("取消", role: .cancel) {}
        }
        .onAppear {
          front = card?.front ?? ""
          back = card?.back ?? ""
          reading = card?.reading ?? ""
        }.message($message)
    }
  }
}
struct DeckSheet: View {
  @Environment(AppState.self) var state
  @Environment(\.dismiss) var dismiss
  let decks: [Deck]
  let initial: Deck?
  @State var name = ""
  @State var rows = ""
  @State var message = ""
  @State var selected: Deck?
  @State var deleting = false
  @State var busy = false
  @State var choosing = false
  @State var models = [Anki.NoteType]()
  @State var noteType = 0
  @State var front = 0
  @State var back = 1
  func readPackage(_ url: URL) {
    busy = true
    Task {
      defer { busy = false }
      do {
        let values = try await Task.detached(priority: .userInitiated) { try Anki.load(url) }.value
        front = 0
        back = 1
        noteType = 0
        models = values
      } catch { message = error.localizedDescription }
    }
  }
  @ViewBuilder var package: some View {
    Section("Anki 牌组") {
      Button("选择 .apkg 文件") { choosing = true }
      Text("请用「支持旧版 Anki」导出。只读取文字，每次最多 5000 条，不含录音和图片。").font(.footnote).foregroundStyle(
        Color.muted)
      if models.indices.contains(noteType) {
        let model = models[noteType]
        Picker("类型", selection: $noteType) {
          ForEach(models.indices, id: \.self) { i in Text(models[i].name).tag(i) }
        }.onChange(of: noteType) {
          front = 0
          back = 1
        }
        ForEach(["正面", "背面"], id: \.self) { label in
          Picker(label, selection: label == "正面" ? $front : $back) {
            ForEach(model.fields.indices, id: \.self) { i in Text(model.fields[i]).tag(i) }
          }
        }
        if let row = model.rows.first, row.indices.contains(front), row.indices.contains(back) {
          Text(Anki.plain(row[front])).font(.mincho(21))
          Text(Anki.plain(row[back])).lineLimit(6)
        }
        Button("导入这组笔记（\(model.rows.count) 条）") { perform("anki") }.disabled(front == back)
      }
    }
  }
  func perform(_ mode: String) {
    guard !busy else { return }
    busy = true
    Task {
      defer { busy = false }
      do {
        if mode == "import" || mode == "anki" {
          let cards =
            mode == "anki"
            ? models[noteType].cards(front, back)
            : rows.split(separator: "\n").compactMap { line -> [String: String]? in
              let parts = line.split(maxSplits: 1, whereSeparator: { $0 == "\t" || $0 == "," })
              return parts.count == 2 ? ["front": String(parts[0]), "back": String(parts[1])] : nil
            }
          guard !cards.isEmpty else { throw Problem("一行一张，正反面用 Tab 或逗号分隔") }
          guard cards.count <= 5000,
            cards.allSatisfy({
              ($0["front"]?.utf16.count ?? 0) <= 500 && ($0["back"]?.utf16.count ?? 0) <= 5000
            })
          else { throw Problem("一次最多导入 5000 张，正面最多 500 字，背面最多 5000 字。") }
          var payload: [String: Any] = ["cards": cards]
          if let selected { payload["deckName"] = selected.name }
          let r: ImportResult = try await api.get("cards/import", "POST", payload)
          message = "导入 \(r.imported) 张，跳过 \(r.skipped) 张"
          if mode == "anki" { models = [] } else { rows = "" }
        } else {
          try await api.send(
            "decks" + (selected.map { "/\($0.id)" } ?? ""), mode,
            mode == "DELETE" ? nil : ["name": name.trim])
          dismiss()
        }
        state.changed()
      } catch { message = error.localizedDescription }
    }
  }
  var body: some View {
    NavigationStack {
      Form {
        Picker("包", selection: $selected) {
          Text("默认包 / 新建").tag(Deck?.none)
          ForEach(decks) { Text($0.name).tag(Optional($0)) }
        }
        Section("管理包") {
          TextField("包名", text: $name)
          Button(selected == nil ? "新建" : "重命名") { perform(selected == nil ? "POST" : "PATCH") }
            .disabled(name.trim.isEmpty)
          if selected != nil { Button("删除包", role: .destructive) { deleting = true } }
        }
        package
        Section("粘贴导入 · 一行一张") {
          TextField("正面，背面（用英文逗号或 Tab）", text: $rows, axis: .vertical).lineLimit(4...12)
          Button("导入") { perform("import") }.disabled(rows.trim.isEmpty)
        }
      }.disabled(busy).paper().navigationTitle("包与导入").toolbar { Button("完成") { dismiss() } }
        .fileImporter(
          isPresented: $choosing, allowedContentTypes: [UTType(filenameExtension: "apkg") ?? .data]
        ) { result in
          do { readPackage(try result.get()) } catch { message = error.localizedDescription }
        }
        .onAppear { selected = initial }.message($message).alert(
          "确认删除这个包和其中的卡片？", isPresented: $deleting
        ) {
          Button("删除", role: .destructive) { perform("DELETE") }
          Button("取消", role: .cancel) {}
        }
    }
  }
}

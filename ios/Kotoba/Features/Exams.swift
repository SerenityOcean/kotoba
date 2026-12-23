import SwiftUI

extension ExamSummary {
  var wrong: Int { (lastAttempt?.graded ?? 0) - (lastAttempt?.correct ?? 0) }
  var stale: Bool { wrong > 0 && (reviewedAt ?? "") < (lastAttempt?.submittedAt ?? "") }
  var ongoing: Bool { answeredCount > 0 && answeredCount < questionCount }
  var period: (String, Int, String) {
    guard let match = title.firstMatch(of: /(\d{4})\s*年\s*(\d{1,2})\s*月/), let month = Int(match.2)
    else { return ("其他", 0, title) }
    let series = String(title[..<match.range.lowerBound]).trim
    let label = String(title[match.range.upperBound...]).trim
    return (
      series + " " + String(match.1) + String(format: ".%02d", month), month,
      label.isEmpty ? title : label
    )
  }
  func matches(_ index: Int) -> Bool {
    switch index {
    case 1: attemptCount == 0 && answeredCount == 0
    case 2: ongoing
    case 3: wrong > 0
    case 4: stale
    default: true
    }
  }
}
struct ExamsPage: View {
  @State var items = [ExamSummary]()
  @State var folders = [Folder]()
  @State var filter = 0
  @State var order = 0
  @State var keyword = ""
  @State var message = ""
  @State var editing: ExamSummary?
  @State var deleting: ExamSummary?
  @State var title = ""
  @State var loading = true
  let names = ["全部", "没做", "做到一半", "有错题", "待复习"]
  var groups: [[ExamSummary]] {
    let shown = items.filter {
      $0.matches(filter) && (keyword.isEmpty || $0.title.localizedCaseInsensitiveContains(keyword))
    }
    let grouped = Dictionary(grouping: shown) { $0.period.0 }
    func key(_ rows: [ExamSummary]) -> String {
      if order == 0 {
        let text = rows.first?.period.0 ?? ""
        return text == "其他" ? "" : String(text.suffix(7)) + text
      }
      return rows.map {
        order == 1
          ? $0.createdAt : max($0.progressUpdatedAt ?? "", $0.lastAttempt?.submittedAt ?? "")
      }.max() ?? ""
    }
    return grouped.values.sorted { key($0) > key($1) }.map {
      $0.sorted { $0.period.2.contains("言語知識") && !$1.period.2.contains("言語知識") }
    }
  }
  @State var loadedAt = Date.distantPast
  /// Coming back to the tab keeps what is on screen; the server is asked again after a minute.
  func appear() async {
    if Date().timeIntervalSince(loadedAt) < 60 { return }
    await load()
  }
  func load() async {
    defer { loading = false }
    do {
      async let exams: [ExamSummary] = api.get("exams")
      async let f: FolderListing = api.get("folders?kind=EXAM")
      items = try await exams
      folders = try await f.folders
      loadedAt = .now
    } catch { if !Task.isCancelled { message = error.localizedDescription } }
  }
  func change(_ path: String, _ method: String, _ body: [String: Any]? = nil) {
    Task {
      do {
        try await api.send("exams/" + path, method, body)
        await load()
      } catch { message = error.localizedDescription }
    }
  }
  var overview: some View {
    VStack(alignment: .leading, spacing: 15) {
      Header("应试") {
        Menu {
          Picker("排序", selection: $order) {
            Text("按考期").tag(0)
            Text("最近导入").tag(1)
            Text("最近做过").tag(2)
          }
        } label: {
          Image(systemName: "arrow.up.arrow.down")
        }
      }
      let attempts = items.compactMap { $0.lastAttempt }
      let graded = attempts.reduce(0) { $0 + $1.graded }
      let correct = attempts.reduce(0) { $0 + $1.correct }
      Text(
        "\(items.count) 份卷子　\(graded==0 ? "—":String(correct*100/graded)+"%") 正确率　\(items.reduce(0){$0+$1.wrong}) 道错题　\(items.filter{$0.stale}.count) 待复习"
      ).font(.caption).foregroundStyle(Color.muted).padding(.top, -6)
      if let next = items.filter({ $0.ongoing }).max(by: {
        ($0.progressUpdatedAt ?? "") < ($1.progressUpdatedAt ?? "")
      }) ?? items.first(where: { $0.matches(1) }) {
        NavigationLink {
          ExamPage(id: next.id)
        } label: {
          VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 6) {
              Image(systemName: "bookmark.fill").foregroundStyle(Color.shu)
              Text(next.ongoing ? "接着练习" : "还没做").tracking(2)
            }.font(.caption).opacity(0.8)
            Text(next.title).font(.mincho(23)).multilineTextAlignment(.leading)
            HStack(spacing: 10) {
              Meter(
                value: Double(next.answeredCount) / Double(max(next.questionCount, 1)), width: 70,
                tint: .yoruInk)
              Text("已答 \(next.answeredCount) / \(next.questionCount)").font(.caption)
                .monospacedDigit().opacity(0.75)
              Spacer()
              HStack(spacing: 6) {
                Text(next.ongoing ? "继续答题" : "开始做")
                Image(systemName: "arrow.right")
              }.font(.subheadline.weight(.medium))
            }
          }.hero()
        }.buttonStyle(.press)
      }
      VStack(spacing: 0) {
        Tabs(
          items: names, counts: names.indices.map { i in i == 0 ? items.count : items.filter { $0.matches(i) }.count },
          selection: $filter, size: 15)
        Hairline()
      }
      SearchField(hint: "搜卷子", text: $keyword)
    }
  }
  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 16) {
        overview
        if loading {
          Skeleton(rows: 3).padding(.top, 12)
        } else if groups.isEmpty {
          VStack(spacing: 12) {
            Fox(size: 64).opacity(0.85)
            Text(items.isEmpty ? "书桌上还没有卷子" : "没有符合的卷子").font(.song(19)).tracking(1)
            if items.isEmpty {
              Text("在网页版导入试卷后，会出现在这里，按考期归好。").font(.footnote)
                .foregroundStyle(Color.muted).multilineTextAlignment(.center)
            }
          }.frame(maxWidth: .infinity).padding(.top, 56)
        }
        ForEach(groups, id: \.self) { group in
          if let first = group.first {
            VStack(alignment: .leading, spacing: 0) {
              let season = first.period.1 % 12 / 3
              HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text(first.period.0).font(.mincho(21))
                Text(["冬", "春", "夏", "秋"][season]).font(.mincho(13))
                  .foregroundStyle([Color.ai, .shu, Color.pair(0x5d7a52, 0x9cc08f), Color(red: 0.72, green: 0.48, blue: 0.2)][season])
                Spacer()
              }.padding(.bottom, 6)
              ForEach(group) { e in row(e) }
            }.panel().arrive()
          }
        }
      }.padding(.horizontal, 24).padding(.vertical, 12)
    }.paper().task { await appear() }.refreshable { await load() }.message($message)
      .alert(
        "改标题", isPresented: Binding(get: { editing != nil }, set: { if !$0 { editing = nil } }),
        presenting: editing
      ) { e in
        TextField("标题", text: $title)
        Button("保存") { change("\(e.id)/title", "PUT", ["title": title]) }
        Button("取消", role: .cancel) {}
      }
      .alert(
        "删除卷子和做题记录？",
        isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
        presenting: deleting
      ) { e in
        Button("删除", role: .destructive) { change(String(e.id), "DELETE") }
        Button("取消", role: .cancel) {}
      }
  }
  func row(_ e: ExamSummary) -> some View {
    NavigationLink {
      ExamPage(id: e.id)
    } label: {
      VStack(alignment: .leading, spacing: 8) {
        Hairline()
        HStack(alignment: .center, spacing: 10) {
          Mark(text: e.period.2)
          if e.reviewedAt != nil { Mark(text: "复习过", level: true) }
          Spacer()
          if e.ongoing {
            Text("接着做").font(.subheadline).foregroundStyle(Color.ai)
          }
          Image(systemName: "chevron.right").font(.caption).foregroundStyle(Color.muted)
        }.padding(.top, 6)
        HStack(spacing: 10) {
          Meter(value: Double(e.answeredCount) / Double(max(e.questionCount, 1)), width: 48)
          Text("已答 \(e.answeredCount) / \(e.questionCount)")
          if let a = e.lastAttempt { Text("上次 \(a.correct)/\(a.graded) · 错 \(e.wrong) 题") }
        }.foregroundStyle(Color.muted).font(.caption).monospacedDigit().padding(.bottom, 6)
      }.contentShape(Rectangle())
    }.buttonStyle(.press).contextMenu {
      Button("改标题") {
        title = e.title
        editing = e
      }
      Menu("挪到…") {
        Button("未归档") { change("move", "POST", ["ids": [e.id], "folderId": NSNull()]) }
        ForEach(folders) { f in
          Button(f.name) { change("move", "POST", ["ids": [e.id], "folderId": f.id]) }
        }
      }
      Button(e.reviewedAt == nil ? "盖「复习过」的章" : "撤掉复习章") {
        change("\(e.id)/reviewed", e.reviewedAt == nil ? "PUT" : "DELETE")
      }
      Button("删除", role: .destructive) { deleting = e }
    }
  }
}
@MainActor @Observable final class ExamSession {
  var exam: Exam?
  var highlights = [String: [HighlightRange]]()
  private var uploading = false
  func paint(_ key: String, _ values: [HighlightRange]) {
    highlights[key] = values.isEmpty ? nil : values
    guard !demo, !uploading, let exam else { return }
    uploading = true
    Task {
      defer { uploading = false }
      do {
        while true {
          let snapshot = highlights
          let json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(snapshot))
          try await api.send("exams/\(exam.id)/highlights", "PUT", ["highlights": json])
          if snapshot == highlights { break }
        }
      } catch { message = "涂色还没有同步，" + error.localizedDescription }
    }
  }
  var answers = [String: Int]()
  var marks = [String: Int]()
  var explanations = [String: QuestionExplanation]()
  var progress: ExamProgress?
  var recorded: Int?
  var start = Date()
  var saving = false
  var message = ""
  var conflict = false
  var demo = false
  var questions: [ExamQuestion] {
    exam?.content.sections.flatMap { $0.passages.flatMap { $0.questions } } ?? []
  }
  var complete: Bool {
    !questions.isEmpty && questions.allSatisfy { answers[String($0.number)] != nil }
  }
  func wrong(_ q: ExamQuestion) -> Bool {
    guard let a = answers[String(q.number)], let right = q.answer else { return false }
    return a != right
  }
  func load(_ id: Int) async {
    do {
      let result: Exam = try await api.get("exams/\(id)")
      exam = result
      progress = result.progress
      answers = progress?.answers ?? [:]
      recorded = progress?.recordedAttemptId
      highlights = result.highlights
      marks = result.marks
      explanations = result.explanations
      start = Date().addingTimeInterval(-Double(progress?.elapsedSeconds ?? 0))
      conflict = false
    } catch { message = error.localizedDescription }
  }
  func persist() {
    guard !saving, !demo, !conflict, let exam else { return }
    saving = true
    let elapsed = max(0, Int(Date().timeIntervalSince(start)))
    Task {
      defer { saving = false }
      do {
        let path = "exams/\(exam.id)"
        @MainActor func put() async throws {
          let body: [String: Any] = [
            "answers": answers, "elapsedSeconds": elapsed,
            "recordedAttemptId": recorded as Any? ?? NSNull(),
            "base": progress?.updatedAt as Any? ?? NSNull(),
          ]
          progress = try await api.get(path + "/progress", "PUT", body)
        }
        try await put()
        if complete && recorded == nil {
          let attempt: ExamAttempt = try await api.get(
            path + "/attempts", "POST", ["answers": answers, "elapsedSeconds": elapsed])
          self.exam?.attempts.insert(attempt, at: 0)
          recorded = attempt.id
          try await put()
          message = "做完了 · 答对 \(attempt.correct) / \(attempt.graded)"
        }
      } catch {
        message = error.localizedDescription
        conflict = message.contains("另一台设备")
      }
    }
  }
  func mark(_ number: Int, _ level: Int) {
    guard let exam else { return }
    let key = String(number)
    let clear = marks[key] == level
    Task {
      do {
        if !demo {
          try await api.send(
            "exams/\(exam.id)/marks/\(number)", clear ? "DELETE" : "PUT",
            clear ? nil : ["level": level])
        }
        marks[key] = clear ? nil : level
      } catch { message = error.localizedDescription }
    }
  }
}
struct ExamLine: View {
  let model: ExamSession
  let anchor: String
  let text: String
  let study: Bool
  var size: CGFloat = 18
  @State var selected: Selection?
  var body: some View {
    RubyText(
      text: text, size: size, examMarks: study ? model.highlights[anchor] ?? [] : nil,
      saveExam: study ? { model.paint(anchor, $0) } : nil, examText: true,
      onSelect: { selected = $0 }
    )
    .sheet(item: $selected) { AnalysisSheet(item: $0) }
  }
}
struct ExamPage: View {
  let id: Int
  @State var model = ExamSession()
  @Environment(AppState.self) var state
  @State var wrongOnly = false
  @State var study = false
  @State var current = 0
  @State var reset = false
  @AppStorage("ruby") var ruby = 0
  var questions: [ExamQuestion] { model.questions }
  var body: some View {
    @Bindable var m = model
    ScrollViewReader { proxy in
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 22) {
          if let e = m.exam {
            Text(e.title).font(.mincho(22))
            if let score = e.attempts.first(where: { $0.id == m.recorded }) {
              VStack(alignment: .leading, spacing: 10) {
                Text("这次答对了").font(.caption)
                Text("\(score.correct) / \(score.graded)").font(.mincho(30)).foregroundStyle(
                  Color.ai)
                Text("用时 \(score.elapsedSeconds/60) 分 \(score.elapsedSeconds%60) 秒").font(.footnote)
                if e.attempts.count > 1 {
                  DisclosureGroup("历次成绩") {
                    ForEach(e.attempts) { a in
                      HStack {
                        Text(a.submittedAt.instant?.formatted() ?? "")
                        Spacer()
                        Text("\(a.correct) / \(a.graded)")
                      }
                    }
                  }
                }
              }.panel()
            }
            if m.conflict { Button("载入最新进度") { Task { await m.load(id) } } }
            if !wrongOnly { ForEach(e.content.preface, id: \.self) { Text($0).font(.footnote) } }
            ForEach(e.content.sections.indices, id: \.self) { i in
              let section = e.content.sections[i]
              ForEach(section.passages.indices, id: \.self) { j in
                let passage = section.passages[j]
                let qs = passage.questions.filter { !wrongOnly || m.wrong($0) }
                if !qs.isEmpty {
                  Heading(section.label + " " + section.name, passage.label)
                  ForEach(passage.blocks.indices, id: \.self) { k in
                    let block = passage.blocks[k]
                    if let label = block.mark {
                      Text(label).font(.caption).foregroundStyle(Color.muted)
                    }
                    ExamLine(model: m, anchor: "b.\(i).\(j).\(k)", text: block.text, study: study)
                  }
                  ForEach(qs, id: \.number) { q in
                    ExamRow(question: q, model: m, study: study, selected: { current = q.number })
                      .id(q.number)
                  }
                }
              }
            }
          } else {
            ProgressView()
          }
        }.padding(20)
      }.safeAreaInset(edge: .bottom) {
        VStack {
          Ribbon {
            ForEach(questions, id: \.number) { q in
              if !wrongOnly || m.wrong(q) {
                Button {
                  current = q.number
                  proxy.scrollTo(q.number, anchor: .top)
                } label: {
                  Text("\(q.number)").frame(width: 34, height: 34).background(
                    m.answers[String(q.number)] == nil
                      ? Color.clear : m.wrong(q) ? Color.shu : Color.ai, in: Circle()
                  ).foregroundStyle(m.answers[String(q.number)] == nil ? Color.ink : Color.kami)
                    .overlay(
                      Circle().stroke(current == q.number ? Color.ai : Color.clear, lineWidth: 2)
                        .padding(-2))
                }
              }
            }
          }
          HStack {
            Text("做了 \(m.answers.count) / \(questions.count)")
            if m.saving { ProgressView() }
            Spacer()
            Button(wrongOnly ? "全部" : "错题 \(questions.filter{m.wrong($0)}.count)") {
              wrongOnly.toggle()
            }
          }.font(.footnote)
        }.padding(13).glassEffect(.regular, in: .rect(cornerRadius: 24)).padding(.horizontal)
      }
      .task {
        m.demo = state.user?.demo == true
        await m.load(id)
        current = questions.first(where: { m.answers[String($0.number)] == nil })?.number ?? 0
        if current > 0 && !m.answers.isEmpty {
          try? await Task.sleep(for: .milliseconds(160))
          proxy.scrollTo(current, anchor: .top)
        }
      }
    }.paper().toolbar(.hidden, for: .tabBar).toolbar {
      Menu {
        Picker("振り仮名", selection: $ruby) {
          Text("全部").tag(0)
          Text("只注难字").tag(1)
          Text("隐藏").tag(2)
        }
        Toggle("学习模式", isOn: $study)
        Button("重新记成绩") {
          m.recorded = nil
          m.persist()
        }.disabled(!m.complete || m.saving || m.conflict)
        Button("清掉答案重做", role: .destructive) { reset = true }.disabled(m.saving || m.conflict)
      } label: {
        Image(systemName: "ellipsis")
      }
    }
    .message($m.message)
    .alert("清掉答案重做？难度标记会留着", isPresented: $reset) {
      Button("重做", role: .destructive) {
        m.answers = [:]
        m.recorded = nil
        m.start = Date()
        wrongOnly = false
        m.persist()
      }
      Button("取消", role: .cancel) {}
    }
  }
}
struct ExamRow: View {
  let question: ExamQuestion
  var model: ExamSession
  let study: Bool
  let selected: () -> Void
  @State var explaining = false
  @State var visible = false
  var key: String { String(question.number) }
  func explain() {
    if model.explanations[key] != nil {
      visible.toggle()
      return
    }
    guard let exam = model.exam else { return }
    explaining = true
    Task {
      defer { explaining = false }
      do {
        let x: QuestionExplanation = try await api.get(
          "exams/\(exam.id)/questions/\(key)/explanation", "POST")
        model.explanations[key] = x
        visible = true
      } catch { model.message = error.localizedDescription }
    }
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Mark(text: "問" + key)
      ExamLine(model: model, anchor: "q.\(key).s", text: question.stem, study: study)
      ForEach(question.extra.indices, id: \.self) { i in
        ExamLine(model: model, anchor: "q.\(key).e.\(i)", text: question.extra[i], study: study)
      }
      ForEach(question.choices.indices, id: \.self) { i in
        let chosen = model.answers[key] == i + 1
        let correct = model.answers[key] != nil && question.answer == i + 1
        Button {
          guard !model.saving, model.answers[key] == nil || chosen else { return }
          selected()
          model.answers[key] = chosen ? nil : i + 1
          model.recorded = nil
          model.persist()
        } label: {
          HStack {
            Text("\(i+1)")
            ExamLine(
              model: model, anchor: "q.\(key).c.\(i+1)", text: question.choices[i], study: study,
              size: 16
            ).allowsHitTesting(study).frame(maxWidth: .infinity, alignment: .leading)
            if correct {
              Text("正解").foregroundStyle(Color.ai)
            } else if chosen {
              Text("你选的").foregroundStyle(Color.shu)
            }
          }
          .padding(12).background(
            correct ? Color.ai.opacity(0.14) : chosen ? Color.shu.opacity(0.14) : Color.kami,
            in: .rect(cornerRadius: 12))
        }.accessibilityIdentifier("answer-\(key)-\(i+1)").disabled(model.saving || model.conflict)
          .buttonStyle(.press)
      }
      if model.answers[key] != nil && question.answer == nil { Text("这题讲义里没给答案") }
      Ribbon {
        ForEach(["简单", "一般", "难"].indices, id: \.self) { i in
          Button {
            model.mark(question.number, i + 1)
          } label: {
            Text(["简单", "一般", "难"][i]).chip(model.marks[key] == i + 1)
          }
        }
        Button(explaining ? "生成中…" : visible ? "收起解析" : "解析") { explain() }.disabled(explaining)
      }
      if visible, let x = model.explanations[key] {
        ExamLine(model: model, anchor: "x.\(key).p", text: x.point, study: study, size: 15)
        ExamLine(model: model, anchor: "x.\(key).r", text: x.reason, study: study)
        ForEach(x.choices, id: \.number) { c in
          let anchor = "x.\(key).\(c.number)"
          Mark(text: String(c.number))
          ExamLine(model: model, anchor: anchor + ".m", text: c.meaning, study: study, size: 16)
          ExamLine(model: model, anchor: anchor + ".v", text: c.verdict, study: study, size: 16)
          if let e = c.example {
            ExamLine(model: model, anchor: anchor + ".e", text: e, study: study)
            if let translation = c.exampleTranslation {
              ExamLine(
                model: model, anchor: anchor + ".t", text: translation, study: study, size: 15)
            }
          }
        }
      }
    }
  }
}

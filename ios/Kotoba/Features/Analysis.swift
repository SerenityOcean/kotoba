import SwiftUI

struct StudyPoint: Identifiable {
  let id = UUID()
  let group, front, back: String
  init(_ group: String, _ front: String, _ lines: String...) {
    self.group = group
    self.front = front
    back = lines.filter { !$0.trim.isEmpty }.joined(separator: "\n")
  }
}
extension AnalyzedSentence {
  var points: [StudyPoint] {
    var items = (words ?? []).map {
      StudyPoint("名词・副词", $0.surface, $0.reading, $0.partOfSpeech, $0.meaning, $0.note)
    }
    items += verbs.map {
      StudyPoint(
        "动词・形容词", $0.dictionaryForm, $0.reading, $0.meaning, $0.form, $0.explanation,
        $0.transitivity, $0.usage)
    }
    items += (loanwords ?? []).map {
      StudyPoint("外来语", $0.surface, $0.english, $0.origin, $0.meaning)
    }
    items += grammarPoints.map {
      StudyPoint("语法", $0.pattern, $0.meaning, $0.explanation, $0.example)
    }
    return items
  }
}
struct AnalysisSheet: View {
  @Environment(AppState.self) var state
  @Environment(\.dismiss) var dismiss
  let item: Selection
  @State var mode: String
  @State var points = [StudyPoint]()
  @State var selected = Set<UUID>()
  @State var decks = [Deck]()
  @State var deck: String?
  @State var translation = ""
  @State var problem = ""
  @State var message = ""
  @State var saving = false
  init(item: Selection) {
    self.item = item
    _mode = State(initialValue: item.action)
  }
  func load() async {
    if mode == "提问" || !translation.isEmpty || state.guest { return }
    do {
      if mode == "翻译" {
        let result: [String: String] = try await api.get(
          "analyze/translate", "POST", ["text": item.text, "context": item.context])
        translation = result["translation"] ?? ""
      } else {
        let result: Analysis = try await api.get("analyze", "POST", ["text": item.text])
        points = result.sentences.flatMap { $0.points }
        translation = result.sentences.map { $0.translation }.joined(separator: "\n")
        decks = (try? await api.get("decks?" + zone)) ?? []
      }
    } catch { if !Task.isCancelled { problem = error.localizedDescription } }
  }
  func save() {
    guard !saving else { return }
    saving = true
    Task {
      defer { saving = false }
      do {
        let cards = points.filter { selected.contains($0.id) }.map {
          ["front": $0.front, "back": $0.back]
        }
        var body: [String: Any] = ["cards": cards]
        if let deck { body["deckName"] = deck }
        let r: ImportResult = try await api.get("cards/import", "POST", body)
        message = "已加入 \(r.imported) 张，跳过 \(r.skipped) 张"
        selected = []
        state.changed()
      } catch { message = error.localizedDescription }
    }
  }
  var body: some View {
    VStack {
      HStack {
        if item.action == "翻译" {
          Heading("翻译")
        } else {
          Picker("选区", selection: $mode) {
            Text("拆解").tag("拆解")
            Text("问答").tag("提问")
          }.pickerStyle(.segmented).frame(maxWidth: 210)
        }
        Spacer()
        Button {
          dismiss()
        } label: {
          Image(systemName: "xmark.circle.fill").font(.title2)
        }.accessibilityLabel("收起")
      }.padding(.horizontal)
      ScrollView {
        VStack(alignment: .leading, spacing: 14) {
          Text(item.text).font(.mincho())
          if mode == "提问" {
            Ask(text: item.text, context: item.context, prompt: "")
          } else if state.guest {
            SignInLine(text: "登录后可以拆解、翻译这句话")
          } else if !problem.isEmpty {
            Text(problem).foregroundStyle(Color.shu)
          } else if translation.isEmpty {
            ProgressView()
          } else {
            Text(translation)
            ForEach(["名词・副词", "动词・形容词", "外来语", "语法"], id: \.self) { group in
              let items = points.filter { $0.group == group }
              if !items.isEmpty {
                Heading(group)
                ForEach(items) { p in
                  Button {
                    if !selected.insert(p.id).inserted { selected.remove(p.id) }
                  } label: {
                    HStack(alignment: .top) {
                      Image(
                        systemName: selected.contains(p.id) ? "checkmark.circle.fill" : "circle"
                      ).foregroundStyle(Color.ai)
                      VStack(alignment: .leading) {
                        Text(p.front.plain).font(.mincho())
                        Text(p.back.plain).font(.subheadline).foregroundStyle(Color.muted)
                      }
                    }
                  }.buttonStyle(.plain)
                }
              }
            }
          }
        }.frame(maxWidth: .infinity, alignment: .leading).padding(20)
      }
      if mode == "拆解" && !points.isEmpty {
        HStack {
          Picker("存到", selection: $deck) {
            Text("默认包").tag(String?.none)
            ForEach(decks) { Text($0.name).tag(Optional($0.name)) }
          }
          Button {
            save()
          } label: {
            Text("加入卡片（\(selected.count)）").actionLabel()
          }.disabled(saving || selected.isEmpty).opacity(selected.isEmpty ? 0.5 : 1)
        }.padding(.horizontal)
      }
    }.padding(.top, 22).paper().presentationDetents([.medium, .large]).presentationDragIndicator(
      .visible
    ).task(id: mode) { await load() }.message($message)
  }
}

import SwiftUI

/// The meaning of a word touched while reading: a small sheet of paper that leaves the page in view.
struct WordCard: View {
  @Environment(AppState.self) var state
  let found: Found
  /// Where it was met, for the card: the sentence with its readings, and the title.
  let sentence, title: String
  let more: (Entry) -> Void
  let close: () -> Void
  @State private var pick = 0
  var hit: Hit? { found.hits.indices.contains(pick) ? found.hits[pick] : nil }
  func back(_ e: Entry) -> String {
    [e.reading, e.pos, e.definitions.prefix(3).joined(separator: "；"), sentence, "《\(title.plain)》"]
      .compactMap { $0 }.filter { !$0.trim.isEmpty }.joined(separator: "\n")
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(alignment: .top, spacing: 4) {
        VStack(alignment: .leading, spacing: 1) {
          let reading = hit?.entry.reading ?? found.reading
          let title = hit?.entry.title ?? found.surface
          if let reading, reading != title {
            Text(reading).font(.mincho(14)).foregroundStyle(Color.muted)
          }
          HStack(spacing: 4) {
            Text(title).font(.mincho(27)).accessibilityIdentifier("word-title")
            Speak(text: reading ?? title)
          }
        }
        Spacer(minLength: 0)
        Button(action: close) {
          Image(systemName: "xmark").font(.system(size: 13, weight: .semibold))
            .foregroundStyle(Color.muted).frame(width: 44, height: 44)
        }.accessibilityLabel("收起释义").padding(.top, -8).padding(.trailing, -10)
      }
      if let hit {
        HStack(spacing: 10) {
          Badges(entry: hit.entry)
          if let via = hit.via {
            Text("↳ \(via)").font(.caption).foregroundStyle(Color.ai).lineLimit(1)
          }
        }
        Text(
          (hit.entry.senses?.isEmpty == true ? "EN  " : "")
            + hit.entry.definitions.prefix(4).joined(separator: "；")
        ).font(.system(size: 16)).lineSpacing(4).lineLimit(3)
          .accessibilityIdentifier("word-meaning")
        if found.hits.count > 1 {
          Ribbon {
            Text("也可能是").font(.caption).foregroundStyle(Color.muted)
            ForEach(found.hits.indices, id: \.self) { i in
              if i != pick {
                Button(found.hits[i].entry.title) {
                  Haptic.select()
                  pick = i
                }.font(.mincho(16)).foregroundStyle(Color.ai).padding(.horizontal, 6)
              }
            }
          }
        }
        HStack(spacing: 12) {
          SaveCard(front: hit.entry.title, back: back(hit.entry), once: true, small: true)
            .id(hit.id)
          Button {
            more(hit.entry)
          } label: {
            Text("详情").font(.system(size: 15, weight: .medium)).frame(minWidth: 76, minHeight: 42)
              .overlay(Capsule().stroke(Color.rule, lineWidth: 0.8)).contentShape(Capsule())
          }
        }.padding(.top, 2)
      } else {
        Text("词库里没有这个词，可能是人名或地名。").font(.subheadline).foregroundStyle(Color.muted)
      }
    }.buttonStyle(.press).panel(16).foregroundStyle(Color.ink)
      .accessibilityElement(children: .contain).accessibilityIdentifier("word-card")
  }
}

/// The whole entry, over the page being read.
struct WordSheet: View {
  @Environment(AppState.self) var state
  @Environment(\.dismiss) var dismiss
  let entry: Entry
  @State private var path = [String]()
  var body: some View {
    NavigationStack(path: $path) {
      EntryDetail(entry: entry) { path.append($0) }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .topBarLeading) { Button("回到正文") { dismiss() } }
        }
        .navigationDestination(for: String.self) { DictionaryPage(text: $0) }
    }.onChange(of: state.tab) { dismiss() }
  }
}

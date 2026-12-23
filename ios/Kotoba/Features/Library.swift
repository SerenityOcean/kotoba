import SwiftUI

struct LibraryPage: View {
  @State var shelf: Shelf?
  @State var message = ""
  var body: some View {
    Heading("送给学语言的你", "免费随笔").task {
      guard shelf == nil else { return }
      do { shelf = try await api.get("library") } catch {
        if !Task.isCancelled { message = error.localizedDescription }
      }
    }.message($message)
    if let shelf {
      ForEach(shelf.essays, id: \.slug) { e in
        NavigationLink {
          EssayReader(slug: e.slug)
        } label: {
          VStack(alignment: .leading, spacing: 11) {
            Text(e.title).font(.mincho(22))
            Text(e.excerpt).lineSpacing(5).foregroundStyle(Color.muted)
            Text("\(e.minutes) 分钟").font(.caption)
          }.panel()
        }.buttonStyle(.press).accessibilityIdentifier("essay-article")
      }
      Heading("资料包")
      ForEach(shelf.packs.filter { $0.owned || $0.priceCents == 0 }, id: \.slug) { p in
        NavigationLink {
          PackPage(pack: p)
        } label: {
          HStack {
            Seal(p.glyph)
            VStack(alignment: .leading) {
              Text(p.title).font(.mincho())
              Text(p.owned ? "已解锁 · 打开" : "免费 · 打开").font(.caption)
            }
          }.panel()
        }.buttonStyle(.press)
      }
    } else {
      Skeleton(rows: 3)
    }
  }
}
struct PackPage: View {
  struct Detail: Decodable {
    struct ArticleRef: Decodable {
      var title: String
      var articleId: Int?
    }
    struct ExamRef: Decodable {
      var title: String
      var examId: Int?
    }
    struct EssayRef: Decodable { var title, slug: String }
    let intro: String
    let articles: [ArticleRef]
    let exams: [ExamRef]
    let essays: [EssayRef]
  }
  var pack: PackCard
  @State var detail: Detail?
  @State var message = ""
  @Environment(AppState.self) var state
  var body: some View {
    List {
      Text(pack.summary)
      if let d = detail {
        Text(d.intro)
        Button("前往卡片（\(pack.cardCount)）") { state.tab = 1; state.reading = 1 }
        ForEach(d.articles.indices, id: \.self) { i in
          if let id = d.articles[i].articleId {
            NavigationLink(d.articles[i].title) { Reader(source: .article(id)) }
          }
        }
        ForEach(d.exams.indices, id: \.self) { i in
          if let id = d.exams[i].examId { NavigationLink(d.exams[i].title) { ExamPage(id: id) } }
        }
        ForEach(d.essays, id: \.slug) { e in NavigationLink(e.title) { EssayReader(slug: e.slug) } }
      }
    }.paper().navigationTitle(pack.title).message($message).task {
      do { detail = try await api.get("library/packs/" + pack.slug.escaped) } catch {
        message = error.localizedDescription
      }
    }
  }
}
struct EssayReader: View {
  var slug: String
  @State var essay: LibraryEssay?
  @State var message = ""
  @AppStorage("essayVertical") var vertical = true
  @Environment(\.accessibilityVoiceOverEnabled) var voiceOver
  var body: some View {
    Group {
      if let essay, vertical && !voiceOver {
        VerticalEssay(essay: essay)
      } else {
        ScrollView {
          VStack(alignment: .leading, spacing: 19) {
            if let essay {
              Text(essay.title).font(.mincho(30))
              ForEach(Array(essay.body.components(separatedBy: "\n").enumerated()), id: \.offset) {
                _, line in
                if line.hasPrefix("##") {
                  Heading(line.trimmingCharacters(in: CharacterSet(charactersIn: "# ")))
                } else if line.hasPrefix("!["),
                  let path = line.split(separator: "(").last?.split(whereSeparator: {
                    $0 == " " || $0 == ")"
                  }).first, let url = URL(string: String(path), relativeTo: api.base),
                  url.host == api.base.host
                {
                  AsyncImage(url: url) { img in
                    img.resizable().scaledToFit()
                  } placeholder: {
                    ProgressView()
                  }
                } else if !line.trim.isEmpty && !line.hasPrefix(":::") {
                  RubyText(text: line.replacingOccurrences(of: "**", with: ""))
                }
              }
            } else {
              ProgressView()
            }
          }.padding(22)
        }
      }
    }.paper().toolbar(.hidden, for: .tabBar).toolbar {
      if !voiceOver { Button(vertical ? "横排" : "竖排") { vertical.toggle() } }
    }.task {
      do { essay = try await api.get("library/essays/" + slug.escaped) } catch {
        message = error.localizedDescription
      }
    }.message($message)
  }
}

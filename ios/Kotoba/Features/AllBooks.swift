import SwiftUI

/// Every book of 多読 on one page, small covers in rows. The deck is for turning one at a time;
/// this is for seeing what there is.
struct AllBooks: View {
  @Environment(AppState.self) var state
  @Binding var server: [TadokuCard]
  /// The deck follows, so going back finds the book that was last looked at.
  @Binding var current: Int?
  @State private var all = [TadokuCard]()
  @AppStorage("booksByKind") private var byKind = 0
  @Namespace private var space
  struct Shelf: Identifiable {
    let id, note: String
    let books: [TadokuCard]
  }
  var shelves: [Shelf] {
    if byKind == 0 {
      let notes = [5: "入门", 4: "初级", 3: "中级", 2: "中高级", 1: "高级"]
      return [5, 4, 3, 2, 1].map { n in
        Shelf(id: "N\(n)", note: notes[n] ?? "", books: all.filter { $0.level == n })
      }.filter { !$0.books.isEmpty }
    }
    // The fullest shelves first; the books are already in order from easy to hard.
    return Dictionary(grouping: all, by: \.kind)
      .map { Shelf(id: $0.key, note: "", books: $0.value) }
      .sorted { ($1.books.count, $0.id) < ($0.books.count, $1.id) }
  }
  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 0) {
        VStack(alignment: .leading, spacing: 6) {
          Text("全部的书").font(.song(30)).tracking(3)
          let read = all.count { $0.read }
          Text("\(all.count) 本" + (read > 0 ? " · 读完 \(read) 本" : "")).font(.footnote)
            .foregroundStyle(Color.muted).monospacedDigit().accessibilityIdentifier("books-count")
        }
        Tabs(items: ["按难度", "按题材"], selection: $byKind).padding(.top, 14)
        ForEach(shelves) { shelf in
          HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(shelf.id).font(.song(20)).tracking(1)
            Text((shelf.note.isEmpty ? "" : shelf.note + " · ") + "\(shelf.books.count) 本")
              .font(.caption).foregroundStyle(Color.muted).monospacedDigit()
          }.padding(.top, 30).padding(.bottom, 14).accessibilityAddTraits(.isHeader)
          LazyVGrid(
            columns: Array(repeating: GridItem(.flexible(), spacing: 14, alignment: .top), count: 3),
            spacing: 22
          ) {
            ForEach(shelf.books) { book($0) }
          }
        }
        if state.guest {
          SignInLine(text: "登录后还能读 N2、N1 的名作").padding(.top, 34)
        }
      }.padding(.horizontal, 24).padding(.top, 6).padding(.bottom, 40)
    }.paper().toolbar(.hidden, for: .tabBar).toolbar(.visible, for: .navigationBar)
      .onAppear { all = Bookshelf.merge(server, Bookshelf.cards(state.scope)) }
  }
  func book(_ c: TadokuCard) -> some View {
    NavigationLink {
      StoryIntro(card: c) { saved in
        if let i = server.firstIndex(where: { $0.id == c.id }) { server[i].saved = saved }
      }.navigationTransition(.zoom(sourceID: c.id, in: space)).onAppear { current = c.id }
    } label: {
      VStack(alignment: .leading, spacing: 7) {
        StoryCover(card: c).aspectRatio(1 / 1.38, contentMode: .fit).bound(5)
          .overlay(alignment: .topLeading) {
            if c.saved {
              Image(systemName: "bookmark.fill").font(.system(size: 17)).foregroundStyle(Color.shu)
                .shadow(color: .black.opacity(0.25), radius: 2, y: 1).offset(x: 11, y: -4)
            }
          }
          .matchedTransitionSource(id: c.id, in: space)
        HStack(spacing: 4) {
          Text(byKind == 0 ? c.kind : "N\(c.level)").lineLimit(1)
          Spacer(minLength: 0)
          if c.read { Text("読了").foregroundStyle(Color.shu) } else { Text("\(c.minutes) 分钟") }
        }.font(.caption2).foregroundStyle(Color.muted).monospacedDigit()
      }.contentShape(Rectangle())
    }.buttonStyle(.press)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(
        "\(c.title.plain)，N\(c.level)，\(c.kind)，约 \(c.minutes) 分钟" + (c.read ? "，读完了" : ""))
      .accessibilityAddTraits(.isButton).accessibilityIdentifier("all-book")
  }
}

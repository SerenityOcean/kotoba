import SwiftUI

/// 多読's stories as books: one cover in front to turn past, and the whole shelf below it as spines.
/// A spine is as thick as its story is long.
struct StoryDeck: View {
  let list: [TadokuCard]
  @Binding var current: Int?
  let space: Namespace.ID
  let open: (TadokuCard) -> Void
  @State private var width: CGFloat = 390
  @Environment(\.accessibilityReduceMotion) var still
  var card: TadokuCard? { list.first { $0.id == current } ?? list.first }
  var cover: CGSize {
    let w = min(228, width * 0.505)
    return CGSize(width: w, height: w * 1.38)
  }
  var body: some View {
    VStack(spacing: 0) {
      covers
      if let card { caption(card) }
      spines.padding(.top, 8)
    }.onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
      .sensoryFeedback(.selection, trigger: current)
  }
  var covers: some View {
    ScrollView(.horizontal) {
      LazyHStack(spacing: 22) {
        ForEach(list) { c in
          Button {
            open(c)
          } label: {
            StoryCover(card: c, live: c.id == card?.id)
              .frame(width: cover.width, height: cover.height).bound()
              .overlay(alignment: .topLeading) { ribbon(c) }
          }.buttonStyle(.pressDeep).matchedTransitionSource(id: c.id, in: space)
            .scrollTransition(.interactive, axis: .horizontal) { [still] view, phase in
              view.scaleEffect(1 - abs(phase.value) * 0.1)
                .rotation3DEffect(
                  .degrees(still ? 0 : phase.value * -22), axis: (x: 0, y: 1, z: 0), perspective: 0.5)
                .opacity(1 - abs(phase.value) * 0.2)
            }
            .accessibilityLabel(c.title.plain + "，" + (c.author?.plain ?? c.source))
            .accessibilityHint("看介绍").accessibilityIdentifier("story-cover")
        }
      }.scrollTargetLayout()
    }.frame(height: cover.height + 44)
      .contentMargins(.horizontal, max(0, (width - cover.width) / 2), for: .scrollContent)
      .scrollTargetBehavior(.viewAligned).scrollPosition(id: $current, anchor: .center)
      .scrollIndicators(.hidden).scrollClipDisabled()
  }
  /// A ribbon for what you set aside, a small seal for what you finished.
  @ViewBuilder func ribbon(_ c: TadokuCard) -> some View {
    HStack(alignment: .top, spacing: 8) {
      if c.saved {
        Image(systemName: "bookmark.fill").font(.system(size: 26)).foregroundStyle(Color.shu)
          .shadow(color: .black.opacity(0.25), radius: 2, y: 1).offset(y: -5)
      }
      if c.read {
        Text("読了").font(.custom("HiraMinProN-W3", fixedSize: 11)).foregroundStyle(c.tone.ink)
          .padding(.horizontal, 6).padding(.vertical, 3)
          .overlay(Rectangle().stroke(c.tone.ink.opacity(0.7), lineWidth: 0.8)).padding(.top, 14)
      }
    }.padding(.leading, 20)
  }
  func caption(_ c: TadokuCard) -> some View {
    Button {
      open(c)
    } label: {
      VStack(spacing: 7) {
        Text(c.note?.hook ?? c.title.plain).font(.song(17.5)).lineLimit(1).minimumScaleFactor(0.8)
        Text("N\(c.level) · \(c.kind) · 约 \(c.minutes) 分钟").font(.caption)
          .foregroundStyle(Color.muted).monospacedDigit()
      }.frame(maxWidth: .infinity).padding(.horizontal, 24).contentShape(Rectangle())
        .id(c.id).transition(.opacity)
    }.buttonStyle(.press).animation(.smooth(duration: 0.3), value: c.id)
      .accessibilityIdentifier("story-hook")
  }
  var spines: some View {
    ScrollViewReader { proxy in
      ScrollView(.horizontal) {
        LazyHStack(alignment: .bottom, spacing: 2.5) {
          ForEach(list) { c in spine(c, on: c.id == card?.id).id(c.id) }
        }.padding(.horizontal, 28).padding(.top, 14)
          .frame(minWidth: width).frame(height: 126, alignment: .bottom)
      }.scrollIndicators(.hidden)
        .onChange(of: current) { _, id in
          withAnimation(.smooth(duration: 0.35)) { proxy.scrollTo(id, anchor: .center) }
        }
    }.overlay(alignment: .bottom) {
      Rectangle().fill(Color.ink.opacity(0.28)).frame(height: 1).padding(.horizontal, 24)
    }
  }
  func spine(_ c: TadokuCard, on: Bool) -> some View {
    let title = c.title.plain
    let tall = 92 + CGFloat(c.id * 37 % 5) * 5
    let size = min(11.5, (tall - 18) / CGFloat(max(1, title.count)) / 1.08)
    return Button {
      withAnimation(still ? nil : .smooth(duration: 0.45)) { current = c.id }
    } label: {
      VerticalTitle(text: title, size: size).foregroundStyle(c.tone.ink).padding(.top, 9)
        .frame(width: 19 + min(17, CGFloat(c.length) / 700), height: tall, alignment: .top)
        .background(
          LinearGradient(
            colors: [c.tone.top, c.tone.bottom, c.tone.top], startPoint: .leading, endPoint: .trailing)
        )
        .clipShape(.rect(topLeadingRadius: 2, topTrailingRadius: 2)).contentShape(Rectangle())
        .opacity(on ? 1 : 0.78).offset(y: on ? -9 : 0)
        .animation(.spring(response: 0.35, dampingFraction: 0.7), value: on)
    }.buttonStyle(.plain).accessibilityLabel(title).accessibilityAddTraits(on ? .isSelected : [])
      .accessibilityIdentifier("story-spine")
  }
}

/// Filters as a sentence to complete: 想读 不限难度 的 任何题材.
struct FilterSentence: View {
  let verb: String
  @Binding var level: Int
  @Binding var kind: String
  let kinds: [String]
  var body: some View {
    HStack(spacing: 7) {
      Text(verb)
      Menu {
        Picker("难度", selection: $level) {
          Text("不限难度").tag(0)
          ForEach([5, 4, 3, 2, 1], id: \.self) { Text("N\($0)").tag($0) }
        }
      } label: {
        blank(level == 0 ? "不限难度" : "N\(level)", level != 0)
      }.accessibilityLabel("难度：" + (level == 0 ? "不限" : "N\(level)"))
      Text("的")
      Menu {
        Picker("题材", selection: $kind) {
          Text("任何题材").tag("")
          ForEach(kinds, id: \.self) { Text($0) }
        }
      } label: {
        blank(kind.isEmpty ? "任何题材" : kind, !kind.isEmpty)
      }.accessibilityLabel("题材：" + (kind.isEmpty ? "任何" : kind))
    }.font(.song(16)).foregroundStyle(Color.muted).lineLimit(1)
      .sensoryFeedback(.selection, trigger: level).sensoryFeedback(.selection, trigger: kind)
  }
  func blank(_ text: String, _ set: Bool) -> some View {
    Text(text).foregroundStyle(set ? Color.shu : Color.ink).padding(.vertical, 10)
      .overlay(alignment: .bottom) {
        Line().stroke(
          (set ? Color.shu : Color.ink).opacity(0.5), style: StrokeStyle(lineWidth: 1, dash: [2, 3])
        ).frame(height: 1).padding(.bottom, 7)
      }.contentShape(Rectangle())
  }
  struct Line: Shape {
    func path(in r: CGRect) -> Path {
      Path { p in
        p.move(to: CGPoint(x: 0, y: r.midY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.midY))
      }
    }
  }
}

/// Before reading: what the story is about, how long it takes and how it begins. Then you decide.
struct StoryIntro: View {
  @Environment(AppState.self) var state
  let card: TadokuCard
  let onSave: (Bool) -> Void
  @State private var saved: Bool
  @State private var progress = 0.0
  @State private var message = ""
  init(card: TadokuCard, onSave: @escaping (Bool) -> Void) {
    self.card = card
    self.onSave = onSave
    _saved = State(initialValue: card.saved)
  }
  var source: ReadingSource { .tadoku(card.id) }
  var start: String {
    if progress > 0.97 || (card.read && progress < 0.02) { return "再读一遍" }
    return progress > 0.02 ? "接着读 · \(Int(progress * 100))%" : "开始读"
  }
  func bookmark() {
    Haptic.select()
    saved.toggle()
    let now = saved
    if card.id < 0 {
      Bookshelf.set(.saved, now, card.id, state.scope)
      onSave(now)
      return
    }
    Task {
      do {
        try await api.send("tadoku/\(card.id)/saved", "PUT", ["saved": now])
        onSave(now)
      } catch {
        saved = !now
        message = error.localizedDescription
      }
    }
  }
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        StoryCover(card: card, live: true, inset: 74).frame(height: 420)
          .mask {
            LinearGradient(
              stops: [.init(color: .black, location: 0.84), .init(color: .clear, location: 1)],
              startPoint: .top, endPoint: .bottom)
          }
          .accessibilityElement(children: .ignore).accessibilityLabel(card.title.plain)
        VStack(alignment: .leading, spacing: 18) {
          RubyText(text: card.title, size: 25).padding(.bottom, -14)
          Text(
            [card.author?.plain, "N\(card.level)", card.kind, "\(card.length) 字", "约 \(card.minutes) 分钟"]
              .compactMap { $0 }.joined(separator: " · ")
          ).font(.footnote).foregroundStyle(Color.muted)
          if let note = card.note {
            Text(note.hook).font(.song(20)).lineSpacing(7).padding(.top, 2)
            Text(note.intro).font(.system(size: 16.5)).lineSpacing(9)
              .accessibilityIdentifier("story-intro")
          }
          Heading("开头", "先看几行")
          RubyText(text: card.excerpt, size: 18).mask {
            LinearGradient(
              stops: [.init(color: .black, location: 0.55), .init(color: .black.opacity(0.12), location: 1)],
              startPoint: .top, endPoint: .bottom)
          }
          Text(card.source).font(.caption).foregroundStyle(Color.muted)
        }.padding(.horizontal, 28).padding(.top, 6).padding(.bottom, 24)
      }
    }.ignoresSafeArea(edges: .top).scrollIndicators(.hidden)
      .safeAreaInset(edge: .bottom) {
        HStack(spacing: 12) {
          if !state.guest || card.id < 0 {
            Button {
              bookmark()
            } label: {
              Image(systemName: saved ? "bookmark.fill" : "bookmark").font(.system(size: 19))
                .foregroundStyle(saved ? Color.shu : Color.ink)
                .contentTransition(.symbolEffect(.replace)).frame(width: 52, height: 52)
                .glassEffect(.regular.interactive(), in: .circle)
            }.accessibilityLabel(saved ? "取消稍后读" : "稍后读")
          }
          NavigationLink {
            Reader(source: source)
          } label: {
            Text(start).actionLabel()
          }.accessibilityIdentifier("story-start")
        }.buttonStyle(.press).padding(.horizontal, 24).padding(.vertical, 10)
      }
      .paper().message($message)
      .toolbar(.hidden, for: .tabBar).toolbar(.visible, for: .navigationBar)
      .toolbarBackground(.hidden, for: .navigationBar)
      .onAppear { progress = UserDefaults.standard.double(forKey: state.scope + source.path) }
  }
}

/// A smaller cover for 聴く and 生の日本語: the scene in a line, a single character behind it.
struct SceneTile: View {
  let title, scene, slug: String
  let kind: String
  let level: Int
  var note = ""
  let done: Bool
  var tone: StoryTint {
    let tones: [StoryTint] = [.ai, .take, .kin, .sumi, .shu, .fuji]
    return tones[slug.unicodeScalars.reduce(0) { $0 + Int($1.value) } % tones.count]
  }
  var glyph: String {
    let plain = title.plain
    return String(plain.first { ("\u{4e00}"..."\u{9fff}").contains($0) } ?? plain.first ?? "聴")
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 6) {
        Text("N\(level)")
        Text(kind).opacity(0.8)
        Spacer(minLength: 0)
        if done { Text("済") } else if !note.isEmpty { Text(note).opacity(0.8) }
      }.font(.caption2)
      Spacer(minLength: 26)
      Text(title.plain).font(.mincho(18)).lineSpacing(3).lineLimit(3)
        .multilineTextAlignment(.leading)
      Text(scene).font(.caption2).opacity(0.85).lineLimit(2).multilineTextAlignment(.leading)
    }.foregroundStyle(tone.ink).padding(.leading, 19).padding(.trailing, 13).padding(.vertical, 14)
      .frame(maxWidth: .infinity, minHeight: 186, alignment: .leading)
      .background {
        LinearGradient(colors: [tone.top, tone.bottom], startPoint: .top, endPoint: .bottom)
          .overlay(alignment: .topTrailing) {
            Text(glyph).font(.custom("HiraMinProN-W3", fixedSize: 118)).foregroundStyle(tone.glow)
              .opacity(0.17).offset(x: 22, y: 8).accessibilityHidden(true)
          }
      }.bound(6)
  }
}

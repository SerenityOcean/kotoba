import SwiftUI

@MainActor @Observable final class AppState {
  /// Kept on the phone too, so a cold start opens straight away and checks with the server after.
  var user: User? {
    didSet {
      if let user, let data = try? JSONEncoder().encode(user) {
        UserDefaults.standard.set(data, forKey: "lastUser")
      } else if user == nil {
        UserDefaults.standard.removeObject(forKey: "lastUser")
      }
    }
  }
  var checking = true
  var error = ""
  var tab = 0
  /// Which part of 读 is open: 0 阅读, 1 卡片, 2 资料.
  var reading = 0
  var focus = 0
  var goal: Goal?
  var stats: Stats?
  var revision = 0
  /// Words that already have a card, so an entry offers 去卡片 instead of a second copy.
  /// Nil until someone asks, or when it may be out of date.
  var fronts: Set<String>?
  func know() async {
    guard fronts == nil, let id = user?.id else { return }
    if let cards: [Card] = try? await api.get("cards"), user?.id == id {
      fronts = Set(cards.map(\.front.plain))
    }
  }
  /// The sign-in sheet is up. Guests browse freely and raise this when they reach for an account.
  var signing = false
  var guest: Bool { user == nil }
  var scope: String { "\(api.base.absoluteString).u\(user?.id ?? -1)." }
  func start() async {
    // Only a signed-in user can lose a session. A guest's refused request is expected, not a logout.
    api.expired = { [weak self] in if self?.user != nil { self?.clear() } }
    error = ""
    // No saved session means a guest: open straight away instead of asking the server first.
    let saved = api.session.configuration.httpCookieStorage?.cookies(for: api.base)?.contains {
      $0.name == "SESSION"
    }
    guard saved == true else {
      user = nil
      checking = false
      return
    }
    // Signed in last time: open as that user now, and confirm in the background.
    // A refused session signs out through `expired`; no network keeps the saved user.
    if let data = UserDefaults.standard.data(forKey: "lastUser"),
      let last = try? JSONDecoder().decode(User.self, from: data)
    {
      user = last
      checking = false
      if let fresh: User = try? await api.get("auth/me"), user?.id == fresh.id { user = fresh }
      return
    }
    checking = true
    defer { checking = false }
    do { user = try await api.get("auth/me") } catch {
      if error is URLError { self.error = error.localizedDescription }
    }
  }
  func clear() {
    user = nil
    stats = nil
    goal = nil
    fronts = nil
  }
  func refresh() async {
    let id = user?.id
    guard id != nil else { return }
    async let goals: Goal? = api.get("goal")
    async let numbers: Stats = api.get("stats?" + zone)
    let g = try? await goals
    let s = try? await numbers
    if id == user?.id {
      goal = g
      stats = s
    }
  }
  func changed() {
    revision += 1
    Task { await refresh() }
  }
}
enum Day {
  static var formatter: DateFormatter {
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    return f
  }
  static func date(_ s: String) -> Date { formatter.date(from: s) ?? .now }
  static func string(_ d: Date) -> String { formatter.string(from: d) }
  static func between(_ a: Date, _ b: Date) -> Int {
    let c = Calendar.current
    return c.dateComponents([.day], from: c.startOfDay(for: a), to: c.startOfDay(for: b)).day ?? 0
  }
}
extension Goal {
  var days: Int { Day.between(.now, Day.date(targetDate)) }
  /// As the site counts: the weeks still to go, a begun one included, and beside them all the days.
  var countdown: String { Self.countdown(days) }
  static func countdown(_ days: Int) -> String {
    days == 0 ? "就是今天" : "\((days + 6) / 7) 周 · \(days) 天"
  }
}
struct Header<Actions: View>: View {
  @Environment(AppState.self) var state
  var title: String
  var note: String
  @Environment(\.dynamicTypeSize) var typeSize
  @ViewBuilder var actions: Actions
  init(_ title: String, note: String = "", @ViewBuilder actions: () -> Actions = { EmptyView() }) {
    self.title = title
    self.note = note
    self.actions = actions()
  }
  var body: some View {
    let layout =
      typeSize.isAccessibilitySize
      ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
      : AnyLayout(HStackLayout(alignment: .center, spacing: 12))
    layout {
      VStack(alignment: .leading, spacing: 4) {
        Text(title).font(.song(34, relativeTo: .largeTitle)).tracking(4.5)
          .accessibilityAddTraits(.isHeader)
        if let g = state.goal, g.days >= 0 {
          NavigationLink {
            Shore()
          } label: {
            HStack(spacing: 5) {
              Circle().fill(Color.shu).frame(width: 5, height: 5)
              Text("\(g.title)　\(g.countdown)").monospacedDigit()
            }.font(.caption).foregroundStyle(Color.muted)
          }.accessibilityIdentifier("header-goal")
        } else if !note.isEmpty {
          Text(note).font(.caption).foregroundStyle(Color.muted)
        }
      }
      if !typeSize.isAccessibilitySize { Spacer(minLength: 0) }
      Group(subviews: actions) { items in
        if !items.isEmpty {
          HStack(spacing: 0) {
            ForEach(items.indices, id: \.self) { i in
              if i > 0 { Rectangle().fill(Color.rule).frame(width: 1, height: 17) }
              items[i].frame(minWidth: 44, minHeight: 44)
            }
          }.font(.system(size: 18)).padding(.horizontal, 2)
            .glassEffect(.regular.interactive(), in: .capsule)
        }
      }
    }.buttonStyle(.press).padding(.top, 10).padding(.bottom, 4)
  }
}
@main struct KotobaApp: App {
  @UIApplicationDelegateAdaptor(ShortcutDelegate.self) var delegate
  @State var state = AppState()
  /// Nothing that changes may be read here. While something is moving, SwiftUI redraws the window's
  /// content off the main thread, and this closure belongs to the main one: reading the paper here
  /// brought the app down when it was changed.
  var body: some Scene {
    WindowGroup { Root(state: state) }
  }
}
struct Root: View {
  let state: AppState
  @AppStorage("appearance") var mode = 0
  @AppStorage("paper") var paper = 0
  @AppStorage("season") var season = false
  @Environment(\.scenePhase) var phase
  var body: some View {
    Group {
      if state.checking {
        Splash()
      } else {
        Home().id(state.user?.id ?? -1).task(id: state.user?.id) { await state.refresh() }
          .fullScreenCover(
            isPresented: Binding(
              get: { state.signing && state.user == nil }, set: { state.signing = $0 })
          ) { Login() }
      }
    }.environment(state).tint(.ai).environment(\.locale, Locale(identifier: "zh-Hans"))
      .preferredColorScheme(
        mode == 2 || PaperChoice.current(paper, season) == .yukiyo ? .dark : mode == 1 ? .light : nil)
      .task {
        Serif.shared.load()
        await state.start()
        if state.guest { await Sunrise.Renderer.warm() }
      }
      .onChange(of: phase) { _, p in if p == .active { Task { await state.refresh() } } }
  }
}
struct Home: View {
  @Environment(AppState.self) var state
  private let names = ["辞書", "读", "多読", "应试", "我的"]
  func openSearch() {
    guard ShortcutScene.pending else { return }
    ShortcutScene.pending = false
    state.tab = 0
    Task {
      try? await Task.sleep(for: .milliseconds(300))
      state.focus += 1
    }
  }
  static let icons = ["辞", "読", "多", "試", "我"].map { letter in
    UIGraphicsImageRenderer(size: CGSize(width: 28, height: 26)).image { _ in
      let font = UIFont(name: "HiraMinProN-W3", size: 21) ?? UIFont.systemFont(ofSize: 21)
      (letter as NSString).draw(at: CGPoint(x: 3.5, y: 0), withAttributes: [.font: font])
    }.withRenderingMode(.alwaysTemplate)
  }
  var body: some View {
    TabView(
      selection: Binding(
        get: { state.tab },
        set: {
          if $0 == 0 && state.tab == 0 { state.focus += 1 }
          state.tab = $0
        })
    ) {
      ForEach(0..<5, id: \.self) { i in
        Tab(value: i) {
          NavigationStack {
            Group {
              switch (i, state.guest) {
              case (0, _): DictionaryPage()
              case (1, false): ReadingPage()
              case (1, true):
                LockedPage(
                  title: "读", glyph: "読",
                  lines: ["存自己的文章，自动加上振假名", "查到的词、读到的句子存成卡片，按遗忘曲线复习", "资料包和随笔"])
              case (2, _): ShelfPage()
              case (3, false): ExamsPage()
              case (3, true):
                LockedPage(
                  title: "应试", glyph: "試",
                  lines: ["JLPT 历年真题按考期排好", "作答、标难度、看解析、记成绩", "错题和待复习一眼看到"])
              case (_, false): Profile()
              default: GuestProfile()
              }
            }
            .navigationBarTitleDisplayMode(.inline).toolbar(.hidden, for: .navigationBar)
            .safeAreaInset(edge: .top, spacing: 0) {
              if state.user?.demo == true {
                Text("共用的体验账号 · 改动不会保存").font(.caption2).tracking(0.5)
                  .foregroundStyle(Color.muted).padding(.horizontal, 12).padding(.vertical, 4)
                  .background(Color.kami.opacity(0.8), in: .capsule)
                  .overlay(Capsule().stroke(Color.rule, lineWidth: 0.5))
                  .frame(maxWidth: .infinity).padding(.top, 2)
              }
            }
          }
        } label: {
          Label {
            Text(names[i])
          } icon: {
            Image(uiImage: Self.icons[i])
          }
        }
      }
    }.tabBarMinimizeBehavior(.onScrollDown)
      .sensoryFeedback(.selection, trigger: state.tab)
      .onAppear { openSearch() }.onReceive(
        NotificationCenter.default.publisher(for: .init("SearchShortcut"))
      ) { _ in openSearch() }
  }
}

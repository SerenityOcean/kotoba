import SwiftUI

@MainActor @Observable final class AppState {
  var user: User?
  var checking = true
  var error = ""
  var tab = 0
  var focus = 0
  var goal: Goal?
  var stats: Stats?
  var revision = 0
  var scope: String { "\(api.base.absoluteString).u\(user?.id ?? -1)." }
  func start() async {
    api.expired = { [weak self] in self?.clear() }
    checking = true
    error = ""
    defer { checking = false }
    do { user = try await api.get("auth/me") } catch {
      if error is URLError { self.error = error.localizedDescription }
    }
  }
  func clear() {
    user = nil
    stats = nil
    goal = nil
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
  var countdown: String { days == 0 ? "就是今天" : "\(days/7) 周 \(days%7) 天" }
}
struct Header<Actions: View>: View {
  @Environment(AppState.self) var state
  var title: String
  @Environment(\.dynamicTypeSize) var typeSize
  @ViewBuilder var actions: Actions
  init(_ title: String, @ViewBuilder actions: () -> Actions = { EmptyView() }) {
    self.title = title
    self.actions = actions()
  }
  var body: some View {
    let layout =
      typeSize.isAccessibilitySize
      ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
      : AnyLayout(HStackLayout(spacing: 12))
    layout {
      HStack(spacing: 12) {
        if title == "辞書" { Seal("辞") }
        Text(title).font(.mincho(33)).tracking(3)
      }
      if !typeSize.isAccessibilitySize { Spacer(minLength: 0) }
      if let g = state.goal, g.days >= 0 {
        NavigationLink {
          Shore()
        } label: {
          VStack(alignment: .trailing) {
            Text(g.title)
            Text(g.countdown).foregroundStyle(Color.ai)
          }.font(.caption)
        }
      }
      HStack(spacing: 12) { actions }
    }.buttonStyle(.plain).padding(.vertical, 6)
  }
}
@main struct KotobaApp: App {
  @UIApplicationDelegateAdaptor(ShortcutDelegate.self) var delegate
  @State var state = AppState()
  @AppStorage("appearance") var mode = 0
  @AppStorage("paper") var paper = 0
  @Environment(\.scenePhase) var phase
  var body: some Scene {
    WindowGroup {
      Group {
        if state.checking {
          ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity).paper()
        } else if let u = state.user {
          Home().id(u.id).task { await state.refresh() }
        } else {
          Login()
        }
      }.environment(state).tint(.ai).environment(\.locale, Locale(identifier: "zh-Hans"))
        .preferredColorScheme(mode == 2 || paper == 4 ? .dark : mode == 1 ? .light : nil)
        .task { await state.start() }
        .onChange(of: phase) { _, p in if p == .active { Task { await state.refresh() } } }
    }
  }
}
struct Home: View {
  @Environment(AppState.self) var state
  private let names = ["辞書", "读", "卡片", "应试", "我的"]
  func openSearch() {
    guard ShortcutScene.pending else { return }
    ShortcutScene.pending = false
    state.tab = 0
    Task {
      try? await Task.sleep(for: .milliseconds(300))
      state.focus += 1
    }
  }
  static let icons = ["辞", "読", "札", "試", "我"].map { letter in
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
              switch i {
              case 0: DictionaryPage()
              case 1: ReadingPage()
              case 2: CardsPage()
              case 3: ExamsPage()
              default: Profile()
              }
            }
            .navigationBarTitleDisplayMode(.inline).toolbar(.hidden, for: .navigationBar)
            .safeAreaInset(edge: .top, spacing: 0) {
              if state.user?.demo == true {
                Text("这是大家共用的体验账号，改动不会保存").font(.caption2).foregroundStyle(Color.muted).padding(5)
                  .frame(maxWidth: .infinity).background(Color.paper)
              }
            }
          }
        } label: {
          Label {
            Text(names[i])
          } icon: {
            Image(uiImage: Self.icons[i])
          }
        }.badge(i == 2 ? state.stats?.dueToday ?? 0 : 0)
      }
    }.tabBarMinimizeBehavior(.onScrollDown)
      .onAppear { openSearch() }.onReceive(
        NotificationCenter.default.publisher(for: .init("SearchShortcut"))
      ) { _ in openSearch() }
  }
}

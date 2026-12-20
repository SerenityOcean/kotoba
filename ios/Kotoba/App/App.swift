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
  var scope: String { "u\(user?.id ?? -1)." }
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
  @ViewBuilder var actions: Actions
  init(_ title: String, @ViewBuilder actions: () -> Actions = { EmptyView() }) {
    self.title = title
    self.actions = actions()
  }
  var body: some View {
    HStack(spacing: 12) {
      if title == "辞書" { Seal("辞") }
      Text(title).font(.mincho(33)).tracking(3).fixedSize()
      Spacer(minLength: 0)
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
      actions
    }.buttonStyle(.plain).padding(.vertical, 6)
  }
}
@main struct KotobaApp: App {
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
  static let icons = ["辞", "読", "札", "試", "我"].map { letter in
    let renderer = ImageRenderer(
      content: Text(letter).font(.mincho(21)).frame(width: 28, height: 26))
    renderer.scale = 3
    return (renderer.uiImage ?? UIImage()).withRenderingMode(.alwaysTemplate)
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
  }
}
struct Login: View {
  @Environment(AppState.self) var state
  @State var name = ""
  @State var password = ""
  @State var email = ""
  @State var message = ""
  @State var registering = false
  @State var busy = false
  @State var reset = false
  @State var features: AuthFeatures?
  func submit(_ route: String) {
    guard !busy else { return }
    busy = true
    Task {
      defer { busy = false }
      do {
        if route == "reset" {
          try await api.send("auth/password-reset/request", "POST", ["email": email.trim])
          message = "请查看邮箱里的重置链接"
          return
        }
        state.user = try await api.get(
          "auth/" + route, "POST",
          route == "demo" ? nil : ["username": name.trim, "password": password])
      } catch { message = error.localizedDescription }
    }
  }
  var body: some View {
    ScrollView {
      VStack(spacing: 20) {
        Fox(size: 118)
        Text("言葉").font(.mincho(42)).tracking(9)
        Text("K O T O B A").font(.caption).foregroundStyle(Color.shu)
        if !state.error.isEmpty {
          Text(state.error).font(.footnote)
          Button("重新连接") { Task { await state.start() } }
        }
        VStack(spacing: 16) {
          TextField("用户名", text: $name).textContentType(.username).textInputAutocapitalization(
            .never
          ).autocorrectionDisabled()
          Divider()
          SecureField("密码", text: $password).textContentType(registering ? .newPassword : .password)
            .onSubmit { submit(registering ? "register" : "login") }
        }.panel()
        Button {
          submit(registering ? "register" : "login")
        } label: {
          Text(busy ? "请稍候…" : registering ? "注册" : "登录").actionLabel()
        }.disabled(busy || name.trim.isEmpty || password.isEmpty)
        HStack {
          Button(registering ? "已有账号，登录" : "注册") { registering.toggle() }
          Spacer()
          if features?.email == true { Button("忘记密码") { reset = true } }
        }.font(.subheadline)
        if features?.demo != false {
          Button("先随便看看") { submit("demo") }.buttonStyle(.glass).controlSize(.large)
        }
      }.padding(32).padding(.top, 38).disabled(busy)
    }.paper().alert("忘记密码", isPresented: $reset) {
      TextField("邮箱", text: $email).keyboardType(.emailAddress)
      Button("发送链接") { submit("reset") }
      Button("取消", role: .cancel) {}
    }
    .message($message).task { features = try? await api.get("auth/features") }
  }
}

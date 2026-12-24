import SwiftUI

struct Profile: View {
  @Environment(AppState.self) var state
  @AppStorage("appearance") var mode = 0
  @AppStorage("paper") var paper = 0
  @AppStorage("season") var season = false
  @AppStorage("sound") var sound = false
  @State var message = ""
  @State var shore = false
  var body: some View {
    List {
      VStack(alignment: .leading, spacing: 18) {
        Header("我的")
        HStack(spacing: 14) {
          Fox(size: 56).padding(6).background(Color.kami, in: .circle)
            .overlay(Circle().stroke(Color.hairline, lineWidth: 0.6))
          VStack(alignment: .leading, spacing: 3) {
            Text(state.user?.username ?? "").font(.mincho(22))
            if state.user?.demo == true {
              Text("体验账号").font(.caption).foregroundStyle(Color.muted)
            }
          }
        }
        Button {
          shore = true
        } label: {
          HStack(alignment: .bottom) {
            VStack(alignment: .leading, spacing: 10) {
              Text("彼岸").font(.caption).tracking(4).opacity(0.75)
              if let g = state.goal {
                Text(g.title).font(.song(19))
                Text(g.days >= 0 ? g.countdown : "这一程走完了。").font(.song(28)).tracking(1)
              } else {
                Text("立一个彼岸").font(.song(24))
              }
            }
            Spacer()
            Image(systemName: "arrow.right").opacity(0.8)
          }.hero(listed: true).padding(.bottom, 22)
        }.buttonStyle(.press).accessibilityIdentifier("show-shore")
      }.listRowBackground(Color.clear).listRowSeparator(.hidden)
        .listRowInsets(.init(top: 8, leading: 0, bottom: 0, trailing: 0))
      PaperSettings()
      Section {
        DailyLimit()
        Toggle("打字音效", isOn: $sound)
      } header: {
        Text("复习").font(.song(15)).tracking(1.5).foregroundStyle(Color.muted)
      }.listRowBackground(Color.kami)
      Section {
        if state.user?.demo == true {
          Text("体验账号没有账号设置").foregroundStyle(Color.muted)
        } else {
          NavigationLink("密码、邮箱、登录设备与我的数据") { AccountPage() }
        }
        Button("登出") {
          Task {
            do {
              try await api.send("auth/logout", "POST")
              state.clear()
            } catch { message = error.localizedDescription }
          }
        }
      } header: {
        Text("账号").font(.song(15)).tracking(1.5).foregroundStyle(Color.muted)
      }.listRowBackground(Color.kami)
    }.contentMargins(.horizontal, 24, for: .scrollContent).paper().message($message)
      .navigationDestination(isPresented: $shore) { Shore() }
  }
}
struct AccountPage: View {
  @Environment(AppState.self) var state
  @State var account: Account?
  @State var sessions = [LoginSession]()
  @State var password = ""
  @State var newPassword = ""
  @State var confirm = ""
  @State var email = ""
  @State var name = ""
  @State var deleting = false
  @State var message = ""
  @State var file: URL?
  @State var busy = false
  func reload() async {
    do {
      account = try await api.get("account")
      sessions = try await api.get("account/sessions")
    } catch { message = error.localizedDescription }
  }
  func update(_ path: String, _ method: String = "POST", _ body: [String: Any]? = nil) {
    guard !busy else { return }
    busy = true
    Task {
      defer { busy = false }
      do {
        try await api.send("account/" + path, method, body)
        password = ""
        newPassword = ""
        confirm = ""
        if path == "delete" {
          state.clear()
          return
        }
        message = path == "email" && method == "POST" ? "请查收验证邮件" : "操作成功"
        await reload()
      } catch { message = error.localizedDescription }
    }
  }
  func export(_ cards: Bool) {
    Task {
      do {
        let data = try await api.send("account/export" + (cards ? "/cards" : ""))
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(
          UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let dest = folder.appendingPathComponent(cards ? "kotoba-cards.tsv" : "kotoba.json")
        try data.write(to: dest, options: [.atomic, .completeFileProtection])
        clean()
        file = dest
      } catch { message = error.localizedDescription }
    }
  }
  func clean() {
    if let file { try? FileManager.default.removeItem(at: file) }
    file = nil
  }
  var body: some View {
    Form {
      if let a = account {
        if a.hasPassword {
          Section("确认身份") { SecureField("当前密码", text: $password).textContentType(.password) }
        }
        Section("密码") {
          SecureField("新密码", text: $newPassword).textContentType(.newPassword)
          SecureField("再输一遍", text: $confirm).textContentType(.newPassword)
          Button("保存密码") {
            update("password", "POST", ["currentPassword": password, "newPassword": newPassword])
          }.disabled(newPassword.count < 8 || confirm != newPassword)
        }
        Section("邮箱") {
          if let current = a.email {
            Text(current)
            Button("解绑邮箱", role: .destructive) { update("email", "DELETE") }
          }
          TextField("新邮箱", text: $email).textInputAutocapitalization(.never).keyboardType(
            .emailAddress)
          Button("发送验证邮件") {
            update("email", "POST", ["email": email.trim, "currentPassword": password])
          }.disabled(email.trim.isEmpty)
        }
        Section("登录设备") {
          ForEach(sessions) { s in
            VStack(alignment: .leading) {
              Text(s.userAgent ?? "未知设备").font(.caption)
              Text(s.lastAccessedAt.instant?.formatted() ?? "").font(.caption)
              if s.current {
                Text("这台设备")
              } else {
                Button("让这台设备登出") { update("sessions/" + s.id.escaped, "DELETE") }
              }
            }
          }
        }
        Section("我的数据") {
          Button("导出全部数据") { export(false) }
          Button("导出卡片") { export(true) }
          if let file { ShareLink(item: file) { Text("分享 " + file.lastPathComponent) } }
        }
        Section("注销账号") {
          if !a.hasPassword { TextField("输入用户名确认", text: $name) }
          Button("注销账号", role: .destructive) { deleting = true }.disabled(
            a.hasPassword ? password.isEmpty : name != a.username)
        }.alert("确认永久注销账号？所有学习数据都会删除，无法恢复。", isPresented: $deleting) {
          Button("永久注销", role: .destructive) {
            update(
              "delete", "POST", a.hasPassword ? ["password": password] : ["confirmUsername": name])
          }
          Button("取消", role: .cancel) {}
        }
      } else {
        ProgressView()
      }
    }.disabled(busy).navigationTitle("账号").paper().task { await reload() }.message($message)
      .onDisappear { clean() }
  }
}
/// 读书的纸 and 昼夜: kept on this device, so guests can choose them too.
struct PaperSettings: View {
  @AppStorage("appearance") var mode = 0
  @AppStorage("paper") var paper = 0
  @AppStorage("season") var season = false
  var body: some View {
    Section {
      Ribbon {
        ForEach(["和紙", "桜", "青海波", "紅葉", "雪夜"].indices, id: \.self) { i in
          Button {
            paper = i
            season = false
            if i == 4 { mode = 2 } else if mode == 2 { mode = 1 }
          } label: {
            VStack {
              ZStack {
                Color(uiColor: UIColor(hex: [0xf6f1e7, 0xe5eddc, 0xe8eef2, 0xf5eee2, 0x1c2433][i]))
                PaperPattern(kind: PaperKind(rawValue: i) ?? .washi)
                  .environment(\.colorScheme, i == 4 ? .dark : .light)
              }.clipShape(.rect(cornerRadius: 9)).frame(width: 52, height: 72).overlay(
                RoundedRectangle(cornerRadius: 9).stroke(
                  paper == i ? Color.ink : Color.rule, lineWidth: paper == i ? 1.5 : 0.7))
              Text(["和紙", "桜", "青海波", "紅葉", "雪夜"][i]).font(.caption)
            }
          }
        }
      }
      Toggle("随四季换纸", isOn: $season)
      Picker("昼夜", selection: $mode) {
        Text("跟随系统").tag(0)
        Text("日").tag(1)
        Text("夜").tag(2)
      }.onChange(of: mode) { if mode != 2 && paper == 4 { paper = 0 } }
    } header: {
      Text("读书的纸").font(.song(15)).tracking(1.5).foregroundStyle(Color.muted)
    }.listRowBackground(Color.kami)
  }
}

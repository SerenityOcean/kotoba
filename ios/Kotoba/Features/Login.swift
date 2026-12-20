import SwiftUI

struct Login: View {
  @Environment(AppState.self) var state
  @State var name = ""
  @State var password = ""
  @State var email = ""
  @State var message = ""
  @State var registering = false
  @State var busy = false
  @State var reset = false
  @State var show = false
  @State var features: AuthFeatures?
  enum Field { case name, password }
  @FocusState private var field: Field?
  @Environment(\.dynamicTypeSize) var dynamicType
  func submit(_ route: String) {
    guard !busy else { return }
    if route == "login" || route == "register" {
      guard !name.trim.isEmpty && !password.isEmpty else { return }
    }
    field = nil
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
  var brand: some View {
    VStack(spacing: 6) {
      HStack(spacing: 5) {
        Text("言葉").font(.mincho(43)).tracking(7)
        Text("読").font(.mincho(14)).foregroundStyle(.white).padding(4).background(
          Color.shu, in: .rect(cornerRadius: 4)
        ).rotationEffect(.degrees(-5)).offset(y: 6)
      }
      HStack(spacing: 14) {
        Rectangle().fill(Color.rule).frame(width: 34, height: 1)
        Text("KOTOBA").tracking(4).font(.caption2).foregroundStyle(Color.muted)
        Rectangle().fill(Color.rule).frame(width: 34, height: 1)
      }
    }
  }
  var form: some View {
    VStack(spacing: 0) {
      HStack(spacing: 14) {
        if !dynamicType.isAccessibilitySize {
          Image(systemName: "person").frame(width: 22).foregroundStyle(Color.muted)
        }
        TextField("用户名", text: $name).textContentType(.username).textInputAutocapitalization(.never)
          .autocorrectionDisabled().focused($field, equals: .name).submitLabel(.next).onSubmit {
            field = .password
          }
      }.frame(minHeight: 58)
      Divider()
      HStack(spacing: 14) {
        if !dynamicType.isAccessibilitySize {
          Image(systemName: "lock").frame(width: 22).foregroundStyle(Color.muted)
        }
        Group {
          if show { TextField("密码", text: $password) } else { SecureField("密码", text: $password) }
        }
        .autocorrectionDisabled().textInputAutocapitalization(.never).textContentType(
          registering ? .newPassword : .password
        ).focused($field, equals: .password).submitLabel(.go).onSubmit {
          submit(registering ? "register" : "login")
        }
        Button {
          show.toggle()
        } label: {
          Image(systemName: show ? "eye.slash" : "eye").foregroundStyle(Color.muted).font(
            .system(size: 19)
          ).frame(width: 44, height: 44)
        }.accessibilityLabel(show ? "隐藏密码" : "显示密码")
      }.frame(minHeight: 58)
    }.padding(.vertical, dynamicType.isAccessibilitySize ? 0 : -10).panel()
  }
  var body: some View {
    ScrollView {
      VStack(spacing: 0) {
        if field == nil && !dynamicType.isAccessibilitySize {
          Frontispiece()
        } else {
          Fox(size: 58).padding(.vertical, 12)
        }
        brand.dynamicTypeSize(...DynamicTypeSize.xxxLarge).padding(.bottom, 28)
        VStack(spacing: 16) {
          if !state.error.isEmpty {
            Text(state.error).font(.footnote)
            Button("重新连接") { Task { await state.start() } }
          }
          form
          Button {
            submit(registering ? "register" : "login")
          } label: {
            HStack {
              if busy { ProgressView().tint(Color.kami) }
              Text(busy ? "请稍候…" : registering ? "注册" : "登录").tracking(5)
            }.actionLabel()
          }.disabled(busy || name.trim.isEmpty || password.isEmpty)
          AnyLayout(
            dynamicType.isAccessibilitySize
              ? AnyLayout(VStackLayout(alignment: .leading, spacing: 14))
              : AnyLayout(HStackLayout())
          ) {
            Button(registering ? "已有账号，登录" : "注册账号") { registering.toggle() }
            Spacer()
            if features?.email == true { Button("忘记密码") { reset = true } }
          }.font(.subheadline).foregroundStyle(Color.ai).padding(.horizontal, 3)
          if features?.demo != false {
            HStack {
              Rectangle().fill(Color.rule).frame(height: 1)
              Text("或").font(.caption).foregroundStyle(Color.muted)
              Rectangle().fill(Color.rule).frame(height: 1)
            }.padding(.top, 4)
            Button {
              submit("demo")
            } label: {
              HStack {
                if !dynamicType.isAccessibilitySize { Image(systemName: "book.pages") }
                Text("先随便看看")
                if !dynamicType.isAccessibilitySize {
                  Image(systemName: "arrow.right").font(.caption)
                }
              }.font(.callout).padding(.horizontal, dynamicType.isAccessibilitySize ? 0 : 18)
                .padding(.vertical, 7)
            }.buttonStyle(.glass).accessibilityLabel("先随便看看")
          }
        }.padding(.horizontal, 29).padding(.bottom, 28)
      }.frame(maxWidth: 600).disabled(busy)
    }.scrollDismissesKeyboard(.interactively).paper()
      .alert("忘记密码", isPresented: $reset) {
        TextField("邮箱", text: $email).keyboardType(.emailAddress)
        Button("发送链接") { submit("reset") }
        Button("取消", role: .cancel) {}
      }
      .message($message).task { features = try? await api.get("auth/features") }
  }
}

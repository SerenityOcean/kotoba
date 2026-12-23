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
  /// Typing: the picture steps back and makes room for the keyboard.
  var typing: Bool { field != nil }
  var radius: CGFloat { typing ? 46 : 134 }
  @State private var written = 0.0
  @State private var sun = CGPoint(x: 196, y: 270)
  @State private var touch: CGPoint?
  @Environment(\.accessibilityReduceMotion) var still
  /// The sun comes up, then the name draws itself across it.
  func open() async {
    guard written == 0 else { return }
    if still {
      written = 1
      return
    }
    try? await Task.sleep(for: .milliseconds(650))
    withAnimation(.easeInOut(duration: 1.7)) { written = 1 }
  }
  var brand: some View {
    VStack(spacing: 0) {
      Fox(size: 46).opacity(typing ? 0 : 1).frame(height: typing ? 0 : 46).padding(.top, 10)
      Wordmark(written: written, weight: typing ? 1.6 : 3.2).frame(width: typing ? 62 : 186)
        .foregroundStyle(Color.pair(0xfff9ee, 0xfff9ee))
        .frame(width: radius * 2, height: radius * 2)
        .onGeometryChange(for: CGPoint.self) {
          let f = $0.frame(in: .global)
          return CGPoint(x: f.midX, y: f.midY)
        } action: { sun = $0 }
        .padding(.top, typing ? 0 : 22)
      if !typing {
        Text("让可理解性输入帮助你享受语言学习的乐趣").font(.song(15)).tracking(1).multilineTextAlignment(.center)
          .foregroundStyle(Color.muted).padding(.top, 14).transition(.opacity)
      }
    }.frame(maxWidth: .infinity)
  }
  func field<F: View>(_ which: Field, @ViewBuilder _ content: () -> F) -> some View {
    HStack(spacing: 14) { content() }.font(.system(size: 17)).padding(.horizontal, 2)
      .frame(minHeight: 54)
      .overlay(alignment: .bottom) {
        Rectangle().fill(field == which ? Color.shu : Color.ink.opacity(0.2))
          .frame(height: field == which ? 1.5 : 0.8)
      }.contentShape(Rectangle()).onTapGesture { field = which }
  }
  var form: some View {
    VStack(spacing: 6) {
      field(.name) {
        TextField("", text: $name, prompt: Text("用户名").foregroundStyle(Color.ink.opacity(0.42)))
          .accessibilityLabel("用户名").textContentType(.username).textInputAutocapitalization(.never)
          .autocorrectionDisabled().focused($field, equals: .name).submitLabel(.next).onSubmit {
            field = .password
          }
      }
      field(.password) {
        Group {
          if show {
            TextField("", text: $password, prompt: Text("密码").foregroundStyle(Color.ink.opacity(0.42)))
          } else {
            SecureField("", text: $password, prompt: Text("密码").foregroundStyle(Color.ink.opacity(0.42)))
          }
        }
        .accessibilityLabel("密码").autocorrectionDisabled().textInputAutocapitalization(.never)
        .textContentType(
          registering ? .newPassword : .password
        ).focused($field, equals: .password).submitLabel(.go).onSubmit {
          submit(registering ? "register" : "login")
        }
        Button {
          show.toggle()
        } label: {
          Image(systemName: show ? "eye.slash" : "eye").opacity(0.6).frame(width: 40, height: 44)
        }.buttonStyle(.plain).accessibilityLabel(show ? "隐藏密码" : "显示密码")
      }
    }
  }
  var body: some View {
    ZStack {
      Color.paper.ignoresSafeArea()
      Sunrise(
        center: sun, radius: radius, busy: busy, touch: touch, still: still)
        .ignoresSafeArea().accessibilityHidden(true)
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          brand.padding(.bottom, typing ? 4 : 22)
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
          VStack(spacing: 18) {
            if !state.error.isEmpty {
              Text(state.error).font(.footnote).opacity(0.8)
              Button("重新连接") { Task { await state.start() } }
            }
            form
            Button {
              submit(registering ? "register" : "login")
            } label: {
              HStack(spacing: 8) {
                if busy { ProgressView().tint(Color.paper) }
                Text(busy ? "请稍候…" : registering ? "注册" : "登录").tracking(4)
              }.font(.system(size: 17, weight: .medium))
                .frame(maxWidth: .infinity, minHeight: 54)
                .background(
                  Color.ink.opacity(name.trim.isEmpty || password.isEmpty ? 0.08 : 1), in: .capsule)
                .foregroundStyle(
                  name.trim.isEmpty || password.isEmpty ? Color.ink.opacity(0.4) : Color.paper)
            }.buttonStyle(.plain).disabled(busy || name.trim.isEmpty || password.isEmpty)
              .accessibilityLabel(registering ? "注册" : "登录")
            AnyLayout(
              dynamicType.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 14))
                : AnyLayout(HStackLayout())
            ) {
              Button(registering ? "已有账号，登录" : "注册账号") {
                withAnimation(.snappy) { registering.toggle() }
              }
              Spacer()
              if features?.email == true { Button("忘记密码") { reset = true } }
            }.font(.subheadline).foregroundStyle(Color.muted).padding(.horizontal, 2)
          }
          VStack(spacing: 4) {
            Button {
              state.signing = false
            } label: {
              Text("先不登录，随便看看").font(.callout).padding(.horizontal, 22).padding(.vertical, 10)
            }.buttonStyle(.press)
            if features?.demo != false {
              Button("用共享的体验账号逛完整功能") { submit("demo") }.font(.footnote).foregroundStyle(Color.muted)
                .accessibilityLabel("先随便看看")
            }
          }.frame(maxWidth: .infinity).padding(.top, 34)
        }.padding(.horizontal, 28).padding(.bottom, 24).frame(maxWidth: 560)
          .frame(maxWidth: .infinity).disabled(busy)
      }.scrollDismissesKeyboard(.interactively).scrollBounceBehavior(.basedOnSize)
        .scrollIndicators(.hidden).gesture(Follow { touch = $0 })
    }.overlay(alignment: .topLeading) {
      Button {
        state.signing = false
      } label: {
        Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).frame(width: 44, height: 44)
      }.buttonStyle(.press).accessibilityLabel("先不登录")
        .padding(.leading, 16).padding(.top, 6)
    }.foregroundStyle(Color.ink).tint(Color.shu)
      .animation(.smooth(duration: 0.35), value: field == nil)
      .alert("忘记密码", isPresented: $reset) {
        TextField("邮箱", text: $email).keyboardType(.emailAddress)
        Button("发送链接") { submit("reset") }
        Button("取消", role: .cancel) {}
      }
      .message($message).task { await open() }
      .task { features = try? await api.get("auth/features") }
  }
}

/// Reports where a finger is without taking the touch from anything else on the page.
private struct Follow: UIGestureRecognizerRepresentable {
  let move: (CGPoint?) -> Void
  func makeCoordinator(converter: CoordinateSpaceConverter) -> Both { Both() }
  func makeUIGestureRecognizer(context: Context) -> UILongPressGestureRecognizer {
    let g = UILongPressGestureRecognizer()
    g.minimumPressDuration = 0
    g.allowableMovement = .greatestFiniteMagnitude
    g.cancelsTouchesInView = false
    g.delaysTouchesEnded = false
    g.delegate = context.coordinator
    return g
  }
  func handleUIGestureRecognizerAction(_ g: UILongPressGestureRecognizer, context: Context) {
    switch g.state {
    case .began, .changed: move(context.converter.location(in: .global))
    default: move(nil)
    }
  }
  final class Both: NSObject, UIGestureRecognizerDelegate {
    func gestureRecognizer(
      _ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
    ) -> Bool { true }
  }
}

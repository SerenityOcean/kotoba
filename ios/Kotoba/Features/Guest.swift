import SwiftUI

/// Browsing without an account. The app opens straight into 辞書 and 读; what needs an account
/// shows what it would hold and a way to sign in, never a wall at launch.
///
/// Open to guests, all from the app bundle so they work with no server permission:
/// the dictionary in the app and the 文型, 聴く with the system Japanese voice, 生の日本語.
/// 読む opens with the books that come with the app (N5 to N3); the harder ones need an account.

/// A one-line invitation used inside pages: "登录后可以…" with a button.
struct SignInLine: View {
  @Environment(AppState.self) var state
  let text: String
  var body: some View {
    HStack(spacing: 12) {
      Image(systemName: "lock").font(.footnote).foregroundStyle(Color.muted)
      Text(text).font(.footnote).foregroundStyle(Color.muted)
      Spacer(minLength: 0)
      Button("登录") { state.signing = true }.font(.footnote.weight(.semibold))
        .foregroundStyle(Color.ink).padding(.horizontal, 14).padding(.vertical, 7)
        .overlay(Capsule().stroke(Color.ink.opacity(0.5), lineWidth: 0.8))
    }.buttonStyle(.press).padding(.vertical, 12).padding(.horizontal, 16)
      .background(Color.kami.opacity(0.6), in: .rect(cornerRadius: 14))
      .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.hairline, lineWidth: 0.6))
  }
}

/// A whole tab that needs an account: the page title, what it holds, and one button.
struct LockedPage: View {
  @Environment(AppState.self) var state
  let title: String
  let glyph: String
  let lines: [String]
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        Header(title)
        VStack(spacing: 26) {
          Text(glyph).font(.mincho(64)).foregroundStyle(Color.ink.opacity(0.18))
            .frame(width: 120, height: 120)
            .overlay(Circle().stroke(Color.rule, lineWidth: 0.8))
          VStack(alignment: .leading, spacing: 14) {
            ForEach(lines, id: \.self) { line in
              HStack(alignment: .firstTextBaseline, spacing: 10) {
                Circle().fill(Color.shu).frame(width: 5, height: 5).offset(y: -3)
                Text(line).font(.song(16)).fixedSize(horizontal: false, vertical: true)
              }
            }
          }.frame(maxWidth: .infinity, alignment: .leading)
          Button {
            state.signing = true
          } label: {
            Text("登录 / 注册").actionLabel()
          }.buttonStyle(.press)
          Text("辞書和多読不用登录").font(.caption).foregroundStyle(Color.muted)
        }.padding(.top, 48)
      }.padding(.horizontal, 24).padding(.bottom, 40)
    }.paper()
  }
}

/// 我的 for a guest: an invitation to sign in, and the reading preferences that live on the device.
struct GuestProfile: View {
  @Environment(AppState.self) var state
  var body: some View {
    List {
      VStack(alignment: .leading, spacing: 18) {
        Header("我的")
        Button {
          state.signing = true
        } label: {
          HStack(alignment: .center, spacing: 16) {
            Fox(size: 52).padding(6).background(Color.yoruInk.opacity(0.95), in: .circle)
            VStack(alignment: .leading, spacing: 6) {
              Text("登录 / 注册").font(.song(22)).tracking(1)
              Text("存卡片、复习、应试、彼岸，都跟着账号走").font(.caption).opacity(0.75)
            }
            Spacer()
            Image(systemName: "arrow.right").opacity(0.8)
          }.hero(listed: true).padding(.bottom, 22)
        }.buttonStyle(.press).accessibilityIdentifier("guest-sign-in")
      }.listRowBackground(Color.clear).listRowSeparator(.hidden)
        .listRowInsets(.init(top: 8, leading: 0, bottom: 0, trailing: 0))
      PaperSettings()
    }.contentMargins(.horizontal, 24, for: .scrollContent).paper()
  }
}

import SwiftUI

struct DictionaryPage: View { var body: some View { Header("辞書") } }
struct ReadingPage: View { var body: some View { Header("读") } }
struct CardsPage: View { var body: some View { Header("卡片") } }
struct ExamsPage: View { var body: some View { Header("应试") } }
struct Shore: View { var body: some View { Text("彼岸") } }
struct Profile: View {
  @Environment(AppState.self) var state
  var body: some View {
    Button("登出") {
      Task {
        try await api.send("auth/logout", "POST")
        state.clear()
      }
    }
  }
}

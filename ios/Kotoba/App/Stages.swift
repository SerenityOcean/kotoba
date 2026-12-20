import SwiftUI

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
struct MediaShelf: View { var body: some View { Text("多読") } }
struct LibraryPage: View { var body: some View { Text("资料") } }

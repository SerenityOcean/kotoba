import UIKit

@MainActor final class ShortcutDelegate: NSObject, UIApplicationDelegate {
  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let config = UISceneConfiguration(name: nil, sessionRole: session.role)
    config.delegateClass = ShortcutScene.self
    if options.shortcutItem?.type == "search" { ShortcutScene.pending = true }
    return config
  }
}
@MainActor final class ShortcutScene: NSObject, UIWindowSceneDelegate {
  static var pending = false
  func windowScene(
    _ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    guard shortcutItem.type == "search" else {
      completionHandler(false)
      return
    }
    Self.pending = true
    NotificationCenter.default.post(name: .init("SearchShortcut"), object: nil)
    completionHandler(true)
  }
}

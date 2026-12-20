import XCTest

final class DemoTests: XCTestCase {
  @MainActor func testBrowse() throws {
    let app = XCUIApplication()
    app.launch()
    func shot(_ name: String) {
      let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      attachment.name = name
      attachment.lifetime = .keepAlways
      add(attachment)
    }
    let demo = app.buttons["先随便看看"]
    if demo.waitForExistence(timeout: 6) {
      shot("欢迎")
      demo.tap()
    }
    guard app.tabBars.firstMatch.waitForExistence(timeout: 15) else {
      shot("登录失败")
      XCTFail("体验账号未进入主界面")
      return
    }
    guard
      app.staticTexts.containing(NSPredicate(format: "label CONTAINS '共用的体验账号'")).firstMatch.exists
    else { throw XCTSkip("只在体验账号上跑") }
    sleep(2)
    shot("辞書")
    let field = app.textFields.firstMatch
    if field.exists {
      field.tap()
      shot("查词框")
      field.typeText("akirameta\n")
      sleep(2)
      shot("反查")
    }
    for title in ["读", "卡片", "应试", "我的"] {
      let tab = app.tabBars.buttons[title]
      if !tab.exists {
        shot("缺少" + title)
        XCTFail(title)
        return
      }
      tab.tap()
      sleep(2)
      shot(title)
    }
  }
}

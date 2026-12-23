import XCTest

final class FixtureTests: XCTestCase {
  @MainActor func testWritePath() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchEnvironment["KOTOBA_LOCAL"] = "1"
    app.launchArguments += ["-http://localhost:8080.u910001.lookups", "(\"我想借书\")"]
    app.launch()
    func shot(_ name: String) {
      let file = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      file.name = name
      file.lifetime = .keepAlways
      add(file)
    }
    func tap(_ e: XCUIElement) {
      XCTAssertTrue(e.waitForExistence(timeout: 8))
      e.tap()
    }
    func containing(_ label: String) -> XCUIElement {
      app.buttons.containing(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }
    // The app opens as a guest; sign-in lives behind 我的.
    if app.tabBars.buttons["我的"].waitForExistence(timeout: 10) {
      app.tabBars.buttons["我的"].tap()
      if app.buttons["guest-sign-in"].waitForExistence(timeout: 3) { app.buttons["guest-sign-in"].tap() }
    }
    if app.textFields["用户名"].waitForExistence(timeout: 5) {
      XCTAssertTrue(app.buttons["忘记密码"].waitForExistence(timeout: 5))
      XCTAssertFalse(app.buttons["先随便看看"].exists)
      tap(app.buttons["注册账号"])
      shot("注册")
      tap(app.buttons["已有账号，登录"])
      let user = app.textFields["用户名"]
      tap(user)
      user.typeText("fixture")
      shot("输入用户名")
      let password = app.secureTextFields.firstMatch
      tap(password)
      password.typeText("localtest")
      tap(app.buttons["登录"])
      // The simulator may offer to store the dummy password after successful login.
      XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 8))
      let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
      let decline = springboard.buttons.matching(
        NSPredicate(format: "label IN %@", ["以后", "Not Now", "稍后"])
      ).firstMatch
      if decline.waitForExistence(timeout: 3) { decline.tap() }
      if !app.tabBars.buttons["我的"].isHittable {
        app.terminate()
        app.launch()
      }
    }
    // This title and the fixture user must come from the isolated loopback server.
    tap(app.tabBars.buttons["我的"])
    XCTAssertTrue(app.staticTexts["fixture"].waitForExistence(timeout: 6))
    sleep(1)
    shot("目标入口")
    let shore = app.buttons["show-shore"]
    XCTAssertTrue(shore.waitForExistence(timeout: 5))
    shore.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.5)).tap()
    XCTAssertTrue(app.navigationBars["彼岸"].waitForExistence(timeout: 4))
    sleep(1)
    shot("彼岸目标")
    app.navigationBars.buttons.firstMatch.tap()
    tap(app.tabBars.buttons["辞書"])
    XCTAssertTrue(app.buttons["我想借书"].waitForExistence(timeout: 4))
    if app.buttons["我想借书"].exists {
      tap(app.buttons["我想借书"])
      XCTAssertTrue(app.buttons["复制译文"].waitForExistence(timeout: 6))
      shot("译成日语")
      tap(app.buttons["清空"].firstMatch)
    }
    let field = app.textFields.firstMatch
    tap(field)
    field.typeText("akirameta\n")
    tap(containing("諦める"))
    tap(containing("存成卡片"))
    XCTAssertTrue(containing("已存成卡片").waitForExistence(timeout: 5))
    shot("存卡")
    tap(app.tabBars.buttons["读"])
    tap(app.buttons["卡片"])
    tap(app.buttons["开始复习"])
    let input = app.textFields.firstMatch
    if !input.waitForExistence(timeout: 2) { tap(app.buttons["打字"]) }
    tap(input)
    input.typeText("akirameru\n")
    XCTAssertTrue(app.buttons["记住了"].waitForExistence(timeout: 5))
    shot("答对")
    tap(app.buttons["记住了"])
    XCTAssertTrue(app.buttons["回卡片"].waitForExistence(timeout: 5))
    shot("复习完成")
    tap(app.buttons["回卡片"])
    tap(app.tabBars.buttons["应试"])
    XCTAssertTrue(containing("开始做").waitForExistence(timeout: 5))
    shot("应试列表")
    tap(containing("开始做"))
    XCTAssertTrue(app.buttons["解析"].waitForExistence(timeout: 5))
    shot("试卷")
    tap(app.buttons["answer-1-1"])
    XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 5))
    XCTAssertTrue(
      app.alerts.firstMatch.staticTexts.containing(NSPredicate(format: "label CONTAINS '答对 1 / 1'"))
        .firstMatch.exists)
    shot("成绩")
  }
}

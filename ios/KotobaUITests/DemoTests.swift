import XCTest

final class DemoTests: XCTestCase {
  @MainActor func testEssayLayout() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launch()
    if app.buttons["先随便看看"].waitForExistence(timeout: 3) { app.buttons["先随便看看"].tap() }
    XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 14))
    guard
      app.staticTexts.containing(NSPredicate(format: "label CONTAINS '共用的体验账号'")).firstMatch.exists
    else { throw XCTSkip("只在体验账号上跑") }
    app.tabBars.buttons["读"].tap()
    app.buttons["资料"].tap()
    let essay = app.buttons["essay-article"].firstMatch
    XCTAssertTrue(essay.waitForExistence(timeout: 10))
    essay.tap()
    sleep(2)
    let initial = app.buttons["横排"].exists
    for label in initial ? ["横排", "竖排"] : ["竖排", "横排"] {
      app.buttons[label].tap()
      XCTAssertTrue(app.buttons[label == "横排" ? "竖排" : "横排"].waitForExistence(timeout: 6))
      sleep(1)
      let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      image.name = label
      image.lifetime = .keepAlways
      add(image)
    }
  }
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
      sleep(1)
      shot("查词框")
      field.typeText("akirameta\n")
      sleep(2)
      shot("反查")
      let result = app.buttons.containing(NSPredicate(format: "label CONTAINS '諦める'")).firstMatch
      if result.exists {
        result.tap()
        sleep(1)
        shot("词条")
        app.navigationBars.buttons.firstMatch.tap()
      }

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
      if title == "读" {
        let a = app.buttons.containing(
          NSPredicate(format: "label CONTAINS '开始读' OR label CONTAINS '接着读'")
        ).firstMatch
        if a.exists {
          a.tap()
          sleep(2)
          shot("阅读正文")
          if app.navigationBars.buttons.firstMatch.exists {
            app.navigationBars.buttons.firstMatch.tap()
          }
        }
        if app.buttons["多読"].exists {
          app.buttons["多読"].tap()
          sleep(1)
          shot("多読")
          if app.buttons["聴く"].exists {
            app.buttons["聴く"].tap()
            sleep(1)
            shot("听力")
            if app.buttons["audio-piece"].firstMatch.exists {
              app.buttons["audio-piece"].firstMatch.tap()
              sleep(1)
              shot("盲听")
              for mode in ["② 看字", "③ 跟读"] where app.buttons[mode].exists {
                app.buttons[mode].tap()
                sleep(1)
                shot(mode)
              }
              app.navigationBars.buttons.firstMatch.tap()
            }
            if app.buttons["生の日本語"].exists {
              app.buttons["生の日本語"].tap()
              if app.buttons["realia-piece"].firstMatch.exists {
                app.buttons["realia-piece"].firstMatch.tap()
                sleep(1)
                shot("生の日本語")
                app.navigationBars.buttons.firstMatch.tap()
              }
            }
          }
        }
        if app.buttons["资料"].exists {
          app.buttons["资料"].tap()
          sleep(1)
          shot("资料")
          if app.buttons["essay-article"].firstMatch.exists {
            app.buttons["essay-article"].firstMatch.tap()
            sleep(2)
            shot(app.buttons["横排"].exists ? "随笔" : "横排")
            app.navigationBars.buttons.firstMatch.tap()
          }
        }
      }
      if title == "卡片" && app.buttons["开始复习"].exists {
        app.buttons["开始复习"].tap()
        sleep(2)
        shot("复习")
        if app.buttons["退出复习"].exists { app.buttons["退出复习"].tap() }
      }
      if title == "我的" && app.buttons["show-shore"].exists {
        app.buttons["show-shore"].tap()
        sleep(2)
        shot("彼岸")
      }
      if title == "应试" {
        let a = app.buttons.containing(
          NSPredicate(format: "label CONTAINS '开始做' OR label CONTAINS '继续答题'")
        ).firstMatch
        if a.exists {
          a.tap()
          sleep(2)
          shot("做题")
          if app.navigationBars.buttons.firstMatch.exists {
            app.navigationBars.buttons.firstMatch.tap()
          }
        }
      }
    }
  }
}

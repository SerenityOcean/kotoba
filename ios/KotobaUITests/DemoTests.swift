import XCTest

final class DemoTests: XCTestCase {
  @MainActor func testEssayLayout() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launch()
    // The app opens as a guest; sign-in lives behind 我的.
    if app.tabBars.buttons["我的"].waitForExistence(timeout: 10) {
      app.tabBars.buttons["我的"].tap()
      if app.buttons["guest-sign-in"].waitForExistence(timeout: 3) { app.buttons["guest-sign-in"].tap() }
    }
    if app.buttons["先随便看看"].waitForExistence(timeout: 3) { app.buttons["先随便看看"].tap() }
    XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 14))
    guard
      app.staticTexts.containing(NSPredicate(format: "label CONTAINS '共用的体验账号'")).firstMatch
        .waitForExistence(timeout: 30)
    else { throw XCTSkip("只在体验账号上跑") }
    app.tabBars.buttons["读"].tap()
    app.buttons["资料"].tap()
    let essay = app.buttons["essay-article"].firstMatch
    XCTAssertTrue(essay.waitForExistence(timeout: 30))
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
    // The app opens as a guest; sign-in lives behind 我的.
    if app.tabBars.buttons["我的"].waitForExistence(timeout: 10) {
      app.tabBars.buttons["我的"].tap()
      if app.buttons["guest-sign-in"].waitForExistence(timeout: 3) { app.buttons["guest-sign-in"].tap() }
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
      app.staticTexts.containing(NSPredicate(format: "label CONTAINS '共用的体验账号'")).firstMatch
        .waitForExistence(timeout: 30)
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
      // 卡片 lives under 读.
      if title == "卡片" { app.tabBars.buttons["读"].tap() }
      let tab = title == "卡片" ? app.buttons[title].firstMatch : app.tabBars.buttons[title]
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
        if app.tabBars.buttons["多読"].exists {
          app.tabBars.buttons["多読"].tap()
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
  /// Changing the paper again and again, and leaving the app and coming back, must not bring it down:
  /// the root view is redrawn off the main thread while things are moving.
  @MainActor func testPaper() throws {
    let app = XCUIApplication()
    app.launch()
    XCTAssertTrue(app.tabBars.buttons["我的"].waitForExistence(timeout: 15))
    app.tabBars.buttons["我的"].tap()
    let washi = app.buttons["和紙"].firstMatch
    XCTAssertTrue(washi.waitForExistence(timeout: 10))
    for _ in 0..<3 where !washi.isHittable { app.swipeUp(velocity: .slow) }
    func shot(_ name: String) {
      let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      attachment.name = name
      attachment.lifetime = .keepAlways
      add(attachment)
    }
    app.buttons["雪夜"].firstMatch.tap()
    shot("我的·雪夜")
    app.tabBars.buttons["多読"].tap()
    sleep(1)
    shot("多読·雪夜")
    app.tabBars.buttons["我的"].tap()
    for _ in 0..<3 {
      for name in ["桜", "青海波", "紅葉", "雪夜", "和紙"] {
        let paper = app.buttons[name].firstMatch
        XCTAssertTrue(paper.exists, name)
        paper.tap()
        XCTAssertEqual(app.state, .runningForeground, name)
      }
      app.tabBars.buttons["多読"].tap()
      app.tabBars.buttons["我的"].tap()
    }
    XCUIDevice.shared.press(.home)
    app.activate()
    XCTAssertTrue(washi.waitForExistence(timeout: 10))
  }
  /// 多読: turn to a story, read what it is about, then decide to read it. And 彼岸's river.
  @MainActor func testStories() throws {
    let app = XCUIApplication()
    app.launch()
    func shot(_ name: String) {
      let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      attachment.name = name
      attachment.lifetime = .keepAlways
      add(attachment)
    }
    XCTAssertTrue(app.tabBars.buttons["多読"].waitForExistence(timeout: 15))
    app.tabBars.buttons["我的"].tap()
    if app.buttons["guest-sign-in"].waitForExistence(timeout: 3) {
      app.tabBars.buttons["多読"].tap()
      // Books that come with the app: open, read and set aside without an account.
      let hook = app.buttons["story-hook"]
      XCTAssertTrue(hook.waitForExistence(timeout: 5))
      sleep(1)
      shot("访客")
      // Every book on one page: open one, come back to the same page, then to the deck.
      app.buttons["all-books"].tap()
      XCTAssertTrue(app.staticTexts["books-count"].waitForExistence(timeout: 5))
      XCTAssertEqual(app.staticTexts["books-count"].label, "67 本")
      sleep(1)
      shot("全部的书")
      app.buttons["all-book"].firstMatch.tap()
      XCTAssertTrue(app.staticTexts["story-intro"].waitForExistence(timeout: 5))
      app.navigationBars.buttons.firstMatch.tap()
      XCTAssertTrue(app.staticTexts["books-count"].waitForExistence(timeout: 5))
      app.navigationBars.buttons.firstMatch.tap()
      XCTAssertTrue(hook.waitForExistence(timeout: 5))
      sleep(1)
      hook.tap()
      XCTAssertTrue(app.staticTexts["story-intro"].waitForExistence(timeout: 5))
      XCTAssertTrue(app.buttons["稍后读"].exists)
      app.buttons["story-start"].tap()
      XCTAssertTrue(app.progressIndicators["reader-progress"].waitForExistence(timeout: 5))
      shot("访客正文")
      // Touching a word brings up its meaning; touching blank paper puts it away.
      let page = app.textViews.firstMatch
      page.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: 30, dy: 24)).tap()
      XCTAssertTrue(app.staticTexts["word-title"].waitForExistence(timeout: 5))
      sleep(1)
      shot("点词")
      app.buttons["收起释义"].tap()
      XCTAssertTrue(app.staticTexts["word-title"].waitForNonExistence(timeout: 5))
      // Reading to the last line is 100%, and the book remembers it was finished.
      let bar = app.progressIndicators["reader-progress"]
      for _ in 0..<8 where bar.value as? String != "100%" { app.swipeUp(velocity: .fast) }
      XCTAssertEqual(bar.value as? String, "100%")
      app.navigationBars.buttons.firstMatch.tap()
      XCTAssertTrue(app.buttons["再读一遍"].waitForExistence(timeout: 5))
      app.navigationBars.buttons.firstMatch.tap()
      XCTAssertTrue(hook.waitForExistence(timeout: 5))
      app.tabBars.buttons["我的"].tap()
      app.buttons["guest-sign-in"].tap()
      XCTAssertTrue(app.buttons["先随便看看"].waitForExistence(timeout: 5))
      sleep(1)
      shot("登录·写字")
      sleep(3)
      shot("登录")
      app.buttons["先随便看看"].tap()
      XCTAssertTrue(app.buttons["show-shore"].waitForExistence(timeout: 15) || app.tabBars.firstMatch.exists)
    }
    app.tabBars.buttons["我的"].tap()
    XCTAssertTrue(app.buttons["show-shore"].waitForExistence(timeout: 30))
    app.buttons["show-shore"].tap()
    sleep(5)
    shot("彼岸")
    app.swipeUp()
    shot("足迹")
    // The tab bar folds away on scrolling down.
    app.swipeDown()
    app.navigationBars.buttons.firstMatch.tap()

    app.tabBars.buttons["多読"].tap()
    app.buttons["読む"].tap()
    let spine = app.buttons["story-spine"].firstMatch
    XCTAssertTrue(spine.waitForExistence(timeout: 30))
    let spines = app.buttons.matching(identifier: "story-spine")
    let hook = app.buttons["story-hook"]
    let before = hook.label
    // The wheel: touch a book beside the one on top and it comes up, and the cover with it.
    func top() -> XCUIElement { spines.matching(NSPredicate(format: "isSelected == true")).firstMatch }
    let first = top().label
    top().coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)).withOffset(CGVector(dx: 62, dy: 0)).tap()
    sleep(2)
    let second = top().label
    XCTAssertNotEqual(second, first)
    XCTAssertNotEqual(hook.label, before)
    XCTAssertTrue(app.buttons.matching(identifier: "story-cover")
      .matching(NSPredicate(format: "label BEGINSWITH %@", second)).firstMatch.isHittable)
    // A push sends it round; it stops on a book and the cover is that book's.
    let grip = top().coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
    grip.press(
      forDuration: 0.02, thenDragTo: grip.withOffset(CGVector(dx: -120, dy: 0)), withVelocity: .fast,
      thenHoldForDuration: 0)
    sleep(3)
    let third = top().label
    XCTAssertNotEqual(third, second)
    XCTAssertTrue(app.buttons.matching(identifier: "story-cover")
      .matching(NSPredicate(format: "label BEGINSWITH %@", third)).firstMatch.isHittable)
    // And turning the covers turns the wheel.
    app.buttons.matching(identifier: "story-cover").matching(NSPredicate(format: "label BEGINSWITH %@", third))
      .firstMatch.swipeLeft()
    sleep(2)
    XCTAssertNotEqual(top().label, third)
    shot("书架")
    hook.tap()
    XCTAssertTrue(app.staticTexts["story-intro"].waitForExistence(timeout: 5))
    sleep(1)
    shot("介绍")
    app.buttons["story-start"].tap()
    XCTAssertTrue(app.progressIndicators["reader-progress"].waitForExistence(timeout: 30))
    shot("正文")
    app.navigationBars.buttons.firstMatch.tap()
    XCTAssertTrue(app.buttons["story-start"].waitForExistence(timeout: 5))
    app.navigationBars.buttons.firstMatch.tap()
    XCTAssertTrue(hook.waitForExistence(timeout: 5))
    app.buttons["生の日本語"].tap()
    XCTAssertTrue(app.buttons["realia-piece"].firstMatch.waitForExistence(timeout: 5))
    shot("生の日本語")
  }
}

# 可特巴 · iPhone

用 Xcode 打开 [Kotoba.xcodeproj](Kotoba.xcodeproj)，选择 **Kotoba** 和 iPhone 模拟器，按 ⌘R。不登录也能查词、读多読和听力；要看完整功能，在登录页点「先随便看看」进入共用的体验账号。最低 iOS 26，当前在 Xcode 27 的 iOS 27 模拟器上检查。真机需要在 Signing & Capabilities 中选择自己的开发团队。

[模拟器截图](QA/index.html)（改版之前的界面，还没重拍）· [接口与待办](BACKEND-NOTES.md)

## 页面

| 入口 | 走法 |
| --- | --- |
| 辞書 | 启动页，不用登录。可输入中文、日语、罗马字、英文和活用形，先查手机里的词库。整句中文触发流式翻译（需登录）。 |
| 读 | 需登录。分阅读、卡片、资料三栏。点一个词看释义；长按正文选择文字，可拆解、提问、翻译、朗读、涂色。随笔可切换竖排和横排。 |
| 多読 | 不用登录。読む自带 67 本 N5～N3 的书（登录后再加上网站的），下面的齿轮转着选书，点封面先看介绍，点一个词看释义，四方格按钮打开全部的书；聴く 28 段中 22 段用随 App 打包的录音，6 段用系统日语语音；还有生の日本語。 |
| 卡片 | 在「读」里。今日、包、状态筛选、卡片详情、增删改、补读音。右上角「…」管理包，支持粘贴和 Anki 文字导入。开始复习后全屏打字或翻卡。 |
| 应试 | 按考期、状态筛选，点卷子答题。学习模式可在选区菜单里涂色。支持标难度、错题、解析、继续作答和记录成绩。 |
| 我的 | 切换读书的纸、昼夜、新词上限和音效。正式账号可管理密码、邮箱、设备、导出及注销。点彼岸卡或页头倒计时查看周活动。 |

## 相对第三版设计

- 网页的七个入口归为五个标签：辞書、读、多読、应试、我的。彼岸放进「我的」和各页倒计时，复习从卡片页全屏打开。多読沿用第三版第二轮的三项结构，未加入视频页。
- 登录页是一轮升起的朱红太阳（`Sunrise.swift`，着色器在运行时编译）和一笔一笔画出来的「可特巴」（`Wordmark.swift`）。打开「减弱动态效果」时不播放动画。
- 设计稿使用 393 × 852 的静态画板。实际界面采用系统安全区、玻璃标签栏、表单、菜单、键盘与半屏弹窗。正文由 TextKit 排版，振假名单独绘制，选中时只取原文。横排随笔保留图片，VoiceOver 开启时使用横排。
- 线上体验账号内容随服务器变化。试卷、目标、译文和保存结果的截图使用本地测试数据。预览按功能排放，图下标注数据来源。

## 开发与验证

工程已包含共享方案。日常运行无需 XcodeGen 和第三方包。改动工程配置或新增源文件时修改 `project.yml` 并在此目录执行 `xcodegen generate`。用支持 `node:module.stripTypeScriptTypes` 的 Node 运行 `node scripts/export.mjs` 刷新词表、活用规则、初级汉字、听力与生活日语。可传入当前前端的 `src/media/listening` 绝对路径来更新录音台词。脚本只读取可信的同仓库源码。本次台词包含主分支 066fd03 的更新。

多読自带的书放在 `Shelf/texts`，改完运行 `python3 Shelf/build.py` 重新打包。其中 13 篇由 AI 撰写，书里已标明；其余来自青空文庫。

辞書先查 App 自带的 `Kotoba/Resources/dict.sqlite`（约 6 万词：有中文释义的、常用的、JLPT 范围内的），登录后再向服务器补生僻词。用 `python3 Dict/build.py <词典原始数据目录>` 重新生成，它直接调用后端的 `DictImport`，两边的内容基本一致；基础词缺的中文释义在 `Dict/basic.tsv`，由 AI 撰写。

默认连接 https://kotoba.work 。Debug 下可在 Run → Arguments → Environment Variables 添加 `KOTOBA_LOCAL=1`，改用模拟器可访问的 http://localhost:8080 。Release 忽略此选项。

在本目录运行测试。同一台模拟器的各项测试按顺序执行。

```sh
xcodebuild -scheme Kotoba -destination 'platform=iOS Simulator,name=iPhone 17' test
xcodebuild -scheme Demo -destination 'platform=iOS Simulator,name=iPhone 17' -parallel-testing-enabled NO test
```

Demo 在专用模拟器上使用体验账号浏览，不提交学习记录。Fixture 使用内存里的虚构数据，测试前在单独终端启动 `python3 scripts/fixture.py`，然后执行以下命令。每次测试后按 Ctrl+C 关闭服务，下次重启以还原数据。

```sh
xcodebuild -scheme Fixture -destination 'platform=iOS Simulator,name=iPhone 17' -parallel-testing-enabled NO test
```

| 检查 | 范围 |
| --- | --- |
| KotobaTests | 罗马字、答案、活用、查词、振假名、日期、流式事件、媒体数据、会话、试卷涂色与压缩牌组，以及手机词库、点词、自带的书和录音。共 19 个测试方法。 |
| Demo | 五个标签、辞書结果与词条、阅读正文、多読、听力三种模式、生活日语、随笔横竖排、复习入口、彼岸。不同账号的内容可能为空。 |
| Fixture | 模拟登录、翻译、存卡、打字复习和评分、答题保存及交卷。服务校验写请求的 XSRF 头。 |
| 外观 | iPhone 17e 登录页日间、夜间、最大辅助字号。并未逐页用 VoiceOver 或全部字号验收。 |

测试范围不含真实用户的增删改、实际 AI 输出质量、邮件、付费、真机录音、锁屏连续播放、iOS 26 运行时或上架签名。

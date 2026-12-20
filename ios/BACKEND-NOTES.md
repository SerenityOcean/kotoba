# iOS 接口与边界

本次只改动 ios 目录，直接使用现有 /api 接口。没有数据库迁移或后端配置变更。

- 使用 URLSession Cookie 会话。非 GET 请求取 XSRF-TOKEN 填入 X-XSRF-TOKEN，401 返回登录页。应用不保存明文密码。体验账号使用现有 auth/demo。
- 词典将本地精选数据与 dict/search 结果合并。dict/translate 和 analyze/ask/stream 解析 delta、done 和 error 事件。analyze 的现有请求只接受 text，翻译和提问可带 context。未增加新字段。
- 文章阅读位置、文章涂色、查词历史和听过状态按服务器及账号在本机保存。书籍位置调用现有接口。试卷涂色按照网页的 UTF-16 偏移写入 highlights，试卷进度携带 base，409 时提示重新载入，未合并两台设备同时写入的答案。涂色为整份更新，避免同时在两端编辑。
- Anki 兼容包在本机提取 collection.anki2 或 collection.anki21，SQLite 只读，选一组笔记和一对文字字段，经 cards/import 导入。单批最多 5000 条，文件上限 512 MiB，集合解压后上限 64 MiB。暂不处理新版 zstd 包、附件和多个背面字段。
- 音频使用 audio/listen 路径。线上尚未提供对应文件时尝试使用系统日语发音。跟读录音在临时目录，退出练习时清理。资料随笔只支持常用排版，竖排主要呈现文字，插图请切换横排。网页的互动五十音表与脚注未完整移植。
- 后续再评估 GitHub 登录。系统网页授权回调与原生会话的衔接方式尚未约定。未接入资料包购买，只展示免费或已有的内容。未做 EPUB、PDF、docx 导入、视频、组件、Spotlight 或 iPad 专用布局。

import { CAT, STORY, STORY_ZH, TADOKU, WORDS, esc, findWord, searchWords } from "./data.js"

function tokenButton(token) {
  if (!token.g && !token.r) return `<span class="punct">${esc(token.w)}</span>`
  const ruby = token.r && token.r !== token.w
  const inner = ruby
    ? `<ruby${token.hard ? " data-hard" : ""}>${esc(token.w)}<rt>${esc(token.r)}</rt></ruby>`
    : esc(token.w)
  return `<button type="button" class="tok" data-w="${esc(token.w)}" data-r="${esc(token.r ?? "")}" data-g="${esc(token.g ?? "")}">${inner}</button>`
}

function storyLines() {
  return STORY.map((line) => {
    let html = ""
    for (let i = 0; i < line.length; i += 1) {
      const token = line[i]
      const next = line[i + 1]
      const glue = next && !next.g && !next.r && "。、！？".includes(next.w) ? next.w : ""
      if (glue) i += 1
      const body = (!token.g && !token.r)
        ? `<span class="punct">${esc(token.w)}</span>`
        : tokenButton(token)
      const tail = glue ? `<span class="punct">${esc(glue)}</span>` : ""
      html += `<span class="unit">${body}${tail}</span>`
    }
    return `<p class="line jp" lang="ja">${html}</p>`
  }).join("")
}

function fan(words) {
  const stack = (words.length ? words : ["朝", "また", "猫"]).slice(0, 3)
  return `<div class="fan" aria-hidden="true">${stack.map((word) => `<span class="jp" lang="ja">${esc(word)}</span>`).join("")}</div>`
}

export function cover(state) {
  const saved = state.saved.map((card) => card.w)
  return `
    <section class="hero">
      <div>
        <p class="kicker">零基础也能读</p>
        <h1 class="h1">五十音背完了，<br>下一步，读个故事。</h1>
        <p class="lede">中国留学生小林，和一只总偷吃早饭的白猫大福。词不从词表里来，从你正在读的这一句里来。</p>
        <div class="row">
          <a class="seal" href="#/enter">把名字写上</a>
          <a class="quiet" href="#/reader/note">先读这一页</a>
        </div>
        <div class="hanko" aria-hidden="true">読</div>
      </div>
      <article class="spread">
        <div class="book-edge">
          <span class="book-kanji">猫</span>
          <span class="book-meta">N5 · 入门</span>
        </div>
        <div class="page">
          <div class="cat">${CAT}</div>
          <p class="page-kicker">リンの東京ノート</p>
          ${storyLines()}
          <div class="note" id="note">
            <div>
              <p class="note-reading jp" id="note-reading">点一个有下划线的词</p>
              <p class="note-mean" id="note-mean"></p>
            </div>
            <button type="button" class="quiet" id="note-save" hidden>收入卡片</button>
          </div>
          <p class="zh" id="zh" hidden>${esc(STORY_ZH)}</p>
          <button type="button" class="quiet" id="toggle-zh" style="margin-top:8px">看中文</button>
        </div>
      </article>
    </section>
    <section class="komas">
      <article class="koma">
        <p class="kicker">其の一</p>
        <h3>读</h3>
        <p>全文注好振假名。不认识的，点一下。</p>
        <div class="koma-body">
          <div>
            <p class="mini-word jp" lang="ja"><ruby>大福<rt>だいふく</rt></ruby></p>
            <p class="bubble">猫的名字 · 本来是一种糯米点心</p>
          </div>
        </div>
      </article>
      <article class="koma">
        <p class="kicker">其の二</p>
        <h3>存</h3>
        <p>想记住的，收成卡片。一个词一张。</p>
        <div class="koma-body">${fan(saved.length ? saved : ["朝", "また", "猫"])}</div>
      </article>
      <article class="koma">
        <p class="kicker">其の三</p>
        <h3>记</h3>
        <p>隔几天它回来。看字，打读音。</p>
        <div class="koma-body">
          <div class="cover-type">
            <p class="mini-word jp" lang="ja">猫</p>
            <input id="cover-type" class="line-input jp" lang="ja" autocomplete="off" spellcheck="false" placeholder="试试打 neko" aria-label="打出猫的读音">
            <p class="ok-line" id="cover-ok"></p>
          </div>
        </div>
      </article>
    </section>
    <div class="section-head">
      <h2>读完这一年，还有更长的路。</h2>
      <p class="fine">存自己的文章、拆长句、背自己的卡片、做到考试那天。</p>
    </div>
    <ul class="features">
      <li><span class="jp">読</span><span>阅读</span><span>存下文章，选中一句就地拆开。</span></li>
      <li><span class="jp">拆</span><span>拆解</span><span>翻译、活用、语法，勾一下变成卡片。</span></li>
      <li><span class="jp">記</span><span>卡片</span><span>打出读音才算记住。打错了，照着再打一遍。</span></li>
      <li><span class="jp">考</span><span>应试</span><span>点下去就对答案，也可以收回来重选。</span></li>
      <li><span class="jp">到</span><span>彼岸</span><span>立一个日子。每天做了多少，格子自己会深。</span></li>
    </ul>
    <section class="pack-row">
      <div>
        <p class="kicker">资料包</p>
        <h2 class="block-title">作者写好的第一本笔记。</h2>
        <p class="lede">一百个入门词，二十个小故事。解锁之后放进你自己的书桌。</p>
        <div class="row"><a class="seal" href="#/library">看看这本笔记</a></div>
      </div>
      <a class="book" href="#/library">
        <span class="book-glyph">猫</span>
        <span class="kicker">N5 · 入门</span>
        <strong lang="ja">リンの東京ノート</strong>
        <p>小林和大福在东京的第一年。</p>
        <span class="price">¥0.99</span>
      </a>
    </section>
  `
}

export function enter(state) {
  if (state.name) {
    return `
      <section class="enter">
        <p class="kicker">落名</p>
        <h1 class="h1">${esc(state.name)}，名字已经在这本笔记上。</h1>
        <div class="row"><a class="seal" href="#/desk">回到书桌</a></div>
      </section>`
  }
  return `
    <section class="enter">
      <p class="kicker">落名</p>
      <h1 class="h1">把名字写在这本笔记上。</h1>
      <p class="lede">这只是预览里的名字。密码不会离开这一页，也不会送到原来的服务器。</p>
      <form id="enter-form">
        <label class="field"><span>名字</span><input name="name" required maxlength="24" autocomplete="nickname" placeholder="怎么称呼你"></label>
        <label class="field"><span>密码</span><input name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="至少 8 位"></label>
        <div class="row"><button class="seal" type="submit">写上</button><a class="quiet" href="#/cover">先不写</a></div>
        <p class="fine" id="enter-error"></p>
      </form>
    </section>`
}

export function desk(state) {
  const due = state.saved.length
  const who = state.name ? `${esc(state.name)}，` : ""
  const title = due ? `有 ${due} 个词在等你打出读音。` : "今天的纸还是空白的。"
  const lede = due
    ? "它们是你刚才从故事里留下的。看字，把读音打出来。"
    : "词还没从文章里走下来。先读一页，再让它们回来找你。"
  const primary = due
    ? `<a class="seal" href="#/review">开始这一轮</a>`
    : `<a class="seal" href="#/reader/note">读第一页</a>`
  return `
    <p class="kicker" id="today"></p>
    <h1 class="h1">${who}${title}</h1>
    <p class="lede">${lede}</p>
    <div class="row">${primary}<a class="quiet" href="#/higan">立一个彼岸</a></div>
    <section class="ledger" aria-label="今天">
      <div><strong>${due ? String(due) : "无"}</strong><span>待复习</span></div>
      <div><strong>无</strong><span>今日已读</span></div>
      <div><strong>${due ? String(due) : "无"}</strong><span>留下的词</span></div>
    </section>
    ${due ? `<div class="koma-body" style="justify-content:start">${fan(state.saved.map((card) => card.w))}</div>` : ""}
    <p class="quote">今天读的一句，比明天的计划更近。</p>
  `
}

export function shelf(state) {
  const mine = state.articles
    .filter((article) => article.mine)
    .map((article) => `
      <a class="manuscript" href="#/reader/${esc(article.id)}">
        <p class="kicker">我的</p>
        <h3>${esc(article.title)}</h3>
        <p class="fine">注音留在正式应用里做。这里先把文字放上书桌。</p>
      </a>`).join("")
  return `
    <p class="kicker">阅读</p>
    <h1 class="h1">纸上还空着的时候，就从这一页开始。</h1>
    <div class="manuscripts">
      <a class="manuscript" href="#/reader/note">
        <p class="kicker">N5 · 样例</p>
        <h3 lang="ja">リンの東京ノート</h3>
        <p class="jp" lang="ja">朝、テーブルにパンがありました。</p>
      </a>
      <button type="button" class="manuscript ghost" id="open-compose">把你正在读的那篇放上来</button>
      ${mine}
    </div>
    <form id="article-form" class="compose" hidden>
      <label class="field"><span>题目</span><input name="title" required maxlength="40" placeholder="这篇叫什么"></label>
      <label class="field"><span>正文</span><textarea name="body" required placeholder="先贴一段日语"></textarea></label>
      <div class="row"><button class="seal" type="submit">放上书桌</button></div>
      <p class="fine">预览不连词典，不会给这段注音。</p>
    </form>
  `
}

export function reader(state, id) {
  const article = state.articles.find((item) => item.id === id) ?? state.articles[0]
  const body = article.tokens
    ? `<div class="reader">${storyLines()}</div>`
    : `<div class="reader"><p class="plain-read jp" lang="ja">${esc(article.body)}</p></div>`
  return `
    <a class="back" href="#/shelf">← 阅读</a>
    <h1 class="h1" style="font-size:2rem;margin-top:12px">${esc(article.title)}</h1>
    <div class="furi-switch" role="group" aria-label="振假名">
      <button type="button" data-furi="all" aria-pressed="${state.furi === "all"}">全部</button>
      <button type="button" data-furi="hard" aria-pressed="${state.furi === "hard"}">只注难字</button>
      <button type="button" data-furi="hide" aria-pressed="${state.furi === "hide"}">隐藏</button>
    </div>
    <div class="reader-layout">
      ${body}
      <aside class="panel" id="panel">
        <h3>栏外</h3>
        <p class="fine">选中一句，或点一个词。拆开和翻译在这页只作演示，不调用模型。</p>
      </aside>
    </div>
  `
}

export function dict(state, id) {
  if (id) {
    const word = findWord(id)
    if (!word) return `<p>没有这条。</p><a class="back" href="#/dict">返回</a>`
    return `
      <a class="back" href="#/dict">← 辞书</a>
      <p class="entry-reading jp" lang="ja">${esc(word.r)}</p>
      <h1 class="entry-word jp" lang="ja">${esc(word.w)}</h1>
      <div class="tags"><span>${esc(word.pos)}</span><span>${esc(word.level)}</span></div>
      <ol class="senses">${word.senses.map((sense, index) => `<li>${index + 1}　${esc(sense)}</li>`).join("")}</ol>
      ${word.use ? `<div class="chips">${word.use.map((item) => `<span class="jp" lang="ja">${esc(item)}</span>`).join("")}</div>` : ""}
      ${word.note ? `<p class="lede">${esc(word.note)}</p>` : ""}
      <div class="row"><button type="button" class="seal" data-save-word="${esc(word.w)}" data-r="${esc(word.r)}" data-g="${esc(word.senses[0])}">收入卡片</button></div>
    `
  }
  const hits = searchWords(state.query)
  return `
    <p class="kicker">辞书</p>
    <h1 class="h1">查一个词，或一句里的说法。</h1>
    <form class="search" id="dict-form" role="search">
      <label class="fine" for="q">搜索</label>
      <input id="q" value="${esc(state.query)}" placeholder="汉字、假名、中文" autocomplete="off" spellcheck="false">
    </form>
    <ul class="hits" id="hits">${hitList(hits)}</ul>
    <p class="fine">预览里是一小本样例词库，正式词库会放在服务器上。查「勉強」可以打开一条完整的。</p>
  `
}

export function hitList(hits) {
  if (!hits.length) return `<li class="fine">这一本里还没有。</li>`
  return hits.map((word) => `
    <li><a class="dict-hit" href="#/dict/${esc(word.id)}">
      <span class="jp" lang="ja">${esc(word.r)}</span>
      <strong class="jp" lang="ja">${esc(word.w)}</strong>
      <small>${esc(word.senses[0])}</small>
    </a></li>`).join("")
}

export function cards(state) {
  if (!state.saved.length) {
    return `
      <p class="kicker">卡片</p>
      <h1 class="h1">还没有从文章里留下词。</h1>
      <p class="lede">读的时候点一个词，它就会落在这里。</p>
      <div class="row"><a class="seal" href="#/reader/note">回到那一页</a></div>`
  }
  return `
    <p class="kicker">卡片</p>
    <h1 class="h1">这些词是你自己留下的。</h1>
    <ul class="card-list">
      ${state.saved.map((card) => `
        <li><a class="card-link" href="#/review">
          <span class="jp" lang="ja">${esc(card.w)}</span>
          <small class="fine">${esc(card.g)}</small>
        </a></li>`).join("")}
    </ul>
    <div class="row"><a class="seal" href="#/review">打出读音</a></div>
  `
}

export function review(state) {
  if (!state.saved.length) {
    return `
      <section class="review-wrap">
        <p class="kicker">复习</p>
        <h1 class="h1">还没有要打的词。</h1>
        <div class="row" style="justify-content:center"><a class="seal" href="#/reader/note">先去读</a></div>
      </section>`
  }
  const card = state.saved[state.reviewIndex % state.saved.length]
  return `
    <section class="review-wrap">
      <p class="kicker">第 ${state.reviewIndex + 1} 张</p>
      <p class="review-front jp" lang="ja">${esc(card.w)}</p>
      <input id="reading-input" class="line-input jp" lang="ja" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="打读音" aria-label="打出读音">
      <p class="ok-line" id="review-status" aria-live="polite"></p>
      <p class="fine">罗马字会变成假名。回车提交。打错了要照着打对，才能到下一张。</p>
    </section>`
}

export function higan(state) {
  const goal = state.goal
  const label = goal ? `${esc(goal.title)} · ${esc(goal.date)}` : "还没有彼岸"
  return `
    <p class="kicker">彼岸</p>
    <h1 class="h1">${goal ? esc(goal.title) : "立一个彼岸。"}</h1>
    <p class="lede">${goal ? "这一天写在前面。每天读过、背过，河就往前一点。" : "要抵达哪里，哪一天。比如下一次考试。"}</p>
    <svg class="river" viewBox="0 0 800 150" role="img" aria-label="${label}">
      <path d="M30 96 C 150 96, 190 46, 320 52 S 540 118, 770 64" fill="none" stroke="currentColor" stroke-width="1.4"/>
      <path class="done" d="M30 96 C 150 96, 190 46, 320 52" fill="none" stroke="currentColor" stroke-width="2.2" opacity="${goal ? 1 : 0.25}"/>
      <circle cx="30" cy="96" r="4" fill="currentColor"/>
      <circle cx="770" cy="64" r="4" fill="none" stroke="currentColor"/>
      <circle cx="640" cy="34" r="9" fill="none" stroke="currentColor"/>
      <text x="24" y="124" fill="currentColor" font-size="13">此岸</text>
      <text x="736" y="92" fill="currentColor" font-size="13">彼岸</text>
    </svg>
    <form id="goal-form">
      <label class="field"><span>目标</span><input name="title" required maxlength="30" value="${goal ? esc(goal.title) : ""}" placeholder="JLPT N2"></label>
      <label class="field"><span>日期</span><input name="date" type="date" required value="${goal ? esc(goal.date) : ""}"></label>
      <div class="row"><button class="seal" type="submit">${goal ? "改一下" : "启程"}</button></div>
      <p class="fine" id="goal-error"></p>
    </form>
  `
}

export function tadoku() {
  const tiles = TADOKU.map((item) => {
    if (item.kind === "cover") {
      return `<article class="tile cover"><p class="glyph jp">${esc(item.glyph)}</p><p class="kicker">${esc(item.level)} · ${esc(item.by)}</p><h3>${esc(item.title)}</h3><p class="fine">${item.chars} 字 · 约 ${item.minutes} 分钟</p></article>`
    }
    if (item.kind === "quote") {
      return `<article class="tile quote"><p class="kicker">${esc(item.level)} · ${esc(item.by)}</p><h3 class="jp" lang="ja">${esc(item.line)}</h3></article>`
    }
    return `<article class="tile plain"><p class="kicker">${esc(item.level)} · ${esc(item.by)}</p><h3>${esc(item.title)}</h3><p class="jp" lang="ja">${esc(item.line)}</p><p class="fine">${item.chars} 字 · 约 ${item.minutes} 分钟</p></article>`
  }).join("")
  return `
    <p class="kicker">多读</p>
    <h1 class="h1">大致读得懂的，一篇接一篇。</h1>
    <p class="lede">下面三张是预览用的样例，不是资料库里的文章。</p>
    <div class="tadoku">${tiles}</div>
  `
}

export function library() {
  return `
    <p class="kicker">资料</p>
    <h1 class="h1">一本已经写好的笔记。</h1>
    <div class="library">
      <a class="book" href="#/reader/note">
        <span class="book-glyph">猫</span>
        <span class="kicker">N5 · 入门</span>
        <strong lang="ja">リンの東京ノート</strong>
        <p>100 张卡，20 篇小故事。</p>
        <span class="price">先试读</span>
      </a>
      <article class="wait">
        <p class="glyph jp">続</p>
        <p class="kicker">つづく</p>
        <strong>敬请期待</strong>
        <p class="fine">下一本还在写。写好了，它会出现在这个空位上。</p>
      </article>
    </div>
  `
}

const EXAM_CHOICES = [
  "小林さんが食べました",
  "猫の大福が食べました",
  "店が休みでした",
  "友だちが持っていきました",
]

export function exam(state) {
  const picked = state.exam
  const choices = EXAM_CHOICES.map((text, index) => {
    const right = index === 1
    const cls = picked == null ? "" : right ? "is-right" : picked === index ? "is-wrong" : ""
    return `<button type="button" class="choice ${cls}" data-choice="${index}" ${picked != null && picked !== index ? "disabled" : ""}><span>${index + 1}</span><span class="jp" lang="ja">${esc(text)}</span></button>`
  }).join("")
  const explain = picked == null
    ? ""
    : `<p class="lede">${picked === 1 ? "对。淋浴回来面包就没了，猫也不见了。" : "再看一眼猫去了哪里。点中的那一项可以收回来。"}</p>`
  return `
    <p class="kicker">应试 · 样例一题</p>
    <h1 class="h1">点下去就知道，点回去还能重来。</h1>
    <p class="passage jp" lang="ja">朝、テーブルにパンがありました。シャワーのあと、パンがありません。猫の大福も、いません。</p>
    <p class="lede">問　パンがありません。とありますが、どうしてですか。</p>
    <div>${choices}</div>
    ${explain}
    <p class="fine">这一题是为预览写的，不是真题。</p>
  `
}

export const VIEWS = {
  cover, enter, desk, shelf, reader, dict, cards, review, higan, tadoku, library, exam,
}

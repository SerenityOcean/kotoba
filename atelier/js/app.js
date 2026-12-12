import { CRUMB, NAV, esc, searchWords } from "./data.js"
import { sameKana, toKana } from "./kana.js"
import { VIEWS, hitList } from "./views.js"

const state = {
  name: sessionStorage.getItem("atelier-name") || "",
  theme: localStorage.getItem("atelier-theme") || "day",
  paper: localStorage.getItem("atelier-paper") || "washi",
  furi: "all",
  saved: JSON.parse(sessionStorage.getItem("atelier-saved") || "[]"),
  articles: [{ id: "note", title: "リンの東京ノート", tokens: true }],
  goal: JSON.parse(sessionStorage.getItem("atelier-goal") || "null"),
  query: "",
  reviewIndex: 0,
  exam: null,
  touched: false,
  lockReading: "",
}

let timer = 0
const view = document.querySelector("#view")

function persist() {
  sessionStorage.setItem("atelier-name", state.name)
  sessionStorage.setItem("atelier-saved", JSON.stringify(state.saved))
  sessionStorage.setItem("atelier-goal", JSON.stringify(state.goal))
  localStorage.setItem("atelier-theme", state.theme)
  localStorage.setItem("atelier-paper", state.paper)
}

function applySurface() {
  const night = state.paper === "yukiyo" || state.theme === "night"
  document.body.dataset.paper = state.paper
  document.body.dataset.theme = night ? "night" : "day"
  document.body.dataset.furi = state.furi
  document.querySelectorAll(".papers button").forEach((button) => {
    button.setAttribute("aria-checked", button.dataset.paper === state.paper ? "true" : "false")
  })
  const nightButton = document.querySelector("#night")
  nightButton.textContent = night ? "昼" : "夜"
  nightButton.setAttribute("aria-pressed", night ? "true" : "false")
  const who = document.querySelector("#who")
  who.textContent = state.name || "落名"
  const count = document.querySelector("#count")
  if (state.goal) {
    const days = Math.ceil((new Date(state.goal.date) - new Date()) / 86400000)
    count.hidden = false
    count.textContent = days >= 0 ? `距${state.goal.title} ${days} 天` : state.goal.title
  } else {
    count.hidden = true
  }
}

function route() {
  const [name, arg] = location.hash.replace(/^#\/?/, "").split("/")
  if (!VIEWS[name]) return { name: "cover", arg: "" }
  return { name, arg: arg || "" }
}

function render() {
  clearInterval(timer)
  const { name, arg } = route()
  document.title = `${CRUMB[name] || "言葉"} · 言葉`
  document.querySelector("#crumb").textContent = CRUMB[name] || ""
  document.querySelectorAll(".spine a").forEach((link) => {
    const on = link.dataset.view === name || (name === "reader" && link.dataset.view === "shelf") || (name === "review" && link.dataset.view === "cards")
    link.setAttribute("aria-current", on ? "page" : "false")
  })
  view.innerHTML = VIEWS[name](state, arg)
  view.classList.remove("rise")
  void view.offsetWidth
  view.classList.add("rise")
  applySurface()
  window.scrollTo(0, 0)
  bind(name)
}

function bind(name) {
  if (name === "cover") startStory()
  if (name === "desk") {
    const today = document.querySelector("#today")
    if (today) {
      today.textContent = new Intl.DateTimeFormat("zh-CN", {
        month: "long",
        day: "numeric",
        weekday: "long",
        timeZone: "Asia/Shanghai",
      }).format(new Date())
    }
  }
  if (name === "review") document.querySelector("#reading-input")?.focus()
  if (name === "dict" && !location.hash.includes("/dict/")) document.querySelector("#q")?.focus()
}

function startStory() {
  const tokens = [...document.querySelectorAll(".spread .tok")]
  if (!tokens.length) return
  let index = 0
  const show = (token) => {
    tokens.forEach((item) => item.classList.remove("is-on"))
    token.classList.add("is-on")
    fillNote(token)
  }
  show(tokens[0])
  timer = setInterval(() => {
    if (state.touched) return
    index = (index + 1) % tokens.length
    show(tokens[index])
  }, 2000)
}

function fillNote(token) {
  const reading = document.querySelector("#note-reading")
  const mean = document.querySelector("#note-mean")
  const save = document.querySelector("#note-save")
  if (!reading || !token) return
  reading.textContent = token.dataset.r || token.dataset.w
  mean.textContent = token.dataset.g || ""
  save.hidden = false
  save.dataset.saveWord = token.dataset.w
  save.dataset.r = token.dataset.r
  save.dataset.g = token.dataset.g
  save.textContent = state.saved.some((card) => card.w === token.dataset.w) ? "已收下" : "收入卡片"
}

function saveWord(w, r, g) {
  if (!w || state.saved.some((card) => card.w === w)) return
  state.saved.push({ w, r: r || w, g: g || "" })
  persist()
}

function speak(text) {
  if (!text || !window.speechSynthesis) return
  const utter = new SpeechSynthesisUtterance(text)
  utter.lang = "ja-JP"
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(utter)
}

function panelHtml(kind, text) {
  const safe = esc(text)
  if (kind === "translate") {
    return `<h3>译</h3><p>${safe}</p><p class="fine">演示。正式应用里这一句会交给模型，并带上前后文。</p>`
  }
  if (kind === "ask") {
    return `<h3>问</h3><p>就这句：「${safe}」</p><form class="ask" id="ask-form"><input name="q" placeholder="想问什么" aria-label="提问"><button type="submit">送出</button></form><p class="fine" id="ask-answer"></p>`
  }
  return `<h3>拆开</h3><p class="jp" lang="ja">${safe}</p><p>面包不见了。猫也不在。</p><p>ありません：ある 的敬体否定。</p><div class="row"><button type="button" class="quiet" data-save-word="パン" data-r="パン" data-g="面包">把「パン」收成卡片</button></div><p class="fine">演示，没有调用模型。</p>`
}

document.body.addEventListener("click", (event) => {
  const token = event.target.closest(".tok")
  if (token) {
    state.touched = true
    clearInterval(timer)
    document.querySelectorAll(".tok").forEach((item) => item.classList.remove("is-on"))
    token.classList.add("is-on")
    if (document.querySelector("#note")) fillNote(token)
    const panel = document.querySelector("#panel")
    if (panel) {
      panel.innerHTML = `<h3 class="jp" lang="ja">${esc(token.dataset.r || token.dataset.w)}</h3><p>${esc(token.dataset.g || "")}</p><div class="row"><button type="button" class="quiet" data-save-word="${esc(token.dataset.w)}" data-r="${esc(token.dataset.r)}" data-g="${esc(token.dataset.g)}">收入卡片</button><button type="button" class="quiet" data-speak="${esc(token.dataset.w)}">听</button></div>`
    }
    return
  }

  const save = event.target.closest("[data-save-word]")
  if (save) {
    saveWord(save.dataset.saveWord || save.dataset.w, save.dataset.r, save.dataset.g)
    save.textContent = "已收下"
    return
  }

  const speakButton = event.target.closest("[data-speak]")
  if (speakButton) {
    speak(speakButton.dataset.speak)
    return
  }

  const paper = event.target.closest(".papers button[data-paper]")
  if (paper) {
    state.paper = paper.dataset.paper
    persist()
    applySurface()
    return
  }

  if (event.target.closest("#night")) {
    state.theme = document.body.dataset.theme === "night" && state.paper !== "yukiyo" ? "day" : "night"
    if (state.paper === "yukiyo" && state.theme === "day") state.paper = "washi"
    persist()
    applySurface()
    return
  }

  const furi = event.target.closest(".furi-switch button[data-furi]")
  if (furi) {
    state.furi = furi.dataset.furi
    applySurface()
    document.querySelectorAll(".furi-switch button[data-furi]").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.furi === state.furi ? "true" : "false")
    })
    return
  }

  if (event.target.closest("#toggle-zh")) {
    const zh = document.querySelector("#zh")
    zh.hidden = !zh.hidden
    event.target.textContent = zh.hidden ? "看中文" : "只看日语"
    return
  }

  if (event.target.closest("#open-compose")) {
    document.querySelector("#article-form").hidden = false
    document.querySelector("#article-form input")?.focus()
    return
  }

  const choice = event.target.closest("[data-choice]")
  if (choice) {
    const index = Number(choice.dataset.choice)
    state.exam = state.exam === index ? null : index
    render()
  }
})

document.body.addEventListener("submit", (event) => {
  const form = event.target
  if (form.id === "enter-form") {
    event.preventDefault()
    const data = new FormData(form)
    const name = String(data.get("name") || "").trim()
    const password = String(data.get("password") || "")
    const error = form.querySelector("#enter-error")
    if (!name || password.length < 8) {
      error.textContent = "名字要写，密码至少 8 位。"
      return
    }
    state.name = name
    persist()
    location.hash = "#/desk"
    return
  }
  if (form.id === "article-form") {
    event.preventDefault()
    const data = new FormData(form)
    const title = String(data.get("title") || "").trim()
    const body = String(data.get("body") || "").trim()
    if (!title || !body) return
    const id = `mine-${Date.now()}`
    state.articles.push({ id, title, body, mine: true })
    location.hash = `#/reader/${id}`
    return
  }
  if (form.id === "goal-form") {
    event.preventDefault()
    const data = new FormData(form)
    const title = String(data.get("title") || "").trim()
    const date = String(data.get("date") || "")
    const error = form.querySelector("#goal-error")
    if (!title || !date) return
    if (date < new Date().toISOString().slice(0, 10)) {
      error.textContent = "这个日子已经过去了。"
      return
    }
    state.goal = { title, date }
    persist()
    render()
    return
  }
  if (form.id === "dict-form") event.preventDefault()
  if (form.id === "ask-form") {
    event.preventDefault()
    const q = new FormData(form).get("q")
    const slot = document.querySelector("#ask-answer")
    slot.textContent = q
      ? `正式应用里会连着上下文回答「${q}」。这一页不调用模型。`
      : "先写下想问的。"
  }
})

document.body.addEventListener("input", (event) => {
  const input = event.target
  if (input.id === "q") {
    state.query = input.value
    const hits = document.querySelector("#hits")
    if (hits) hits.innerHTML = hitList(searchWords(input.value))
    return
  }
  if (input.id === "reading-input" || input.id === "cover-type") {
    const next = toKana(input.value)
    if (next !== input.value) {
      input.value = next
      input.setSelectionRange(next.length, next.length)
    }
    grade(input)
  }
})

document.body.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.target.id !== "reading-input") return
  event.preventDefault()
  const input = event.target
  const card = state.saved[state.reviewIndex % state.saved.length]
  const status = document.querySelector("#review-status")
  if (!card) return
  if (sameKana(input.value, card.r)) {
    status.textContent = `${card.g || "记住了"} · 下一张`
    state.reviewIndex += 1
    state.lockReading = ""
    input.value = ""
    render()
    return
  }
  state.lockReading = card.r
  status.textContent = `先照着打对：${card.r}`
  input.classList.add("is-bad")
})

function grade(input) {
  const reading = input.id === "cover-type" ? "ねこ" : state.lockReading || state.saved[state.reviewIndex % state.saved.length]?.r
  if (!reading) return
  const ok = sameKana(input.value, reading)
  input.classList.toggle("is-ok", ok)
  input.classList.toggle("is-bad", !ok && state.lockReading && input.value.length > 0)
  const slot = document.querySelector(input.id === "cover-type" ? "#cover-ok" : "#review-status")
  if (!slot) return
  if (ok && input.id === "cover-type") slot.textContent = "名词 · 记住了"
  if (ok && input.id === "reading-input" && !state.lockReading) slot.textContent = "回车，下一张"
}

document.addEventListener("selectionchange", () => {
  const bar = document.querySelector("#selbar")
  const selection = document.getSelection()
  const reader = document.querySelector(".reader")
  if (!bar || !selection || selection.isCollapsed || !reader || !selection.anchorNode || !reader.contains(selection.anchorNode)) {
    if (bar) bar.hidden = true
    return
  }
  const text = selection.toString().trim()
  if (!text) {
    bar.hidden = true
    return
  }
  const rect = selection.getRangeAt(0).getBoundingClientRect()
  bar.hidden = false
  bar.dataset.text = text
  bar.style.left = `${Math.max(12, rect.left)}px`
  bar.style.top = `${rect.bottom + 8}px`
})

document.querySelector("#selbar").addEventListener("mousedown", (event) => event.preventDefault())
document.querySelector("#selbar").addEventListener("click", (event) => {
  const button = event.target.closest("button")
  if (!button) return
  const text = document.querySelector("#selbar").dataset.text || ""
  const panel = document.querySelector("#panel")
  if (!panel) return
  panel.innerHTML = panelHtml(button.dataset.act, text)
  document.querySelector("#selbar").hidden = true
})

function mountSpine() {
  const nav = document.querySelector("#nav")
  nav.innerHTML = NAV.map(([viewName, kanji, label]) =>
    `<a href="#/${viewName}" data-view="${viewName}" title="${esc(label)}" aria-label="${esc(label)}">${kanji}</a>`,
  ).join("")
}

mountSpine()
window.addEventListener("hashchange", render)
if (!location.hash) location.hash = "#/cover"
else render()
applySurface()

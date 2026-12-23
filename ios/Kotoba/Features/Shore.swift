import SwiftUI

enum Moon {
  static func dates(_ start: Date, _ end: Date) -> [Date] {
    let month = 29.530588861
    let epoch = 2451550.09766 - 2440587.5
    var k = floor((start.timeIntervalSince1970 / 86400 - epoch) / month) - 0.5
    func sine(_ x: Double) -> Double { sin(x * .pi / 180) }
    var dates = [Date]()
    for _ in 0..<18 {
      let t = k / 1236.85
      let e = 1 - 0.002516 * t - 0.0000074 * t * t
      let m = 2.5534 + 29.1053567 * k - 0.0000014 * t * t
      let p = 201.5643 + 385.81693528 * k + 0.0107582 * t * t
      let f = 160.7108 + 390.67050284 * k - 0.0016118 * t * t
      var d = epoch + month * k + 0.00015437 * t * t
      d +=
        -0.40614 * sine(p) + 0.17302 * e * sine(m) + 0.01614 * sine(2 * p) + 0.01043 * sine(2 * f)
      d += 0.00734 * e * sine(p - m) - 0.00515 * e * sine(p + m) + 0.00209 * e * e * sine(2 * m)
      d += -0.00111 * sine(p - 2 * f) - 0.00057 * sine(p + 2 * f) + 0.00056 * e * sine(2 * p + m)
      let moon = Date(timeIntervalSince1970: d * 86400)
      if moon > end { break }
      if moon >= start { dates.append(moon) }
      k += 1
    }
    return dates
  }
}
struct Shore: View {
  @Environment(AppState.self) var state
  @State var activity = [DailyActivity]()
  @State var focus = ""
  @State var editing = false
  @State var clear = false
  @State var message = ""
  @State var title = ""
  @State var date = Date()
  @State var saving = false
  func edit() {
    title = state.goal?.title ?? ""
    date = max(.now, state.goal.map { Day.date($0.targetDate) } ?? .now)
    editing = true
  }
  func save(_ remove: Bool) {
    saving = true
    Task {
      defer { saving = false }
      do {
        if remove {
          try await api.send("goal", "DELETE")
          state.goal = nil
        } else {
          state.goal = try await api.get(
            "goal", "PUT", ["title": title.trim, "targetDate": Day.string(date)])
        }
        editing = false
        focus = ""
      } catch {
        editing = false
        message = error.localizedDescription
      }
    }
  }
  var body: some View {
    ScrollView {
      VStack(spacing: 25) {
        if let goal = state.goal {
          Text("距").tracking(6)
          Text(goal.title).font(.mincho(26))
          Text(goal.days >= 0 ? goal.countdown : "已过去 \(-goal.days) 天").font(.mincho(42))
            .foregroundStyle(Color.ai)
          Text(Day.date(goal.targetDate).formatted(.dateTime.year().month().day().weekday())).font(
            .subheadline)
          timeline(goal)
          if goal.days < 0 {
            Text("这一程走完了。立下一个彼岸吧。")
            Button("立新目标") { edit() }
          }
          Button("清除目标", role: .destructive) { clear = true }.font(.footnote)
        } else {
          Fox()
          Button("立一个彼岸。") { edit() }.buttonStyle(.glass)
        }
      }.frame(maxWidth: .infinity).padding(24).padding(.top, 34)
    }.navigationTitle("彼岸").toolbar { Button("修改") { edit() } }.paper()
      .alert("确认清除目标？", isPresented: $clear) {
        Button("清除", role: .destructive) { save(true) }
        Button("取消", role: .cancel) {}
      }
      .sheet(isPresented: $editing) {
        NavigationStack {
          Form {
            TextField("目标", text: $title)
            DatePicker("日期", selection: $date, in: Date()..., displayedComponents: .date)
            Button("启程") { save(false) }.disabled(saving || title.trim.isEmpty)
          }.paper().navigationTitle("立一个彼岸。").toolbar { Button("取消") { editing = false } }
        }.presentationDetents([.medium, .large])
      }
      .message($message)
  }
  func timeline(_ g: Goal) -> some View {
    let start = g.startedAt.instant ?? Date()
    let end = Day.date(g.targetDate)
    return VStack(spacing: 18) {
      River(start: start, end: end).padding(.horizontal, -24)
      Footprints(start: start, end: end, activity: activity)
    }.task(id: g) {
      do {
        activity = try await api.get(
          "activity?from=" + Day.string(start) + "&to=" + Day.string(min(.now, end)) + "&" + zone)
      } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
  }
}

/// The way across: a river from 此岸 to 彼岸 with a small boat where today is. Opening the page,
/// the boat sets out from the near shore and sails to today. Full moons hang over the water, the
/// solar terms are marked along it.
struct River: View {
  let start, end: Date
  @State private var opened = Date()
  @Environment(\.accessibilityReduceMotion) var still
  var span: Int { max(1, Day.between(start, end)) }
  func at(_ date: Date) -> Double { min(1, max(0, Double(Day.between(start, date)) / Double(span))) }
  var marks: [(name: String, x: Double)] {
    let least = span <= 152 ? 0 : span <= 456 ? 1 : span <= 913 ? 2 : 3
    return Koyomi.terms(start, end).filter { $0.rank >= least }.map { ($0.name, at($0.date)) }
      .filter { $0.1 > 0.05 && $0.1 < 0.95 }
  }
  var body: some View {
    let today = at(.now)
    let moons = span <= 400 ? Moon.dates(start, end).map(at) : []
    let terms = marks
    VStack(spacing: 2) {
      TimelineView(.animation(minimumInterval: 1 / 30, paused: still)) { time in
        Canvas { context, size in
          let t = still ? 0 : time.date.timeIntervalSince(opened)
          // Set out after a breath, slow down on arriving.
          let sail = still ? 1 : 1 - pow(1 - min(1, max(0, (t - 0.35) / 3.2)), 3)
          RiverBrush(c: context, size: size, t: t).draw(
            boat: today * sail, moons: moons, terms: terms, arrived: today >= 1 && sail > 0.98)
        }
      }.frame(height: 176)
      HStack {
        shore("此岸", start)
        Spacer()
        shore("彼岸", end)
      }.padding(.horizontal, 24)
    }.onAppear { opened = .now }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("从此岸到彼岸，走了百分之 \(Int(today * 100))")
  }
  func shore(_ name: String, _ date: Date) -> some View {
    VStack(spacing: 2) {
      Text(name).font(.mincho(15)).tracking(2)
      Text(date.formatted(.dateTime.month(.defaultDigits).day())).font(.caption2)
        .foregroundStyle(Color.muted)
    }
  }
}
private struct RiverBrush {
  var c: GraphicsContext
  let size: CGSize
  let t: Double
  let margin = 46.0
  func x(_ v: Double) -> Double { margin + v * (size.width - margin * 2) }
  func middle(_ x: Double) -> Double { 104 + 9 * sin(x / size.width * 5.6 + 0.5) }
  func bank(_ x: Double, _ side: Double) -> Double {
    let swell = side < 0 ? sin(x * 0.045 + t * 1.1) : sin(x * 0.037 - t * 0.9 + 2)
    return middle(x) + side * (15 + 3 * sin(x / size.width * 7)) + 1.7 * swell
  }
  func water(to right: Double) -> Path {
    var path = Path()
    path.move(to: CGPoint(x: 0, y: bank(0, -1)))
    for x in stride(from: 0.0, through: right, by: 5) { path.addLine(to: CGPoint(x: x, y: bank(x, -1))) }
    for x in stride(from: right, through: 0, by: -5) { path.addLine(to: CGPoint(x: x, y: bank(x, 1))) }
    path.closeSubpath()
    return path
  }
  func draw(boat: Double, moons: [Double], terms: [(name: String, x: Double)], arrived: Bool) {
    let bx = x(boat)
    c.fill(water(to: size.width), with: .color(Color.ai.opacity(0.14)))
    c.fill(water(to: bx), with: .color(Color.ai.opacity(0.2)))
    // The current.
    for i in 0..<5 {
      let k = Double(i)
      var flow = Path()
      for x in stride(from: 0.0, through: size.width, by: 6) {
        let point = CGPoint(x: x, y: middle(x) - 9 + k * 5 + 1.2 * sin(x * 0.05 + t * 1.3 + k * 2))
        x == 0 ? flow.move(to: point) : flow.addLine(to: point)
      }
      c.stroke(
        flow, with: .color(Color.ai.opacity(0.34)),
        style: StrokeStyle(
          lineWidth: 0.9, lineCap: .round, dash: [12 + k * 5, 26 + k * 6], dashPhase: -t * (9 + k * 2.5) - k * 17))
    }
    for m in moons {
      let mx = x(m)
      let passed = m <= boat
      let y = middle(mx) - 52
      let disc = Path(ellipseIn: CGRect(x: mx - 5.5, y: y - 5.5, width: 11, height: 11))
      let gold = Color.pair(0xe3b64a, 0xf1dc9c)
      if passed {
        c.fill(
          Path(ellipseIn: CGRect(x: mx - 17, y: y - 17, width: 34, height: 34)),
          with: .radialGradient(
            Gradient(colors: [gold.opacity(0.45), gold.opacity(0)]), center: CGPoint(x: mx, y: y),
            startRadius: 2, endRadius: 17))
        c.fill(disc, with: .color(gold))
        for i in 0..<3 {
          let half = 5.5 - Double(i) * 1.3 + 1.4 * sin(t * 1.7 + Double(i) * 2 + mx)
          var glint = Path()
          glint.move(to: CGPoint(x: mx - half, y: middle(mx) - 7 + Double(i) * 5))
          glint.addLine(to: CGPoint(x: mx + half, y: middle(mx) - 7 + Double(i) * 5))
          c.stroke(glint, with: .color(gold.opacity(0.8)), lineWidth: 1.3)
        }
      } else {
        c.stroke(disc, with: .color(Color.muted.opacity(0.7)), lineWidth: 0.9)
      }
    }
    for term in terms {
      let tx = x(term.x)
      let y = bank(tx, 1) + 7
      var tick = Path()
      tick.move(to: CGPoint(x: tx, y: y))
      tick.addLine(to: CGPoint(x: tx, y: y + 6))
      c.stroke(tick, with: .color(Color.muted.opacity(0.7)), lineWidth: 0.8)
      c.draw(
        Text(term.name).font(.custom("HiraMinProN-W3", fixedSize: 10.5))
          .foregroundStyle(Color.muted.opacity(term.x <= boat ? 0.65 : 1)),
        at: CGPoint(x: tx, y: y + 15))
    }
    reeds()
    gate(lit: arrived)
    sail(bx, arrived)
  }
  func reeds() {
    for i in 0..<11 {
      let x = 5 + Double(i) * 3.1
      let tall = 20 + Double(i * 29 % 17)
      let lean = 5 + 2.4 * sin(t * 1.1 + Double(i) * 0.7)
      let foot = bank(x, -1) + 3
      var blade = Path()
      blade.move(to: CGPoint(x: x, y: foot))
      blade.addQuadCurve(
        to: CGPoint(x: x + lean, y: foot - tall), control: CGPoint(x: x, y: foot - tall * 0.6))
      c.stroke(
        blade, with: .color(Color.ink.opacity(0.35 + Double(i % 3) * 0.12)),
        style: StrokeStyle(lineWidth: 1.1, lineCap: .round))
    }
  }
  /// A small torii on the far shore; its lantern is lit once the boat has arrived.
  func gate(lit: Bool) {
    let x = size.width - 22
    let foot = bank(x, -1) + 1
    var hill = Path()
    hill.move(to: CGPoint(x: size.width - 58, y: foot + 5))
    hill.addQuadCurve(
      to: CGPoint(x: size.width + 14, y: foot - 7), control: CGPoint(x: size.width - 30, y: foot - 9))
    hill.addLine(to: CGPoint(x: size.width + 14, y: foot + 6))
    hill.closeSubpath()
    c.fill(hill, with: .color(Color.ink.opacity(0.28)))
    if lit {
      let glow = Color.pair(0xf0b352, 0xf4cf86)
      c.fill(
        Path(ellipseIn: CGRect(x: x - 30, y: foot - 48, width: 60, height: 60)),
        with: .radialGradient(
          Gradient(colors: [glow.opacity(0.5 + 0.08 * sin(t * 2)), glow.opacity(0)]),
          center: CGPoint(x: x, y: foot - 18), startRadius: 1, endRadius: 30))
    }
    var torii = Path()
    for dx in [-8.0, 8.0] {
      torii.move(to: CGPoint(x: x + dx * 1.1, y: foot - 4))
      torii.addLine(to: CGPoint(x: x + dx * 0.92, y: foot - 28))
    }
    torii.move(to: CGPoint(x: x - 11, y: foot - 22))
    torii.addLine(to: CGPoint(x: x + 11, y: foot - 22))
    c.stroke(torii, with: .color(Color.shu), style: StrokeStyle(lineWidth: 2, lineCap: .round))
    var lintel = Path()
    lintel.move(to: CGPoint(x: x - 14.5, y: foot - 30))
    lintel.addQuadCurve(
      to: CGPoint(x: x + 14.5, y: foot - 30), control: CGPoint(x: x, y: foot - 27))
    c.stroke(lintel, with: .color(Color.shu), style: StrokeStyle(lineWidth: 3, lineCap: .round))
  }
  func sail(_ bx: Double, _ arrived: Bool) {
    let y = middle(bx) - 5 + 1.6 * sin(t * 1.5)
    for i in 0..<3 where !arrived {
      let k = Double(i)
      var wake = Path()
      wake.move(to: CGPoint(x: bx - 23 - k * 9, y: y + 4 + k * 1.6))
      wake.addLine(to: CGPoint(x: bx - 31 - k * 12, y: y + 4 + k * 1.9))
      c.stroke(wake, with: .color(Color.kami.opacity(0.85 - k * 0.22)), style: StrokeStyle(lineWidth: 1.4, lineCap: .round))
    }
    var boat = c
    boat.translateBy(x: bx, y: y)
    let slope = (middle(bx + 6) - middle(bx - 6)) / 12
    boat.rotate(by: .radians(atan(slope) * 0.7 + 0.035 * sin(t * 1.1)))
    let ink = Color.ink
    var hull = Path()
    hull.move(to: CGPoint(x: -22, y: -1))
    hull.addQuadCurve(to: CGPoint(x: 23, y: -3), control: CGPoint(x: 0, y: 14))
    hull.addQuadCurve(to: CGPoint(x: -22, y: -1), control: CGPoint(x: 0, y: 3.5))
    boat.fill(hull, with: .color(ink))
    // The traveller, with a broad straw hat.
    var robe = Path()
    robe.move(to: CGPoint(x: -9, y: 2))
    robe.addQuadCurve(to: CGPoint(x: -4, y: -9), control: CGPoint(x: -8.5, y: -6))
    robe.addQuadCurve(to: CGPoint(x: 2, y: 2), control: CGPoint(x: 1, y: -6))
    robe.closeSubpath()
    boat.fill(robe, with: .color(ink))
    var hat = Path()
    hat.move(to: CGPoint(x: -11.5, y: -9.5))
    hat.addLine(to: CGPoint(x: -4, y: -15.5))
    hat.addLine(to: CGPoint(x: 3.5, y: -9.5))
    hat.closeSubpath()
    boat.fill(hat, with: .color(ink))
    // A lantern at the bow.
    var pole = Path()
    pole.move(to: CGPoint(x: 13, y: 1))
    pole.addQuadCurve(to: CGPoint(x: 19, y: -15), control: CGPoint(x: 13, y: -12))
    boat.stroke(pole, with: .color(ink), lineWidth: 1.1)
    let light = Color.pair(0xd9623f, 0xf0a060)
    boat.fill(
      Path(ellipseIn: CGRect(x: 6, y: -23, width: 26, height: 26)),
      with: .radialGradient(
        Gradient(colors: [light.opacity(0.42 + 0.08 * sin(t * 2.6)), light.opacity(0)]),
        center: CGPoint(x: 19, y: -10), startRadius: 1, endRadius: 13))
    boat.fill(Path(ellipseIn: CGRect(x: 16, y: -14.5, width: 6, height: 8)), with: .color(light))
    c.draw(
      Text(arrived ? "到岸" : "今日").font(.custom("HiraMinProN-W3", fixedSize: 11)).tracking(2)
        .foregroundStyle(Color.ai), at: CGPoint(x: min(bx, size.width - 62), y: y - 32))
  }
}

/// One drop of ink for each day: the more you did, the darker it is. Longer than half a year, one
/// drop is a week.
struct Footprints: View {
  let start, end: Date
  let activity: [DailyActivity]
  @State private var focus: Int?
  var span: Int { max(1, Day.between(start, end)) }
  var step: Int { span <= 182 ? 1 : 7 }
  var count: Int { step == 1 ? span + 1 : (span + 6) / 7 }
  func day(_ i: Int) -> Date { Calendar.current.date(byAdding: .day, value: i * step, to: start) ?? start }
  func score(_ a: DailyActivity) -> Int { a.reviews + a.articles * 5 }
  func words(_ a: [DailyActivity]) -> String {
    let reviews = a.reduce(0) { $0 + $1.reviews }
    let articles = a.reduce(0) { $0 + $1.articles }
    return [reviews > 0 ? "复习 \(reviews) 张" : nil, articles > 0 ? "读了 \(articles) 篇" : nil]
      .compactMap { $0 }.joined(separator: " · ")
  }
  var body: some View {
    let drops = Dictionary(grouping: activity) { max(0, Day.between(start, Day.date($0.date))) / step }
    let most = max(1, drops.values.map { $0.reduce(0) { $0 + score($1) } }.max() ?? 1)
    let now = Day.between(start, .now)
    // Days line up under their weekday, Monday first.
    let lead = step == 1 ? (Calendar.current.component(.weekday, from: start) + 5) % 7 : 0
    VStack(spacing: 16) {
      Heading("足迹", "墨越浓，那\(step == 1 ? "天" : "周")做得越多")
      LazyVGrid(
        columns: Array(repeating: GridItem(.flexible(), spacing: 0), count: step == 1 ? 7 : 10), spacing: 0
      ) {
        if step == 1 {
          ForEach(["一", "二", "三", "四", "五", "六", "日"], id: \.self) {
            Text($0).font(.caption2).foregroundStyle(Color.muted).padding(.bottom, 6)
          }
          ForEach(0..<lead, id: \.self) { Color.clear.frame(height: 36).id("lead\($0)") }
        }
        ForEach(0..<count, id: \.self) { i in
          let done = drops[i] ?? []
          Button {
            Haptic.select()
            focus = focus == i ? nil : i
          } label: {
            drop(
              Double(done.reduce(0) { $0 + score($1) }) / Double(most), past: i * step <= now,
              today: now >= 0 && now / step == i, last: i == count - 1, picked: focus == i)
          }.buttonStyle(.press).accessibilityLabel(label(i, done, now))
        }
      }
      Text(focus.map { label($0, drops[$0] ?? [], now) } ?? summary(now)).font(.footnote)
        .multilineTextAlignment(.center).lineSpacing(4)
        .foregroundStyle(focus == nil ? Color.muted : Color.ink).contentTransition(.opacity)
        .animation(.smooth(duration: 0.2), value: focus)
    }
  }
  func drop(_ v: Double, past: Bool, today: Bool, last: Bool, picked: Bool) -> some View {
    ZStack {
      if v > 0 {
        let size = 13 + 9 * v
        Circle().fill(Color.ink.opacity(0.28 + 0.62 * v)).frame(width: size, height: size)
          .blur(radius: 0.5)
      } else if past {
        Circle().fill(Color.ink.opacity(0.13)).frame(width: 7, height: 7)
      } else {
        Circle().stroke(Color.ink.opacity(0.28), lineWidth: 0.8).frame(width: 9, height: 9)
      }
      if last { Circle().stroke(Color.shu, lineWidth: 1.4).frame(width: 27, height: 27) }
      if today { Circle().stroke(Color.ai, lineWidth: 1.2).frame(width: 27, height: 27) }
      if picked { Circle().stroke(Color.ink.opacity(0.4), lineWidth: 0.8).frame(width: 32, height: 32) }
    }.frame(maxWidth: .infinity).frame(height: 36).contentShape(Rectangle())
  }
  func label(_ i: Int, _ done: [DailyActivity], _ now: Int) -> String {
    let date = day(i).formatted(.dateTime.month().day().locale(Locale(identifier: "zh-Hans")))
    let name = step == 1 ? date : "第 \(i + 1) 周（\(date)起）"
    if i * step > now { return name + " · 还有 \(i * step - now) 天" }
    let what = words(done)
    return name + " · " + (what.isEmpty ? "空着" : what)
  }
  func summary(_ now: Int) -> String {
    let way = now >= span ? "共 \(span) 天，全部走完" : "共 \(span) 天，走了 \(max(0, now)) 天，还剩 \(span - max(0, now)) 天"
    let all = words(activity)
    return all.isEmpty ? way : way + "\n至今" + all
  }
}

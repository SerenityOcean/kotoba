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
    let span = max(1, Day.between(start, end))
    let weeks = max(1, (span + 6) / 7, (g.days + 6) / 7)
    let grouped = Dictionary(grouping: activity) {
      weeks - 1 - max(0, Day.between(Day.date($0.date), end) - 1) / 7
    }
    return VStack(spacing: 18) {
      HStack {
        Text("此岸")
        GeometryReader { geo in
          ZStack(alignment: .leading) {
            Rectangle().fill(Color.rule).frame(height: 2)
            if span <= 400 {
              ForEach(Moon.dates(start, end), id: \.self) { moon in
                Circle().fill(.yellow.opacity(0.65)).frame(width: 9).offset(
                  x: (geo.size.width - 12) * CGFloat(Day.between(start, moon)) / CGFloat(span))
              }
            }
            Circle().fill(Color.shu).frame(width: 12).offset(
              x: (geo.size.width - 12) * CGFloat(min(span, max(0, span - g.days))) / CGFloat(span))
          }.frame(height: 20)
        }.frame(height: 20)
        Text("彼岸")
      }.font(.caption)
      Heading("这一程", "一格一周")
      LazyVGrid(columns: [GridItem(.adaptive(minimum: 29))], spacing: 7) {
        ForEach(0..<weeks, id: \.self) { i in
          let tally = grouped[i] ?? []
          let reviews = tally.reduce(0) { $0 + $1.reviews }
          let articles = tally.reduce(0) { $0 + $1.articles }
          Button {
            focus = "第 \(i+1) 周 · 复习 \(reviews) 张，读了 \(articles) 篇"
          } label: {
            RoundedRectangle(cornerRadius: 5).fill(
              Color.ink.opacity(min(0.9, 0.07 + Double(reviews + articles * 5) / 80))
            ).frame(height: 29).overlay {
              if i == weeks - (g.days + 6) / 7 && g.days >= 0 {
                Circle().fill(Color.shu).frame(width: 7)
              }
            }
          }.accessibilityLabel("第 \(i+1) 周")
        }
      }
      Text(focus.isEmpty ? "共 \(weeks) 周，点一格看这一周" : focus).font(.footnote)
    }.task(id: g) {
      do {
        activity = try await api.get(
          "activity?from=" + Day.string(start) + "&to=" + Day.string(min(.now, end)) + "&" + zone)
      } catch { if !Task.isCancelled { message = error.localizedDescription } }
    }
  }
}

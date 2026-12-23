import AVFoundation
import MediaPlayer
import SwiftUI

// Serialize potentially blocking AVAudioSession work off the UI thread on iOS 26 and 27.
private actor AudioRoute {
  static let shared = AudioRoute()
  private var owner: UUID?
  func activate(_ id: UUID, recording: Bool) throws {
    try Task.checkCancellation()
    let session = AVAudioSession.sharedInstance()
    if recording {
      try session.setCategory(.playAndRecord, options: .defaultToSpeaker)
    } else {
      try session.setCategory(.playback, mode: .spokenAudio)
    }
    try session.setActive(true)
    owner = id
  }
  func close(_ id: UUID) {
    guard owner == id else { return }
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    owner = nil
  }
}
@MainActor @Observable final class ListeningSession {
  private let routeID = UUID()
  let piece: ListenPiece
  let synth = AVSpeechSynthesizer()
  var player: AVPlayer?
  var recorder: AVAudioRecorder?
  var mine: AVAudioPlayer?
  var index = 0
  var speed = 1
  var playing = false
  var recording = false
  var clip: URL?
  var mode = 0
  var missed = Set<Int>()
  var errorText = ""
  var run: Task<Void, Never>?
  var completion: () -> Void = {}
  init(_ p: ListenPiece) { piece = p }
  func stop() {
    run?.cancel()
    run = nil
    player?.pause()
    player = nil
    synth.stopSpeaking(at: .immediate)
    mine?.stop()
    playing = false
    if recording {
      recorder?.stop()
      recording = false
    }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
  }
  func close() {
    stop()
    if let clip { try? FileManager.default.removeItem(at: clip) }
    clip = nil
    Task { [routeID] in await AudioRoute.shared.close(routeID) }
  }
  func record() {
    if recording {
      recorder?.stop()
      recording = false
      return
    }
    stop()
    run = Task {
      guard await AVAudioApplication.requestRecordPermission() else {
        errorText = "请在系统设置中允许麦克风权限"
        return
      }
      guard !Task.isCancelled else { return }
      do {
        try await AudioRoute.shared.activate(routeID, recording: true)
        guard !Task.isCancelled else { return }
        let url =
          clip
          ?? FileManager.default.temporaryDirectory.appendingPathComponent(
            UUID().uuidString + ".m4a")
        recorder = try AVAudioRecorder(
          url: url,
          settings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1,
          ])
        guard recorder?.record() == true else { throw Problem("录音失败") }
        recording = true
        clip = url
      } catch { if !Task.isCancelled { errorText = error.localizedDescription } }
    }
  }
  func listenBack() {
    guard let clip else { return }
    stop()
    do {
      mine = try AVAudioPlayer(contentsOf: clip)
      mine?.play()
    } catch { errorText = error.localizedDescription }
  }
  func play(_ at: Int, once: Bool = false) {
    stop()
    guard piece.lines.indices.contains(at) else { return }
    index = at
    playing = true
    run = Task {
      do {
        try await AudioRoute.shared.activate(routeID, recording: false)
        while !Task.isCancelled {
          let line = piece.lines[index]
          MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: piece.title.plain,
            MPMediaItemPropertyArtist: "可特巴　\(index+1) / \(piece.lines.count)",
            MPNowPlayingInfoPropertyPlaybackRate: 1.0,
          ]
          let recorded = try await audio(line)
          try Task.checkCancellation()
          if !recorded {
            guard let voice = Voice.shared.japanese else { throw Problem("设备上没有可用的日语声音") }
            let u = AVSpeechUtterance(string: line.text.plain)
            u.voice = voice
            u.pitchMultiplier = Float(piece.speakers[line.who].pitch)
            u.rate = [0.35, 0.44, 0.51][speed]
            synth.speak(u)
            try await Task.sleep(for: .milliseconds(200))
            while synth.isSpeaking { try await Task.sleep(for: .milliseconds(80)) }
          }
          try Task.checkCancellation()
          if !once && index == piece.lines.count - 1 { completion() }
          if once || mode == 2 || index == piece.lines.count - 1 { break }
          index += 1
        }
      } catch {
        if Task.isCancelled { return }
        errorText = error.localizedDescription
      }
      if !Task.isCancelled {
        playing = false
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      }
    }
  }
  func audio(_ line: Line) async throws -> Bool {
    guard let path = line.audio else { return false }
    let item = AVPlayerItem(url: line.clip ?? api.base.appending(path: "audio/" + path))
    item.audioTimePitchAlgorithm = .timeDomain
    let p = AVPlayer(playerItem: item)
    player = p
    p.playImmediately(atRate: [0.8, 1, 1.15][speed])
    var waiting = 0
    while item.status != .failed {
      try await Task.sleep(for: .milliseconds(120))
      if item.duration.seconds.isFinite
        && item.currentTime().seconds >= item.duration.seconds - 0.04
      {
        return true
      }
      waiting = p.timeControlStatus == .playing ? 0 : waiting + 1
      if waiting > 60 { break }
    }
    p.pause()
    return false
  }
}
struct Listening: View {
  @Environment(AppState.self) var state
  @State var session: ListeningSession
  @State var highlight: Selection?
  @State var chinese = false
  init(piece: ListenPiece) { _session = State(initialValue: ListeningSession(piece)) }
  var piece: ListenPiece { session.piece }
  var body: some View {
    @Bindable var s = session
    VStack(spacing: 12) {
      VStack(spacing: 0) {
        Tabs(items: ["① 盲听", "② 看字", "③ 跟读"], selection: $s.mode, size: 16)
        Hairline()
      }
      HStack(spacing: 8) {
        Text("语速").font(.caption).foregroundStyle(Color.muted)
        ForEach(0..<3, id: \.self) { i in
          Button(["慢", "中", "快"][i]) { s.speed = i }.buttonStyle(.plain)
            .chip(s.speed == i)
        }
        Spacer()
        if s.mode > 0 { Button(chinese ? "收起中文" : "显示中文") { chinese.toggle() } }
      }
      if s.mode == 2 {
        HStack {
          Button(s.recording ? "停止录音" : "录下我的") { s.record() }.foregroundStyle(Color.shu)
          if s.clip != nil && !s.recording {
            Button("听我的") { s.listenBack() }
            Button("听原声") { s.play(s.index, once: true) }
          }
          Button("下一句") { s.play(s.index + 1) }.disabled(s.index + 1 == piece.lines.count)
        }
      }
      ScrollViewReader { proxy in
        ScrollView {
          VStack(alignment: .leading, spacing: 14) {
            Text(piece.scene).font(.footnote)
            if let credit = piece.credit { Text(credit).font(.caption) }
            ForEach(piece.lines.indices, id: \.self) { i in
              let line = piece.lines[i]
              VStack(alignment: .leading, spacing: 6) {
                HStack {
                  Button("\(i+1)　" + piece.speakers[line.who].name) { s.play(i) }
                  Spacer()
                  Button(s.missed.contains(i) ? "✓ 没听出" : "没听出") {
                    if !s.missed.insert(i).inserted { s.missed.remove(i) }
                  }.foregroundStyle(s.missed.contains(i) ? Color.shu : Color.muted)
                }.font(.caption)
                if s.mode == 0 {
                  Text(line.text.plain).blur(radius: 7).accessibilityHidden(true).onTapGesture {
                    s.play(i)
                  }
                } else {
                  RubyText(text: line.text, onSelect: { highlight = $0 }).onTapGesture { s.play(i) }
                  if chinese { Text(line.zh).font(.footnote) }
                }
              }.padding(14).background(
                i == s.index ? Color.ai.opacity(0.12) : Color.kami, in: .rect(cornerRadius: 16)
              ).id(i)
            }
          }
        }.onChange(of: s.index) { _, i in proxy.scrollTo(i, anchor: .center) }
      }
      HStack {
        Button("上一句") { s.play(max(0, s.index - 1)) }
        Spacer()
        Button {
          if s.playing { s.stop() } else { s.play(s.index) }
        } label: {
          Image(systemName: s.playing ? "pause.fill" : "play.fill").font(.title).frame(
            width: 54, height: 54
          ).background(Color.ai, in: Circle()).foregroundStyle(Color.kami)
        }.accessibilityLabel(s.playing ? "暂停" : "播放")
        Spacer()
        Button("本句重放") { s.play(s.index, once: true) }
      }.padding(10).padding(.horizontal).glassEffect()
    }.padding().paper().navigationTitle(piece.title.plain).toolbar(.hidden, for: .tabBar).message(
      $s.errorText
    )
    .sheet(item: $highlight) { AnalysisSheet(item: $0) }
    .onAppear {
      let key = state.scope + piece.slug
      s.completion = { UserDefaults.standard.set(true, forKey: key) }
    }
    .onChange(of: s.mode) { s.stop() }.onChange(of: s.speed) { if s.playing { s.play(s.index) } }
    .onDisappear { s.close() }
  }
}

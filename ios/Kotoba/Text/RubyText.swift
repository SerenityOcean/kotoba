import CoreText
import SwiftUI

struct Selection: Identifiable {
  let id = UUID()
  let text, context, action: String
}
struct RubyText: UIViewRepresentable {
  let text: String
  var size: CGFloat = 18
  var storageKey: String = ""
  var examMarks: [HighlightRange]?
  var saveExam: (([HighlightRange]) -> Void)?
  var examText = false
  var onSelect: ((Selection) -> Void)?
  /// The word to mark, and what a tap found: a character (nil on blank paper) and its height on screen.
  var focus: NSRange?
  var onTouch: ((Int?, CGFloat) -> Void)?
  @AppStorage("ruby") var ruby = 0
  @Environment(\.dynamicTypeSize) var typeSize
  @Environment(\.colorScheme) var scheme
  func makeCoordinator() -> Coordinator { Coordinator(self) }
  func makeUIView(context: Context) -> UITextView {
    // Use the designated initializer so Swift also initializes the subclass.
    let storage = NSTextStorage()
    let manager = NSLayoutManager()
    let container = NSTextContainer(size: CGSize(width: 0, height: CGFloat.greatestFiniteMagnitude))
    container.widthTracksTextView = true
    storage.addLayoutManager(manager)
    manager.addTextContainer(container)
    let v = ReadingTextView(frame: .zero, textContainer: container)
    v.delegate = context.coordinator
    v.isEditable = false
    v.isScrollEnabled = false
    v.backgroundColor = .clear
    v.textContainer.lineFragmentPadding = 0
    v.textContainerInset = .zero
    v.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    if onTouch != nil {
      let tap = UITapGestureRecognizer(
        target: context.coordinator, action: #selector(Coordinator.touched))
      tap.delegate = context.coordinator
      v.addGestureRecognizer(tap)
    }
    return v
  }
  func updateUIView(_ view: UITextView, context: Context) {
    let c = context.coordinator
    let changed = examMarks != c.config.examMarks || (c.config.onSelect == nil) != (onSelect == nil)
    c.config = self
    let signature = "\(size):\(ruby):\(typeSize):\(scheme):\(storageKey)"
    if changed || signature != c.signature || c.source != text {
      c.signature = signature
      c.source = text
      view.isSelectable = onSelect != nil
      c.render(view)
    }
    (view as? ReadingTextView)?.focus = focus
  }
  func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextView, context: Context) -> CGSize? {
    guard let width = proposal.width, width > 0 else { return nil }
    return uiView.sizeThatFits(CGSize(width: width, height: CGFloat.greatestFiniteMagnitude))
  }
  @MainActor final class Coordinator: NSObject, UITextViewDelegate, UIGestureRecognizerDelegate {
    var config: RubyText
    var source = "", signature = ""
    var marks: [HighlightRange] = []
    /// Some text was selected when the finger came down: that tap only lets go of it.
    var selecting = false
    init(_ config: RubyText) { self.config = config }
    func gestureRecognizer(_ g: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
      selecting = (g.view as? UITextView)?.selectedRange.length ?? 0 > 0
      return true
    }
    func gestureRecognizer(
      _ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
    ) -> Bool { true }
    @objc func touched(_ tap: UITapGestureRecognizer) {
      guard !selecting, let view = tap.view as? ReadingTextView else { return }
      config.onTouch?(view.character(at: tap.location(in: view)), tap.location(in: nil).y)
    }
    func render(_ v: UITextView) {
      let raw = source as NSString
      let result = NSMutableAttributedString()
      var start = 0
      for m in (try? NSRegularExpression(pattern: String.rubyPattern))?.matches(
        in: source, range: NSRange(location: 0, length: raw.length)) ?? []
      {
        result.append(
          NSAttributedString(
            string: raw.substring(with: NSRange(location: start, length: m.range.location - start)))
        )
        let word = raw.substring(with: m.range(at: 1))
        let span = NSMutableAttributedString(string: word)
        if config.ruby == 0 || (config.ruby == 1 && !word.isEasy) {
          let note = CTRubyAnnotationCreateWithAttributes(
            .auto, .auto, .before, raw.substring(with: m.range(at: 2)) as CFString,
            [kCTRubyAnnotationSizeFactorAttributeName: 0.48] as CFDictionary)
          span.addAttribute(
            NSAttributedString.Key(kCTRubyAnnotationAttributeName as String), value: note,
            range: NSRange(location: 0, length: span.length))
        }
        result.append(span)
        start = NSMaxRange(m.range)
      }
      result.append(NSAttributedString(string: raw.substring(from: start)))
      if config.examText {
        let brackets = try! NSRegularExpression(pattern: "⟦([^⟧]*)⟧")
        for match in brackets.matches(
          in: result.string, range: NSRange(location: 0, length: result.length)
        ).reversed() {
          result.addAttribute(
            .underlineStyle, value: NSUnderlineStyle.single.rawValue, range: match.range(at: 1))
          result.deleteCharacters(in: NSRange(location: NSMaxRange(match.range) - 1, length: 1))
          result.deleteCharacters(in: NSRange(location: match.range.location, length: 1))
        }
      }
      let fs = UIFontMetrics.default.scaledValue(
        for: config.size, compatibleWith: v.traitCollection)
      let paragraph = NSMutableParagraphStyle()
      paragraph.minimumLineHeight = fs * 1.95
      paragraph.lineSpacing = fs * 0.12
      result.addAttributes(
        [
          .font: UIFont(name: "HiraMinProN-W3", size: fs) ?? UIFont.systemFont(ofSize: fs),
          .foregroundColor: UIColor(Color.ink), .paragraphStyle: paragraph,
        ], range: NSRange(location: 0, length: result.length))
      let offsets = config.examText ? ExamOffsets(result.string as NSString) : nil
      if let values = config.examMarks {
        marks = values
      } else if !config.storageKey.isEmpty,
        let data = UserDefaults.standard.data(forKey: config.storageKey)
      {
        marks = (try? JSONDecoder().decode([HighlightRange].self, from: data)) ?? []
      } else {
        marks = []
      }
      let palette = [UIColor.systemYellow, .systemGreen, .systemPink, .systemBlue]
      for mark in marks
      where mark.start >= 0 && mark.end <= result.length && mark.start < mark.end
        && (1...4).contains(mark.color)
      {
        let r = NSRange(location: mark.start, length: mark.end - mark.start)
        let plain = offsets?.plain ?? (result.string as NSString)
        if NSMaxRange(r) <= plain.length && plain.substring(with: r) == mark.text {
          result.addAttribute(
            .backgroundColor, value: palette[mark.color - 1].withAlphaComponent(0.28),
            range: offsets?.local(mark) ?? r)
        }
      }
      v.attributedText = result
      (v as? ReadingTextView)?.invalidateNotes()
    }
    func textView(
      _ v: UITextView, editMenuForTextIn range: NSRange, suggestedActions: [UIMenuElement]
    ) -> UIMenu? {
      let content = v.text as NSString
      guard range.length > 0, NSMaxRange(range) <= content.length else { return nil }
      let s = content.substring(with: range)
      let left = max(0, range.location - 180)
      let right = min(content.length, NSMaxRange(range) + 180)
      let around = content.substring(with: NSRange(location: left, length: right - left))
      var actions: [UIMenuElement] = ["拆解", "翻译", "提问"].map { name in
        UIAction(title: name) { _ in
          self.config.onSelect?(Selection(text: s, context: around, action: name))
        }
      }
      if Voice.shared.japanese != nil {
        actions.append(UIAction(title: "朗读") { _ in Voice.shared.speak(s) })
      }
      if !config.storageKey.isEmpty || config.saveExam != nil {
        let colors = ["擦", "黄", "绿", "粉", "蓝"].enumerated().map { i, title in
          UIAction(title: title) { _ in
            if let save = self.config.saveExam {
              let offsets = ExamOffsets(content)
              save(
                HighlightRange.painting(
                  self.marks, in: offsets.plain, range: offsets.web(range), color: i))
              return
            }
            self.marks = HighlightRange.painting(self.marks, in: content, range: range, color: i)
            UserDefaults.standard.set(
              try? JSONEncoder().encode(self.marks), forKey: self.config.storageKey)
            self.render(v)
          }
        }
        actions.append(UIMenu(title: "涂色", children: colors))
      }
      return UIMenu(children: actions + suggestedActions)
    }
  }
}

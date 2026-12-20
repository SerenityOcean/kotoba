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
  var onSelect: ((Selection) -> Void)?
  @AppStorage("ruby") var ruby = 0
  @Environment(\.dynamicTypeSize) var typeSize
  @Environment(\.colorScheme) var scheme
  func makeCoordinator() -> Coordinator { Coordinator(self) }
  func makeUIView(context: Context) -> UITextView {
    let v = ReadingTextView(usingTextLayoutManager: false)
    v.delegate = context.coordinator
    v.isEditable = false
    v.isScrollEnabled = false
    v.backgroundColor = .clear
    v.textContainer.lineFragmentPadding = 0
    v.textContainerInset = .zero
    v.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    return v
  }
  func updateUIView(_ view: UITextView, context: Context) {
    let c = context.coordinator
    c.config = self
    let signature = "\(size):\(ruby):\(typeSize):\(scheme):\(storageKey)"
    if signature != c.signature || c.source != text {
      c.signature = signature
      c.source = text
      view.isSelectable = onSelect != nil
      c.render(view)
    }
  }
  func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextView, context: Context) -> CGSize? {
    guard let width = proposal.width, width > 0 else { return nil }
    return uiView.sizeThatFits(CGSize(width: width, height: CGFloat.greatestFiniteMagnitude))
  }
  @MainActor final class Coordinator: NSObject, UITextViewDelegate {
    var config: RubyText
    var source = "", signature = ""
    var marks: [HighlightRange] = []
    init(_ config: RubyText) { self.config = config }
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
      if !config.storageKey.isEmpty,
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
        if (result.string as NSString).substring(with: r) == mark.text {
          result.addAttribute(
            .backgroundColor, value: palette[mark.color - 1].withAlphaComponent(0.28), range: r)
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
      if !config.storageKey.isEmpty {
        let colors = ["擦", "黄", "绿", "粉", "蓝"].enumerated().map { i, title in
          UIAction(title: title) { _ in
            self.marks.removeAll { $0.start < NSMaxRange(range) && $0.end > range.location }
            if i > 0 {
              self.marks.append(
                HighlightRange(start: range.location, end: NSMaxRange(range), text: s, color: i))
            }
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

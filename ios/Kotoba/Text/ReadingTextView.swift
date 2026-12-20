import CoreText
import UIKit

// TextKit 1 retains CTRubyAnnotation but does not draw it. Position the kana
// independently, leaving the selectable string (and all UTF-16 offsets) intact.
final class ReadingTextView: UITextView {
  private let layerView = RubyOverlay()
  private var lastWidth: CGFloat = -1
  func invalidateNotes() {
    lastWidth = -1
    setNeedsLayout()
  }
  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.width > 0, bounds.width != lastWidth else { return }
    lastWidth = bounds.width
    if layerView.superview == nil { addSubview(layerView) }
    layerView.frame = bounds
    layerView.isUserInteractionEnabled = false
    layerView.backgroundColor = .clear
    var notes: [(String, CGRect, CGFloat)] = []
    let lm = layoutManager
    lm.ensureLayout(for: textContainer)
    let key = NSAttributedString.Key(kCTRubyAnnotationAttributeName as String)
    attributedText.enumerateAttribute(key, in: NSRange(location: 0, length: attributedText.length))
    { [self] value, range, _ in
      guard let value,
        let reading = CTRubyAnnotationGetTextForPosition(value as! CTRubyAnnotation, .before)
          as String?
      else { return }
      let glyphs = lm.glyphRange(forCharacterRange: range, actualCharacterRange: nil)
      guard glyphs.length > 0 else { return }
      var effective = NSRange()
      let line = lm.lineFragmentRect(forGlyphAt: glyphs.location, effectiveRange: &effective)
      let rect = lm.boundingRect(
        forGlyphRange: NSIntersectionRange(glyphs, effective), in: textContainer)
      let fontSize =
        (attributedText.attribute(.font, at: range.location, effectiveRange: nil) as? UIFont)?
        .pointSize ?? 18
      let width = max(rect.width, fontSize)
      let frame = CGRect(
        x: rect.minX + textContainerInset.left, y: line.minY + textContainerInset.top, width: width,
        height: fontSize * 0.64)
      notes.append(
        (reading, frame, min(fontSize * 0.49, width / CGFloat(max(reading.count, 1)))))
    }
    layerView.labels = notes
    layerView.setNeedsDisplay()
  }
}
private final class RubyOverlay: UIView {
  var labels: [(String, CGRect, CGFloat)] = []
  override func draw(_ rect: CGRect) {
    let style = NSMutableParagraphStyle()
    style.alignment = .center
    for (reading, frame, size) in labels where frame.intersects(rect) {
      (reading as NSString).draw(
        in: frame,
        withAttributes: [
          .paragraphStyle: style, .font: UIFont.systemFont(ofSize: size),
          .foregroundColor: UIColor.secondaryLabel,
        ])
    }
  }
}

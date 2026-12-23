import CoreText
import SwiftUI
import UIKit

// TextKit 1 retains CTRubyAnnotation but does not draw it. Position the kana
// independently, leaving the selectable string (and all UTF-16 offsets) intact.
final class ReadingTextView: UITextView {
  private let layerView = RubyOverlay()
  private var lastWidth: CGFloat = -1
  /// The word that was touched: a wash of vermilion behind it.
  var focus: NSRange? { didSet { if focus != oldValue { mark() } } }
  private var marks = [UIView]()
  func invalidateNotes() {
    lastWidth = -1
    setNeedsLayout()
  }
  /// Small views behind the text, so nothing is laid out or drawn again.
  private func mark() {
    marks.forEach { $0.removeFromSuperview() }
    marks = []
    guard let focus, focus.length > 0, NSMaxRange(focus) <= attributedText.length else { return }
    let glyphs = layoutManager.glyphRange(forCharacterRange: focus, actualCharacterRange: nil)
    let size = (attributedText.attribute(.font, at: focus.location, effectiveRange: nil) as? UIFont)?
      .pointSize ?? 18
    var boxes = [CGRect]()
    layoutManager.enumerateEnclosingRects(
      forGlyphRange: glyphs, withinSelectedGlyphRange: NSRange(location: NSNotFound, length: 0),
      in: textContainer
    ) { rect, _ in boxes.append(rect) }
    for box in boxes {
      let glyph = layoutManager.glyphIndex(for: CGPoint(x: box.midX, y: box.midY), in: textContainer)
      let baseline =
        layoutManager.lineFragmentRect(forGlyphAt: glyph, effectiveRange: nil).minY
        + layoutManager.location(forGlyphAt: glyph).y + textContainerInset.top
      let wash = UIView(
        frame: CGRect(
          x: box.minX + textContainerInset.left - 2, y: baseline - size * 1.02, width: box.width + 4,
          height: size * 1.28))
      wash.backgroundColor = UIColor(Color.shu).withAlphaComponent(0.13)
      wash.layer.cornerRadius = 5
      wash.isUserInteractionEnabled = false
      insertSubview(wash, at: 0)
      marks.append(wash)
    }
  }
  /// The character under a point, or nil on blank paper.
  func character(at point: CGPoint) -> Int? {
    guard attributedText.length > 0 else { return nil }
    let p = CGPoint(x: point.x - textContainerInset.left, y: point.y - textContainerInset.top)
    let glyph = layoutManager.glyphIndex(for: p, in: textContainer)
    let box = layoutManager.boundingRect(
      forGlyphRange: NSRange(location: glyph, length: 1), in: textContainer)
    guard box.insetBy(dx: -3, dy: -2).contains(p) else { return nil }
    return layoutManager.characterIndexForGlyph(at: glyph)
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
    mark()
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

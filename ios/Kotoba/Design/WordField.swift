import SwiftUI

/// A one-line field that waits for the keyboard to finish. Pinyin and kana keyboards hold letters as
/// unfinished text while a word is being chosen; SwiftUI's own field reports those letters at once,
/// and a redraw they cause can write them back as real ones (「n你好」). This one reports only what has
/// been chosen, and never touches the text while a word is still being composed.
struct WordField: UIViewRepresentable {
  @Binding var text: String
  @Binding var focus: Bool
  let hint: String
  var serif = true
  var size: CGFloat = 19
  /// The whole height answers a tap, not just the line of text.
  var height: CGFloat = 54
  var submit: () -> Void = {}

  func makeCoordinator() -> Coordinator { Coordinator(self) }
  func makeUIView(context: Context) -> UITextField {
    let field = UITextField()
    let base = (serif ? UIFont(name: "HiraMinProN-W3", size: size) : nil) ?? .systemFont(ofSize: size)
    field.font = UIFontMetrics(forTextStyle: .body).scaledFont(for: base)
    field.adjustsFontForContentSizeCategory = true
    field.textColor = UIColor(Color.ink)
    field.tintColor = UIColor(Color.ai)
    field.returnKeyType = .search
    field.autocorrectionType = .no
    field.spellCheckingType = .no
    field.autocapitalizationType = .none
    field.delegate = context.coordinator
    field.addTarget(context.coordinator, action: #selector(Coordinator.edited), for: .editingChanged)
    field.setContentHuggingPriority(.defaultLow, for: .horizontal)
    field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    return field
  }
  func sizeThatFits(_ proposal: ProposedViewSize, uiView: UITextField, context: Context) -> CGSize? {
    CGSize(width: proposal.width ?? 200, height: max(uiView.intrinsicContentSize.height, height))
  }
  func updateUIView(_ field: UITextField, context: Context) {
    let c = context.coordinator
    c.parent = self
    field.attributedPlaceholder = NSAttributedString(
      string: hint, attributes: [.foregroundColor: UIColor(Color.muted).withAlphaComponent(0.7)])
    // Only a change made by the app (清空, a picked word) is written in; what came from the
    // keyboard is already there.
    if text != c.reported {
      c.reported = text
      field.text = text
    }
    guard focus != field.isFirstResponder else { return }
    if !focus && text.isEmpty { field.text = "" }  // 取消 drops a half-chosen word instead of keeping it
    Task { @MainActor [weak field] in
      guard let field, field.window != nil, c.parent.focus != field.isFirstResponder else { return }
      if c.parent.focus { field.becomeFirstResponder() } else { field.resignFirstResponder() }
    }
  }
  @MainActor final class Coordinator: NSObject, UITextFieldDelegate {
    var parent: WordField
    var reported = ""
    init(_ parent: WordField) { self.parent = parent }
    @objc func edited(_ field: UITextField) {
      guard field.markedTextRange == nil else { return }
      let now = field.text ?? ""
      guard now != reported else { return }
      reported = now
      parent.text = now
    }
    func textFieldDidBeginEditing(_ field: UITextField) { if !parent.focus { parent.focus = true } }
    func textFieldDidEndEditing(_ field: UITextField) {
      edited(field)
      if parent.focus { parent.focus = false }
    }
    func textFieldShouldReturn(_ field: UITextField) -> Bool {
      if field.markedTextRange != nil { field.unmarkText() }
      edited(field)
      parent.submit()
      return false
    }
  }
}

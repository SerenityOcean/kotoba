struct SceneBody: Codable, Hashable {
  struct MenuSection: Codable, Hashable {
    struct Item: Codable, Hashable { var name, price: String }
    var name: String
    var items: [Item]
  }
  struct Message: Codable, Hashable {
    var me: Bool
    var text, time: String
  }
  struct Field: Codable, Hashable { var label, hint: String }
  var type: String
  var heading, highlight, sign, foot, with, badge, price, intro: String?
  var paragraphs, lines, steps, cautions: [String]?
  var messages: [Message]?
  var sections: [MenuSection]?
  var fields: [Field]?
}

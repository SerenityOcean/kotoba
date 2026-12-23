import Foundation

struct Problem: LocalizedError, Decodable {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}
struct SSE {
  var event = ""
  var text = ""
  mutating func parse(_ line: String) throws -> Data? {
    if line.hasPrefix("event:") {
      event = String(line.dropFirst(6)).trim
      return nil
    }
    guard line.hasPrefix("data:") else { return nil }
    let data = Data(line.dropFirst(5).utf8)
    switch event {
    case "done": return data
    case "delta": text += try JSONDecoder().decode(String.self, from: data)
    case "error": throw Problem(try JSONDecoder().decode(String.self, from: data))
    default: break
    }
    return nil
  }
}
@MainActor final class API {
  static let shared = API()
  var expired: (() -> Void)?
  let base: URL
  let session: URLSession
  init(session: URLSession = .shared) {
    self.session = session
    #if DEBUG
      if ProcessInfo.processInfo.environment["KOTOBA_LOCAL"] == "1" {
        base = URL(string: "http://localhost:8080")!
        return
      }
    #endif
    base = URL(string: "https://kotoba.work")!
  }
  func request(_ path: String, _ method: String = "GET", _ body: [String: Any]? = nil) throws
    -> URLRequest
  {
    guard let url = URL(string: "/api/" + path, relativeTo: base)?.absoluteURL,
      url.host == base.host
    else { throw Problem("地址无效") }
    var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 90)
    r.httpMethod = method
    if method != "GET",
      let cookie = session.configuration.httpCookieStorage?.cookies(for: url)?.first(where: {
        $0.name == "XSRF-TOKEN"
      })
    {
      r.setValue(
        cookie.value.removingPercentEncoding ?? cookie.value, forHTTPHeaderField: "X-XSRF-TOKEN")
    }
    if let body {
      r.httpBody = try JSONSerialization.data(withJSONObject: body)
      r.setValue("application/json", forHTTPHeaderField: "Content-Type")
    }
    return r
  }
  func check(_ response: URLResponse, _ data: Data) throws {
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    if status == 401 { expired?() }
    if !(200...299).contains(status) {
      throw (try? JSONDecoder().decode(Problem.self, from: data))
        ?? Problem(status == 409 ? "另一台设备更新了进度，请重新打开" : "请求失败（\(status)）")
    }
  }
  @discardableResult func send(
    _ path: String, _ method: String = "GET", _ body: [String: Any]? = nil
  ) async throws -> Data {
    // The server refuses a change without its token, and a fresh install has none yet: signing in
    // before any other answer arrived would fail. Ask for one first.
    if method != "GET",
      session.configuration.httpCookieStorage?.cookies(for: base)?.contains(where: {
        $0.name == "XSRF-TOKEN"
      }) != true
    {
      _ = try? await session.data(for: request("auth/features"))
    }
    let (data, response) = try await session.data(for: request(path, method, body))
    try Task.checkCancellation()
    try check(response, data)
    return data
  }
  func get<T: Decodable & Sendable>(
    _ path: String, _ method: String = "GET", _ body: [String: Any]? = nil
  )
    async throws -> T
  {
    let data = try await send(path, method, body)
    return try await Self.decode(T.self, data)
  }
  /// Decoding a long list (all of a user's cards) takes a while: keep it off the main thread.
  @concurrent nonisolated static func decode<T: Decodable & Sendable>(_ type: T.Type, _ data: Data)
    async throws -> T
  {
    try JSONDecoder().decode(T.self, from: data.isEmpty ? Data("null".utf8) : data)
  }
  func stream(_ path: String, _ body: [String: Any], delta: (String) -> Void) async throws -> Data {
    let (bytes, response) = try await session.bytes(for: request(path, "POST", body))
    defer { bytes.task.cancel() }
    if (response as? HTTPURLResponse)?.statusCode != 200 {
      var errorBody = Data()
      for try await byte in bytes {
        errorBody.append(byte)
        if errorBody.count > 16384 { break }
      }
      try check(response, errorBody)
    }
    var parser = SSE()
    for try await line in bytes.lines {
      try Task.checkCancellation()
      if let result = try parser.parse(line) { return result }
      if line.hasPrefix("data:") { delta(parser.text) }
    }
    throw Problem("回答断在半路了，再试一次")
  }
}
@MainActor var api: API { API.shared }
var zone: String { "tz=" + TimeZone.current.identifier.escaped }
extension String {
  var trim: String { trimmingCharacters(in: .whitespacesAndNewlines) }
  var escaped: String { addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "" }
  var instant: Date? {
    (try? Date(self, strategy: .iso8601.time(includingFractionalSeconds: true)))
      ?? (try? Date(self, strategy: .iso8601))
  }
}
func resource<T: Decodable>(_ name: String) -> [T] {
  guard let url = Bundle.main.url(forResource: name, withExtension: "json"),
    let values = try? JSONDecoder().decode([T].self, from: Data(contentsOf: url))
  else {
    assertionFailure(name)
    return []
  }
  return values
}

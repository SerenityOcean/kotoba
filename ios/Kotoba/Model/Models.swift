import Foundation

struct Position: Codable, Hashable {
  let chapter: Int
  let ratio: Double
}
struct User: Codable, Hashable, Identifiable {
  var id: Int
  var username: String
  var demo: Bool
}
struct AuthFeatures: Codable, Hashable {
  var email: Bool
  var github: Bool
  var demo: Bool
}
struct Stats: Codable, Hashable {
  var totalCards: Int
  var dueToday: Int
  var reviewedToday: Int
  var dueReviews: Int
  var newToday: Int
  var newWaiting: Int
  var learnedToday: Int
  var dailyNewLimit: Int?
}
struct Goal: Codable, Hashable {
  var title: String
  var targetDate: String
  var startedAt: String
}
struct DailyActivity: Codable, Hashable {
  var date: String
  var reviews: Int
  var learned: Int
  var articles: Int
}
struct Deck: Codable, Hashable, Identifiable {
  var id: Int
  var name: String
  var cardCount: Int
  var dueCount: Int
  var createdAt: String
}
struct Card: Codable, Hashable, Identifiable {
  var id: Int
  var deckId: Int
  var front: String
  var back: String?
  var reading: String?
  var readingMissing: Bool
  var wordAudio: Bool
  var sentenceAudio: Bool
  var dueAt: String
  var intervalDays: Double
  var repetitions: Int
  var easeFactor: Double
  var lapses: Int
  var createdAt: String
}
struct ImportResult: Codable, Hashable {
  var deckId: Int
  var deckName: String
  var imported: Int
  var skipped: Int
  var skippedFronts: [String]
  var cardIds: [String: Int]
}
struct ReadingFill: Codable, Hashable {
  var filled: Int
  var missed: Int
  var nextAfterId: Int?
}
struct VerbUsage: Codable, Hashable {
  var surface: String
  var dictionaryForm: String
  var reading: String
  var form: String
  var explanation: String
  var meaning: String
  var transitivity: String
  var usage: String
}
struct Word: Codable, Hashable {
  var surface: String
  var reading: String
  var partOfSpeech: String
  var meaning: String
  var note: String
}
struct Loanword: Codable, Hashable {
  var surface: String
  var english: String
  var origin: String
  var meaning: String
}
struct GrammarPoint: Codable, Hashable {
  var pattern: String
  var meaning: String
  var explanation: String
  var example: String
}
struct AnalyzedSentence: Codable, Hashable {
  var original: String
  var translation: String
  var verbs: [VerbUsage]
  var words: [Word]?
  var loanwords: [Loanword]?
  var grammarPoints: [GrammarPoint]
}
struct Analysis: Codable, Hashable {
  var sentences: [AnalyzedSentence]
}
struct ArticleSummary: Codable, Hashable, Identifiable {
  var id: Int
  var title: String
  var excerpt: String
  var length: Int
  var sourceUrl: String?
  var folderId: Int?
  var read: Bool
  var createdAt: String
}
struct Article: Codable, Hashable, Identifiable {
  var id: Int
  var title: String
  var body: String
  var sourceUrl: String?
  var folderId: Int?
  var read: Bool
  var createdAt: String
}
struct ArticleList: Codable, Hashable {
  var articles: [ArticleSummary]
  var page: Int
  var totalPages: Int
  var total: Int
}
struct ArticleStats: Codable, Hashable {
  var count: Int
  var chars: Int
  var latest: String?
}
struct ArticleLink: Codable, Hashable, Identifiable {
  var id: Int
  var title: String
}
struct ArticleNeighbors: Codable, Hashable {
  var previous: ArticleLink?
  var next: ArticleLink?
}
struct Folder: Codable, Hashable, Identifiable {
  var id: Int
  var name: String
  var count: Int
  var createdAt: String
}
struct FolderListing: Codable, Hashable {
  var folders: [Folder]
  var unfiled: Int
  var total: Int
}
struct BookChapter: Codable, Hashable {
  var title: String
  var length: Int
}
struct BookMeta: Codable, Hashable, Identifiable {
  var id: String
  var title: String
  var author: String?
  var format: String
  var fileName: String
  var size: Int
  var addedAt: Int
  var openedAt: Int?
  var length: Int
  var chapters: [BookChapter]
  var position: Position
  var finishedAt: Int?
  var tint: String
  var ruby: Bool
}
struct TadokuCard: Codable, Hashable, Identifiable {
  var id: Int
  var title: String
  var kind: String
  var level: Int
  var excerpt: String
  var length: Int
  var author: String?
  var source: String
  var style: String
  var tint: String?
  var glyph: String?
  var read: Bool
  var saved: Bool
  var publishedAt: String
}
struct TadokuPage: Codable, Hashable {
  var items: [TadokuCard]
  var hasMore: Bool
  var kinds: [String]
  var savedCount: Int
}
struct TadokuArticle: Codable, Hashable, Identifiable {
  var id: Int
  var title: String
  var kind: String
  var level: Int
  var body: String
  var length: Int
  var author: String?
  var source: String
  var sourceUrl: String?
  var read: Bool
  var saved: Bool
  var publishedAt: String
}
struct Speaker: Codable, Hashable {
  var name: String
  var pitch: Double
}
struct Line: Codable, Hashable {
  var who: Int
  var text: String
  var zh: String
  var audio: String?
  var seconds: Double?
}
extension Line {
  /// The recording packed with the app. A piece added on the site later has none and is streamed.
  var clip: URL? {
    guard let audio else { return nil }
    let url = Bundle.main.bundleURL.appending(path: "audio/" + audio)
    return FileManager.default.fileExists(atPath: url.path) ? url : nil
  }
}
struct ListenPiece: Codable, Hashable {
  var recorded: Bool { lines.allSatisfy { $0.audio != nil } }
  var slug: String
  var title: String
  var kind: String
  var level: Int
  var scene: String
  var speakers: [Speaker]
  var lines: [Line]
  var topic: String?
  var credit: String?
}
struct Note: Codable, Hashable {
  var phrase: String
  var reading: String
  var note: String
}
struct Question: Codable, Hashable {
  var q: String
  var options: [String]
  var answer: Int
  var why: String
}
struct RealiaItem: Codable, Hashable {
  var slug: String
  var title: String
  var kind: String
  var level: Int
  var scene: String
  var body: SceneBody
  var notes: [Note]
  var question: Question
}
struct LibraryEssayCard: Codable, Hashable {
  var slug: String
  var title: String
  var excerpt: String
  var chars: Int
  var minutes: Int
  var publishedAt: String?
}
struct PackCard: Codable, Hashable {
  var slug: String
  var title: String
  var level: String
  var glyph: String
  var tint: String
  var summary: String
  var status: String
  var priceCents: Int?
  var note: String?
  var cardCount: Int
  var articleCount: Int
  var examCount: Int
  var essayCount: Int
  var fan: [String]
  var owned: Bool
  var entry: String?
}
struct Shelf: Codable, Hashable {
  var essays: [LibraryEssayCard]
  var packs: [PackCard]
}
struct LibraryEssay: Codable, Hashable {
  var slug: String
  var title: String
  var body: String
  var publishedAt: String?
  var chars: Int
  var minutes: Int
}
struct ExamSummary: Codable, Hashable, Identifiable {
  var id: Int
  var title: String
  var questionCount: Int
  var gradedCount: Int
  var createdAt: String
  var folderId: Int?
  var attemptCount: Int
  var lastAttempt: ExamAttempt?
  var markCounts: [String: Int]
  var answeredCount: Int
  var progressUpdatedAt: String?
  var reviewedAt: String?
}
struct Exam: Codable, Hashable, Identifiable {
  var id: Int
  var title: String
  var content: ExamContent
  var questionCount: Int
  var gradedCount: Int
  var createdAt: String
  var folderId: Int?
  var attempts: [ExamAttempt]
  var marks: [String: Int]
  var explanations: [String: QuestionExplanation]
  var highlights: [String: [HighlightRange]]
  var progress: ExamProgress?
}
struct ExamProgress: Codable, Hashable {
  var answers: [String: Int]
  var elapsedSeconds: Int
  var recordedAttemptId: Int?
  var updatedAt: String
}
struct ExamAttempt: Codable, Hashable, Identifiable {
  var id: Int
  var answers: [String: Int]
  var correct: Int
  var graded: Int
  var elapsedSeconds: Int
  var submittedAt: String
}
struct ExamContent: Codable, Hashable {
  var preface: [String]
  var sections: [ExamSection]
}
struct ExamSection: Codable, Hashable {
  var label: String
  var name: String
  var passages: [ExamPassage]
}
struct ExamPassage: Codable, Hashable {
  var label: String
  var blocks: [ExamBlock]
  var questions: [ExamQuestion]
}
struct ExamBlock: Codable, Hashable {
  var kind: String
  var text: String
  var mark: String?
}
struct ExamQuestion: Codable, Hashable {
  var number: Int
  var stem: String
  var extra: [String]
  var choices: [String]
  var answer: Int?
}
struct QuestionExplanation: Codable, Hashable {
  var point: String
  var reason: String
  var choices: [ExplanationChoice]
}
struct ExplanationChoice: Codable, Hashable {
  var number: Int
  var meaning: String
  var verdict: String
  var example: String?
  var exampleTranslation: String?
}
struct HighlightRange: Codable, Hashable {
  var start: Int
  var end: Int
  var text: String
  var color: Int
}
struct Account: Codable, Hashable {
  var username: String
  var email: String?
  var hasPassword: Bool
  var githubLogin: String?
}
struct LoginSession: Codable, Hashable, Identifiable {
  var id: String
  var createdAt: String
  var lastAccessedAt: String
  var userAgent: String?
  var ip: String?
  var current: Bool
}

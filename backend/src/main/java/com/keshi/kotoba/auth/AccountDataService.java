package com.keshi.kotoba.auth;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 一个号在站里的全部数据：导出成一个文件，或者整个删掉。
 *
 * 直接写 SQL，不经过各个模块的 repository：两件事都要横着扫过十来张表，
 * 一张表一句话最清楚，也不用为了这里给每个模块添「按人查全部」的方法。
 * 加了新的、跟着人走的表，这里两处都要跟着加（导出、删除）。
 */
@Service
public class AccountDataService {

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    public AccountDataService(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    // ---- 导出 -----------------------------------------------------------------

    @Transactional(readOnly = true)
    public AccountExport export(Long userId, Instant now) {
        return new AccountExport(
                AccountExport.FORMAT,
                AccountExport.VERSION,
                now,
                profile(userId),
                dailyNewLimit(userId),
                goal(userId),
                decks(userId),
                jdbc.query("""
                                SELECT kind, name FROM folder WHERE owner_id = ? ORDER BY kind, created_at, id
                                """,
                        (rs, i) -> new AccountExport.Folder(rs.getString("kind"), rs.getString("name")), userId),
                jdbc.query("""
                                SELECT a.title, a.body, a.source_url, f.name AS folder, a.created_at, a.read_at
                                FROM article a LEFT JOIN folder f ON f.id = a.folder_id
                                WHERE a.owner_id = ?
                                ORDER BY a.created_at, a.id
                                """,
                        (rs, i) -> new AccountExport.Article(rs.getString("title"), rs.getString("body"),
                                rs.getString("source_url"), rs.getString("folder"),
                                instant(rs, "created_at"), instant(rs, "read_at")), userId),
                exams(userId),
                jdbc.query("""
                                SELECT d.name AS deck, c.front, r.rating, r.reviewed_at, r.interval_after_days
                                FROM review_log r
                                LEFT JOIN card c ON c.id = r.card_id
                                LEFT JOIN deck d ON d.id = c.deck_id
                                WHERE r.user_id = ?
                                ORDER BY r.reviewed_at, r.id
                                """,
                        (rs, i) -> new AccountExport.Review(rs.getString("deck"), rs.getString("front"),
                                rs.getString("rating"), instant(rs, "reviewed_at"),
                                rs.getInt("interval_after_days")), userId),
                jdbc.query("""
                                SELECT t.slug, t.title, s.read_at, s.saved_at
                                FROM tadoku_state s JOIN tadoku_article t ON t.id = s.article_id
                                WHERE s.user_id = ?
                                ORDER BY coalesce(s.read_at, s.saved_at), t.id
                                """,
                        (rs, i) -> new AccountExport.Tadoku(rs.getString("slug"), rs.getString("title"),
                                instant(rs, "read_at"), instant(rs, "saved_at")), userId));
    }

    /**
     * 卡片单独导一份 TSV，Anki「导入文件」直接认：开头几行 # 是 Anki 2.1.55 起认的文件头
     * （分隔符、列名、哪一列是牌组），正面的注音本来就是 Anki 的方括号记法。
     * 字段里有换行、Tab、引号的，按 CSV 的规矩包一层引号，引号写两遍。
     */
    @Transactional(readOnly = true)
    public String exportCardsTsv(Long userId) {
        StringBuilder out = new StringBuilder("""
                #separator:tab
                #html:false
                #columns:正面\t背面\t读音\t包
                #deck column:4
                """);
        jdbc.query("""
                        SELECT c.front, c.back, c.reading, d.name AS deck
                        FROM card c JOIN deck d ON d.id = c.deck_id
                        WHERE c.owner_id = ?
                        ORDER BY d.created_at, d.id, c.id
                        """,
                rs -> {
                    out.append(tsvField(rs.getString("front"))).append('\t')
                            .append(tsvField(rs.getString("back"))).append('\t')
                            .append(tsvField(rs.getString("reading"))).append('\t')
                            .append(tsvField(rs.getString("deck"))).append('\n');
                },
                userId);
        return out.toString();
    }

    static String tsvField(String value) {
        if (value == null) {
            return "";
        }
        if (value.indexOf('\t') < 0 && value.indexOf('\n') < 0 && value.indexOf('\r') < 0
                && value.indexOf('"') < 0) {
            return value;
        }
        return '"' + value.replace("\"", "\"\"") + '"';
    }

    private AccountExport.Profile profile(Long userId) {
        return jdbc.queryForObject("SELECT username, email, created_at FROM app_user WHERE id = ?",
                (rs, i) -> new AccountExport.Profile(rs.getString("username"), rs.getString("email"),
                        instant(rs, "created_at")), userId);
    }

    private Integer dailyNewLimit(Long userId) {
        List<Integer> rows = jdbc.query("SELECT daily_new_limit FROM study_settings WHERE user_id = ?",
                (rs, i) -> (Integer) rs.getObject("daily_new_limit"), userId);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private AccountExport.Goal goal(Long userId) {
        List<AccountExport.Goal> rows = jdbc.query(
                "SELECT title, target_date, started_at FROM goal WHERE owner_id = ?",
                (rs, i) -> {
                    Date target = rs.getDate("target_date");
                    return new AccountExport.Goal(rs.getString("title"),
                            target == null ? null : target.toLocalDate(), instant(rs, "started_at"));
                },
                userId);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private List<AccountExport.Deck> decks(Long userId) {
        Map<Long, List<AccountExport.Card>> cardsByDeck = new LinkedHashMap<>();
        jdbc.query("""
                        SELECT c.deck_id, c.front, c.back, c.reading, c.created_at,
                               s.due_at, s.interval_days, s.repetitions, s.ease_factor, s.lapses
                        FROM card c
                        LEFT JOIN user_card_state s ON s.card_id = c.id AND s.user_id = c.owner_id
                        WHERE c.owner_id = ?
                        ORDER BY c.id
                        """,
                rs -> {
                    cardsByDeck.computeIfAbsent(rs.getLong("deck_id"), k -> new ArrayList<>())
                            .add(new AccountExport.Card(rs.getString("front"), rs.getString("back"),
                                    rs.getString("reading"), instant(rs, "created_at"), instant(rs, "due_at"),
                                    (Integer) rs.getObject("interval_days"), (Integer) rs.getObject("repetitions"),
                                    (Double) rs.getObject("ease_factor"), (Integer) rs.getObject("lapses")));
                },
                userId);
        return jdbc.query("SELECT id, name, created_at FROM deck WHERE owner_id = ? ORDER BY created_at, id",
                (rs, i) -> new AccountExport.Deck(rs.getString("name"), instant(rs, "created_at"),
                        cardsByDeck.getOrDefault(rs.getLong("id"), List.of())),
                userId);
    }

    private List<AccountExport.Exam> exams(Long userId) {
        record Row(long id, String title, String folder, Instant createdAt, Instant reviewedAt, String content) {
        }
        List<Row> rows = jdbc.query("""
                        SELECT e.id, e.title, f.name AS folder, e.created_at, e.reviewed_at, e.content
                        FROM exam e LEFT JOIN folder f ON f.id = e.folder_id
                        WHERE e.owner_id = ?
                        ORDER BY e.created_at, e.id
                        """,
                (rs, i) -> new Row(rs.getLong("id"), rs.getString("title"), rs.getString("folder"),
                        instant(rs, "created_at"), instant(rs, "reviewed_at"), rs.getString("content")),
                userId);

        List<AccountExport.Exam> exams = new ArrayList<>(rows.size());
        for (Row row : rows) {
            exams.add(new AccountExport.Exam(row.title(), row.folder(), row.createdAt(), row.reviewedAt(),
                    tree(row.content()),
                    jdbc.query("""
                                    SELECT submitted_at, correct, graded, elapsed_seconds, answers
                                    FROM exam_attempt WHERE exam_id = ? ORDER BY submitted_at, id
                                    """,
                            (rs, i) -> new AccountExport.Attempt(instant(rs, "submitted_at"), rs.getInt("correct"),
                                    rs.getInt("graded"), rs.getInt("elapsed_seconds"), tree(rs.getString("answers"))),
                            row.id()),
                    jdbc.query("SELECT question_number, level FROM exam_mark WHERE exam_id = ? ORDER BY question_number",
                            (rs, i) -> new AccountExport.Mark(rs.getInt("question_number"), rs.getInt("level")),
                            row.id()),
                    jdbc.query("SELECT anchor, ranges FROM exam_highlight WHERE exam_id = ? ORDER BY anchor",
                            (rs, i) -> new AccountExport.Highlight(rs.getString("anchor"), tree(rs.getString("ranges"))),
                            row.id())));
        }
        return exams;
    }

    /** 存的时候就是 JSON 文本，原样嵌进去，别成了一个转义过的长字符串。读不出来就退回字符串 */
    private JsonNode tree(String raw) {
        if (raw == null) {
            return null;
        }
        try {
            return json.readTree(raw);
        } catch (JacksonException e) {
            return json.valueToTree(raw);
        }
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp t = rs.getTimestamp(column);
        return t == null ? null : t.toInstant();
    }

    // ---- 注销 -----------------------------------------------------------------

    /**
     * 删掉这个号和它的一切，一个事务里做完。
     *
     * 前五张表建得早（V1–V5），外键没写 ON DELETE CASCADE，要先手动删，顺序跟着外键走：
     * 复习记录、复习进度 → 卡片（录音随卡片级联）→ 包；文章、目标。
     * 剩下的（卷子连同作答、难度、涂色、解析，集，学习设置，资料包的解锁和订单，多読的进度，
     * 邮件令牌，GitHub 绑定）都随 app_user 级联；兑换码的使用人、访问统计里的 user_id 置空。
     * 登录会话不在这里：那是 SessionManager 的事，调用方另外踢。
     */
    @Transactional
    public void delete(Long userId) {
        jdbc.update("DELETE FROM review_log WHERE user_id = ?", userId);
        jdbc.update("DELETE FROM user_card_state WHERE user_id = ?", userId);
        jdbc.update("DELETE FROM card WHERE owner_id = ?", userId);
        jdbc.update("DELETE FROM deck WHERE owner_id = ?", userId);
        jdbc.update("DELETE FROM article WHERE owner_id = ?", userId);
        jdbc.update("DELETE FROM goal WHERE owner_id = ?", userId);
        jdbc.update("DELETE FROM app_user WHERE id = ?", userId);
    }
}

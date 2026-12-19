package com.keshi.kotoba.book;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 自己放进来的书，跟着账号走。前端在本机把文件解析成一章章正文，先传书的信息和目录（{@link #upload}），
 * 再按章分批传正文（{@link #storeChapters}）—— nginx 一次只收 2 MB，一本小说得分几次。
 * 正文传齐之前这本书不在书架上。
 *
 * 每个账号有上限（本数、总字数）：服务器硬盘不大，不能让一个人把它塞满。
 */
@Service
public class BookService {

    /** 前端生成的 UUID；老浏览器没有 randomUUID 时是「时间-随机串」 */
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9-]{8,64}");

    private static final TypeReference<List<BookViews.Chapter>> CHAPTERS = new TypeReference<>() {
    };

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;
    private final int maxBooks;
    private final long maxChars;

    public BookService(NamedParameterJdbcTemplate jdbc, ObjectMapper json,
                       @Value("${books.max-per-user:200}") int maxBooks,
                       @Value("${books.max-chars-per-user:30000000}") long maxChars) {
        this.jdbc = jdbc;
        this.json = json;
        this.maxBooks = maxBooks;
        this.maxChars = maxChars;
    }

    /** 书架：传齐了的，最近读过、放进来的在前 */
    @Transactional(readOnly = true)
    public List<BookViews.Meta> list(long userId) {
        return jdbc.query("""
                SELECT * FROM book WHERE owner_id = :user AND complete
                ORDER BY coalesce(opened_at, added_at) DESC
                """, new MapSqlParameterSource("user", userId), this::meta);
    }

    @Transactional(readOnly = true)
    public BookViews.Meta find(long userId, String id) {
        List<BookViews.Meta> found = jdbc.query("""
                SELECT * FROM book WHERE owner_id = :user AND id = :id AND complete
                """, key(userId, id), this::meta);
        if (found.isEmpty()) {
            throw new BookNotFoundException();
        }
        return found.getFirst();
    }

    /**
     * 放进一本书（同一个 id 再传是整本重来：旧的正文清掉）。超了上限就拒掉，什么都不存。
     * 正文随后用 {@link #storeChapters} 传。
     */
    @Transactional
    public void upload(long userId, String id, BookViews.Upload book) {
        checkId(id);
        int length = book.chapters().stream().mapToInt(BookViews.Chapter::length).sum();
        MapSqlParameterSource others = key(userId, id);
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM book WHERE owner_id = :user AND id <> :id", others, Integer.class);
        Long chars = jdbc.queryForObject(
                "SELECT coalesce(sum(length), 0) FROM book WHERE owner_id = :user AND id <> :id", others, Long.class);
        if (count != null && count >= maxBooks) {
            throw new BookLimitException("书架上最多放 " + maxBooks + " 本书，先删掉几本读完的");
        }
        if (chars != null && chars + length > maxChars) {
            throw new BookLimitException("书架装不下了：所有书加起来最多 " + (maxChars / 10000) + " 万字，先删掉几本读完的");
        }

        BookViews.Position position = book.position() == null ? new BookViews.Position(0, 0) : book.position();
        jdbc.update("DELETE FROM book WHERE owner_id = :user AND id = :id", key(userId, id));
        jdbc.update("""
                INSERT INTO book (owner_id, id, title, author, format, file_name, size, length, chapters, tint, ruby,
                                  added_at, opened_at, finished_at, position_chapter, position_ratio, complete)
                VALUES (:user, :id, :title, :author, :format, :fileName, :size, :length, cast(:chapters AS jsonb), :tint,
                        :ruby, :addedAt, :openedAt, :finishedAt, :chapter, :ratio, false)
                """, key(userId, id)
                .addValue("title", book.title().strip())
                .addValue("author", book.author() == null || book.author().isBlank() ? null : book.author().strip())
                .addValue("format", book.format() == null ? "txt" : book.format())
                .addValue("fileName", book.fileName())
                .addValue("size", book.size())
                .addValue("length", length)
                .addValue("chapters", json.writeValueAsString(book.chapters()))
                .addValue("tint", book.tint() == null ? "ai" : book.tint())
                .addValue("ruby", book.ruby())
                .addValue("addedAt", timestamp(book.addedAt() > 0 ? book.addedAt() : System.currentTimeMillis()))
                .addValue("openedAt", timestamp(book.openedAt()))
                .addValue("finishedAt", timestamp(book.finishedAt()))
                .addValue("chapter", Math.min(position.chapter(), book.chapters().size() - 1))
                .addValue("ratio", position.ratio()));
    }

    /** 存一批正文。章号超出目录的拒掉；全部章节都有了，这本书就上书架 */
    @Transactional
    public BookViews.Stored storeChapters(long userId, String id, BookViews.ChapterBatch batch) {
        int total = chapterCount(userId, id);
        if (batch.from() + batch.texts().size() > total) {
            throw new IllegalArgumentException("章节对不上目录：这本书只有 " + total + " 章");
        }
        for (int i = 0; i < batch.texts().size(); i++) {
            jdbc.update("""
                    INSERT INTO book_chapter (owner_id, book_id, idx, text) VALUES (:user, :id, :idx, :text)
                    ON CONFLICT (owner_id, book_id, idx) DO UPDATE SET text = excluded.text
                    """, key(userId, id).addValue("idx", batch.from() + i).addValue("text", batch.texts().get(i)));
        }
        Integer received = jdbc.queryForObject(
                "SELECT count(*) FROM book_chapter WHERE owner_id = :user AND book_id = :id", key(userId, id), Integer.class);
        boolean complete = received != null && received >= total;
        if (complete) {
            jdbc.update("UPDATE book SET complete = true WHERE owner_id = :user AND id = :id", key(userId, id));
        }
        return new BookViews.Stored(received == null ? 0 : received, total, complete);
    }

    @Transactional(readOnly = true)
    public String chapter(long userId, String id, int index) {
        List<String> text = jdbc.queryForList("""
                SELECT c.text FROM book_chapter c JOIN book b ON b.owner_id = c.owner_id AND b.id = c.book_id
                WHERE c.owner_id = :user AND c.book_id = :id AND c.idx = :idx AND b.complete
                """, key(userId, id).addValue("idx", index), String.class);
        if (text.isEmpty()) {
            throw new BookNotFoundException();
        }
        return text.getFirst();
    }

    /** 读到哪、打开时间、读完时间。finishedAt 传 0 是撤掉「读完」 */
    @Transactional
    public void progress(long userId, String id, BookViews.Progress progress) {
        int total = chapterCount(userId, id);
        if (progress.position() != null) {
            jdbc.update("""
                    UPDATE book SET position_chapter = :chapter, position_ratio = :ratio WHERE owner_id = :user AND id = :id
                    """, key(userId, id)
                    .addValue("chapter", Math.min(progress.position().chapter(), Math.max(0, total - 1)))
                    .addValue("ratio", progress.position().ratio()));
        }
        if (progress.openedAt() != null) {
            jdbc.update("UPDATE book SET opened_at = :at WHERE owner_id = :user AND id = :id",
                    key(userId, id).addValue("at", timestamp(progress.openedAt())));
        }
        if (progress.finishedAt() != null) {
            jdbc.update("UPDATE book SET finished_at = :at WHERE owner_id = :user AND id = :id",
                    key(userId, id).addValue("at", progress.finishedAt() > 0 ? timestamp(progress.finishedAt()) : null));
        }
    }

    @Transactional
    public void delete(long userId, String id) {
        if (jdbc.update("DELETE FROM book WHERE owner_id = :user AND id = :id", key(userId, id)) == 0) {
            throw new BookNotFoundException();
        }
    }

    private int chapterCount(long userId, String id) {
        List<Integer> count = jdbc.queryForList("""
                SELECT jsonb_array_length(chapters) FROM book WHERE owner_id = :user AND id = :id
                """, key(userId, id), Integer.class);
        if (count.isEmpty()) {
            throw new BookNotFoundException();
        }
        return count.getFirst();
    }

    private BookViews.Meta meta(ResultSet rs, int row) throws SQLException {
        return new BookViews.Meta(
                rs.getString("id"), rs.getString("title"), rs.getString("author"), rs.getString("format"),
                rs.getString("file_name"), rs.getLong("size"), millis(rs.getTimestamp("added_at")),
                millis(rs.getTimestamp("opened_at")), rs.getInt("length"),
                json.readValue(rs.getString("chapters"), CHAPTERS),
                new BookViews.Position(rs.getInt("position_chapter"), rs.getDouble("position_ratio")),
                millis(rs.getTimestamp("finished_at")), rs.getString("tint"), rs.getBoolean("ruby"));
    }

    private static void checkId(String id) {
        if (id == null || !ID.matcher(id).matches()) {
            throw new IllegalArgumentException("书的 id 不对");
        }
    }

    private static MapSqlParameterSource key(long userId, String id) {
        return new MapSqlParameterSource().addValue("user", userId).addValue("id", id);
    }

    private static Timestamp timestamp(Long millis) {
        return millis == null ? null : Timestamp.from(Instant.ofEpochMilli(millis));
    }

    private static Long millis(Timestamp at) {
        return at == null ? null : at.getTime();
    }
}

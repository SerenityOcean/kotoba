package com.keshi.kotoba.book;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 书跟着账号走：分批传、传齐才上书架、进度同步、别人看不到、上限。连真库（先 docker compose up） */
@SpringBootTest
class BookServiceIntegrationTest {

    @Autowired
    private BookService books;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private NamedParameterJdbcTemplate named;

    @Autowired
    private ObjectMapper json;

    private final List<Long> users = new ArrayList<>();
    private long reader;

    @BeforeEach
    void setUp() {
        reader = createUser();
    }

    @AfterEach
    void cleanUp() {
        for (long id : users) {
            jdbc.update("DELETE FROM app_user WHERE id = ?", id);
        }
    }

    @Test
    @DisplayName("先传目录、再分批传正文；传齐之前不在书架上，传齐之后能按章读")
    void uploadsInBatches() {
        String id = UUID.randomUUID().toString();
        books.upload(reader, id, upload("雪国", 3, 0));

        assertTrue(books.list(reader).isEmpty());
        assertThrows(BookNotFoundException.class, () -> books.chapter(reader, id, 0));

        BookViews.Stored first = books.storeChapters(reader, id, new BookViews.ChapterBatch(0, List.of("一章", "二章")));
        assertFalse(first.complete());
        BookViews.Stored last = books.storeChapters(reader, id, new BookViews.ChapterBatch(2, List.of("三章")));
        assertTrue(last.complete());

        BookViews.Meta meta = books.list(reader).getFirst();
        assertEquals("雪国", meta.title());
        assertEquals(30, meta.length());
        assertEquals(3, meta.chapters().size());
        assertEquals("三章", books.chapter(reader, id, 2));
    }

    @Test
    @DisplayName("章号超出目录的拒掉")
    void rejectsChaptersBeyondToc() {
        String id = UUID.randomUUID().toString();
        books.upload(reader, id, upload("短篇", 1, 0));

        assertThrows(IllegalArgumentException.class,
                () -> books.storeChapters(reader, id, new BookViews.ChapterBatch(0, List.of("一", "二"))));
    }

    @Test
    @DisplayName("读到哪、打开、读完在另一台设备上取得到；finishedAt 传 0 是撤掉")
    void syncsProgress() {
        String id = complete("坊っちゃん", 4);

        books.progress(reader, id, new BookViews.Progress(new BookViews.Position(9, 0.4), 1_700_000_000_000L, null));
        BookViews.Meta meta = books.find(reader, id);
        assertEquals(3, meta.position().chapter(), "章号超了就停在最后一章");
        assertEquals(0.4, meta.position().ratio(), 1e-6);
        assertEquals(1_700_000_000_000L, meta.openedAt());

        books.progress(reader, id, new BookViews.Progress(null, null, 1_700_000_100_000L));
        assertEquals(1_700_000_100_000L, books.find(reader, id).finishedAt());
        books.progress(reader, id, new BookViews.Progress(null, null, 0L));
        assertNull(books.find(reader, id).finishedAt());
    }

    @Test
    @DisplayName("别人的书看不到、读不到、改不了、删不掉")
    void othersCannotTouch() {
        String id = complete("こころ", 1);
        long other = createUser();

        assertTrue(books.list(other).isEmpty());
        assertThrows(BookNotFoundException.class, () -> books.find(other, id));
        assertThrows(BookNotFoundException.class, () -> books.chapter(other, id, 0));
        assertThrows(BookNotFoundException.class,
                () -> books.progress(other, id, new BookViews.Progress(new BookViews.Position(0, 0.5), null, null)));
        assertThrows(BookNotFoundException.class, () -> books.delete(other, id));
        assertEquals(1, books.list(reader).size());
    }

    @Test
    @DisplayName("同一个 id 再传是整本重来，旧正文清掉；删了书正文跟着删")
    void reuploadAndDelete() {
        String id = complete("旧版", 2);
        books.upload(reader, id, upload("新版", 1, 0));
        assertTrue(books.list(reader).isEmpty(), "新版正文还没传");
        books.storeChapters(reader, id, new BookViews.ChapterBatch(0, List.of("新的一章")));
        assertEquals("新版", books.list(reader).getFirst().title());

        books.delete(reader, id);
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM book_chapter WHERE owner_id = ?", Integer.class, reader));
    }

    @Test
    @DisplayName("书架满了（本数、总字数）就拒掉新书，什么都不存")
    void enforcesLimits() {
        BookService small = new BookService(named, json, 2, 50);
        small.upload(reader, UUID.randomUUID().toString(), upload("一", 1, 0));
        small.upload(reader, UUID.randomUUID().toString(), upload("二", 1, 0));
        assertThrows(BookLimitException.class, () -> small.upload(reader, UUID.randomUUID().toString(), upload("三", 1, 0)));

        long other = createUser();
        assertThrows(BookLimitException.class, () -> small.upload(other, UUID.randomUUID().toString(), upload("长篇", 6, 0)));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM book WHERE owner_id = ?", Integer.class, other));
    }

    @Test
    @DisplayName("id 不像 UUID 的拒掉")
    void rejectsBadId() {
        assertThrows(IllegalArgumentException.class, () -> books.upload(reader, "../etc", upload("x", 1, 0)));
    }

    private String complete(String title, int chapters) {
        String id = UUID.randomUUID().toString();
        books.upload(reader, id, upload(title, chapters, 0));
        List<String> texts = new ArrayList<>();
        for (int i = 0; i < chapters; i++) {
            texts.add("第" + i + "章");
        }
        books.storeChapters(reader, id, new BookViews.ChapterBatch(0, texts));
        return id;
    }

    private static BookViews.Upload upload(String title, int chapters, long addedAt) {
        List<BookViews.Chapter> toc = new ArrayList<>();
        for (int i = 0; i < chapters; i++) {
            toc.add(new BookViews.Chapter("第" + (i + 1) + "章", 10));
        }
        return new BookViews.Upload(title, null, "epub", title + ".epub", 1024, addedAt, toc, "ai", false, null, null, null);
    }

    private long createUser() {
        long id = jdbc.queryForObject("INSERT INTO app_user (username, password_hash) VALUES (?, 'x') RETURNING id",
                Long.class, "it_" + HexFormat.of().toHexDigits(ThreadLocalRandom.current().nextInt()));
        users.add(id);
        return id;
    }
}

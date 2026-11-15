package com.keshi.kotoba.tadoku;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 多読：上传、列表筛选、读过、稍后读、存到我的阅读。连真库（先 docker compose up） */
@SpringBootTest
class TadokuIntegrationTest {

    @Autowired
    private TadokuService tadoku;

    @Autowired
    private JdbcTemplate jdbc;

    private final List<Long> users = new ArrayList<>();
    private final List<String> slugs = new ArrayList<>();
    private final Instant now = Instant.parse("2026-11-15T02:00:00Z");
    private String tag;
    private long reader;

    @BeforeEach
    void setUp() {
        tag = random();
        reader = createUser();
    }

    @AfterEach
    void cleanUp() {
        for (String slug : slugs) {
            jdbc.update("DELETE FROM tadoku_article WHERE slug = ?", slug);
        }
        for (long id : users) {
            jdbc.update("DELETE FROM article WHERE owner_id = ?", id);
            jdbc.update("DELETE FROM app_user WHERE id = ?", id);
        }
    }

    @Test
    @DisplayName("上传时正文注上音、自带的注音不动，字数不算注音")
    void upsertAnnotatesAndCounts() {
        TadokuArticle a = upsert("cat", "文学", 1, "吾輩[わがはい]は猫である。\r\n名前はまだ無い。", "cover");

        assertTrue(a.getBody().startsWith("吾輩[わがはい]は猫[ねこ]である。\n名前[なまえ]"), a.getBody());
        assertEquals("吾輩は猫である。名前はまだ無い。".length(), a.getLength());
        assertEquals(1, a.getLevel());

        // 同一个 slug 再传是覆盖，不是新的一篇
        TadokuArticle again = upsert("cat", "文学", 2, "吾輩は猫である。", "cover");
        assertEquals(a.getId(), again.getId());
        assertEquals(2, again.getLevel());
    }

    @Test
    @DisplayName("slug 不合规、cover 缺颜色都拒掉")
    void rejectsBadUploads() {
        assertThrows(IllegalArgumentException.class, () -> tadoku.upsert("Not OK", request("文学", 3, "本文。", "plain"), now));
        assertThrows(IllegalArgumentException.class, () -> tadoku.upsert("x-" + tag,
                new TadokuUpsertRequest("題", "文学", 3, "本文。", null, "示例", null, "cover", null, null), now));
    }

    @Test
    @DisplayName("按级别、题材、稍后读筛；读过、存过跟着每个人走")
    void filtersAndPerUserState() {
        TadokuArticle news = upsert("news", "ニュース" + tag, 4, "桜が咲いた。", "plain");
        TadokuArticle novel = upsert("novel", "文学" + tag, 2, "ある日の事でございます。", "plain");
        long other = createUser();

        List<TadokuViews.Card> byKind = tadoku.page(reader, null, "文学" + tag, false, 0).items();
        assertEquals(List.of(novel.getId()), byKind.stream().map(TadokuViews.Card::id).toList());
        assertTrue(tadoku.page(reader, 4, "文学" + tag, false, 0).items().isEmpty());

        tadoku.markRead(reader, news.getId(), now);
        tadoku.setSaved(reader, novel.getId(), true, now);

        TadokuViews.Page mine = tadoku.page(reader, null, null, true, 0);
        assertEquals(List.of(novel.getId()), mine.items().stream().map(TadokuViews.Card::id).toList());
        assertEquals(1, mine.savedCount());
        assertTrue(tadoku.find(reader, news.getId()).read());
        assertFalse(tadoku.find(other, news.getId()).read());
        assertTrue(tadoku.page(reader, null, null, false, 0).kinds().contains("文学" + tag));

        // 拿出稍后读、又没读过：这一行没用了，删掉
        tadoku.setSaved(reader, novel.getId(), false, now);
        assertEquals(0, jdbc.queryForObject(
                "SELECT count(*) FROM tadoku_state WHERE user_id = ? AND article_id = ?",
                Integer.class, reader, novel.getId()));
    }

    @Test
    @DisplayName("复制到我的阅读：标题、正文、原文链接都带过去")
    void copiesIntoReading() {
        TadokuArticle a = upsert("copy", "随筆", 3, "雨の日は本屋に行きたくなる。", "plain");

        Long copied = tadoku.copyToReading(reader, a.getId()).articleId();

        assertEquals(a.getBody(), jdbc.queryForObject("SELECT body FROM article WHERE id = ?", String.class, copied));
        assertEquals("https://example.com/" + tag,
                jdbc.queryForObject("SELECT source_url FROM article WHERE id = ?", String.class, copied));
    }

    @Test
    @DisplayName("没有这篇：读、存、复制都是找不到")
    void unknownArticle() {
        assertThrows(TadokuNotFoundException.class, () -> tadoku.find(reader, -1L));
        assertThrows(TadokuNotFoundException.class, () -> tadoku.markRead(reader, -1L, now));
        assertThrows(TadokuNotFoundException.class, () -> tadoku.setSaved(reader, -1L, true, now));
    }

    @Test
    @DisplayName("摘要按不带注音的字数截，不会截在注音中间，能在句号上收尾")
    void excerptRespectsRuby() {
        String body = "漢字[かんじ]".repeat(100) + "。";
        String excerpt = TadokuService.excerpt(body);
        assertTrue(excerpt.endsWith("]…"), excerpt);
        assertEquals(TadokuService.EXCERPT, TadokuService.plain(excerpt).length() - 1);

        String sentences = "あ".repeat(120) + "。" + "い".repeat(100);
        assertEquals("あ".repeat(120) + "。", TadokuService.excerpt(sentences));
        assertEquals("短い。", TadokuService.excerpt(" 短い。 "));

        // 章节号的短行不要、段首空格去掉、段落接成一段
        assertEquals("ある日の事でございます。御釈迦様[おしゃかさま]は歩いていました。",
                TadokuService.excerpt("一\n\n　ある日の事でございます。\n　御釈迦様[おしゃかさま]は歩いていました。"));
    }

    private TadokuArticle upsert(String name, String kind, int level, String body, String style) {
        String slug = name + "-" + tag;
        slugs.add(slug);
        return tadoku.upsert(slug, request(kind, level, body, style), now);
    }

    private TadokuUpsertRequest request(String kind, int level, String body, String style) {
        boolean cover = "cover".equals(style);
        return new TadokuUpsertRequest("題", kind, level, body, null, "示例", "https://example.com/" + tag, style,
                cover ? "kin" : null, cover ? "猫" : null);
    }

    private long createUser() {
        long id = jdbc.queryForObject(
                "INSERT INTO app_user (username, password_hash) VALUES (?, 'x') RETURNING id",
                Long.class, "it_" + random());
        users.add(id);
        return id;
    }

    private static String random() {
        return HexFormat.of().toHexDigits(ThreadLocalRandom.current().nextInt());
    }
}

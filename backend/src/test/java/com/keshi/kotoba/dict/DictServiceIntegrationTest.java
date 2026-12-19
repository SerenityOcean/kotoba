package com.keshi.kotoba.dict;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 查词连真库（先 docker compose up）。只插 test/resources/dict 里那几条（序号 90 亿开头），
 * 测完删掉，不清表：本机导好的真词库不受影响。
 */
@SpringBootTest
class DictServiceIntegrationTest {

    @Autowired
    private DictService dict;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private TransactionTemplate tx;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private ConfigurableApplicationContext context;

    @BeforeEach
    void insertSamples() throws Exception {
        cleanUp();
        Path dir = Path.of(getClass().getResource("/dict/n5.csv").toURI()).getParent();
        DictImport data = DictImportRunner.read(dir, json);
        new DictImportRunner(jdbc, tx, json, context, dir.toString(), false)
                .insert(new ArrayList<>(data.words().values()));
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("delete from dict_word where id >= 9000000000");
    }

    private Optional<DictViews.Hit> hit(List<DictViews.Hit> hits, String id) {
        return hits.stream().filter(h -> h.entry().id().equals(id)).findFirst();
    }

    @Test
    @DisplayName("写法、读音原样对上 100 分；通常写假名的词用汉字也查得到")
    void exact() {
        DictViews.Hit hit = hit(dict.search("可愛い", List.of("可愛い"), List.of()), "j9000000001").orElseThrow();
        assertEquals(100, hit.score());
        assertEquals("かわいい", hit.entry().headword());
        assertEquals(List.of("可爱，讨人喜欢"), hit.entry().senses());
        assertEquals(5, hit.entry().level());
    }

    @Test
    @DisplayName("前端倒推出来的原形对上 92 分，带着是哪一形")
    void inflected() {
        List<DictViews.Hit> hits = dict.search("始めます", List.of("始めます"),
                List.of(new DictService.Inflected("始める", "ます形"), new DictService.Inflected("始めまする", "x")));
        DictViews.Hit hit = hit(hits, "j9000000002").orElseThrow();
        assertEquals(92, hit.score());
        assertEquals("ます形", hit.via());
    }

    @Test
    @DisplayName("前缀：打一半的读音也出来")
    void prefix() {
        assertEquals(72, hit(dict.search("べんきょ", List.of("べんきょ"), List.of()), "j9000000003")
                .orElseThrow().score());
    }

    @Test
    @DisplayName("中文意思反查：可爱、可爱的、讨人喜欢都找到かわいい；英文整词也行")
    void byMeaning() {
        // 62 起，按考纲、常用、第一义项加分（N5 +4、常用 +2、第一义项 +3）
        assertEquals(62 + 4 + 2 + 3,
                hit(dict.search("可爱", List.of("可爱"), List.of()), "j9000000001").orElseThrow().score());
        assertTrue(hit(dict.search("可爱的", List.of("可爱的"), List.of()), "j9000000001").isPresent());
        assertTrue(hit(dict.search("讨人", List.of("讨人"), List.of()), "j9000000001").isPresent());
        assertTrue(hit(dict.search("meet", List.of("meet"), List.of()), "j9000000004").isPresent());
    }

    @Test
    @DisplayName("打简体也查得到：勉强 → 勉強（96 分，注明是简体写法）")
    void simplified() {
        DictViews.Hit hit = hit(dict.search("勉强", List.of("勉强"), List.of()), "j9000000003").orElseThrow();
        assertEquals(96, hit.score());
        assertEquals("中文简体写法", hit.via());
    }

    @Test
    @DisplayName("按 id 取一条；格式不对、不存在的取不到")
    void find() {
        DictViews.Word word = dict.find("j9000000002").orElseThrow();
        assertEquals("始める", word.headword());
        assertEquals("v1", word.conjugation());
        assertEquals("来月[らいげつ]から日本語[にほんご]の勉強[べんきょう]を始[はじ]めます。",
                word.examples().getFirst().ja());
        assertTrue(dict.find("j1").isEmpty() || !dict.find("j1").get().headword().isEmpty());
        assertTrue(dict.find("hajimeru").isEmpty());
        assertTrue(dict.find("j8999999999999").isEmpty());
    }

    @Test
    @DisplayName("LIKE 的通配符当普通字查，不会一把全拉出来")
    void likeEscaped() {
        assertTrue(dict.search("%", List.of("%"), List.of()).isEmpty());
    }

    @Test
    @DisplayName("加分：N5 常用词、第一义项对上的排前面；整个对上的加分够不着上一档")
    void relevance() {
        DictViews.Word kawaii = word(5, true, List.of("心爱的，心疼的", "可爱的，动人的"));
        DictViews.Word aikyou = word(1, true, List.of("可爱；好感，亲切"));
        DictViews.Word rare = word(null, false, List.of("可爱"));
        var terms = java.util.Set.of("可爱", "可爱的");

        assertEquals(4 + 2 + 2, DictService.relevance(kawaii, terms, true));
        assertEquals(0 + 2 + 3, DictService.relevance(aikyou, terms, true));
        assertEquals(3, DictService.relevance(rare, terms, true));
        assertEquals(4 + 2, DictService.relevance(kawaii, terms, false));
        assertTrue(62 + DictService.relevance(word(5, true, List.of("可爱")), terms, true) < 72);
    }

    private static DictViews.Word word(Integer level, boolean common, List<String> senses) {
        return new DictViews.Word("word", "j1", "x", "x", null, null, null, level, senses, List.of(),
                List.of(), List.of(), common, "jmdict");
    }

    @Test
    @DisplayName("真词库（本机导过才跑）：常用词按中文意思查排第一，同形同义的不重复")
    void realDictionaryRanking() {
        Long words = jdbc.queryForObject("select count(*) from dict_word where id < 9000000000", Long.class);
        org.junit.jupiter.api.Assumptions.assumeTrue(words != null && words > 100_000, "本机没导真词库");

        assertEquals("かわいい", first("可爱"));
        assertEquals("かわいい", first("可爱的"));
        assertEquals("食べる", first("吃"));
        assertEquals("学校", first("学校"));
        assertEquals("電車", first("电车"));
        assertEquals("経済", first("经济"));
        assertEquals("図書館", first("图书馆"));
        assertEquals("こんにちは", first("你好"));
        assertEquals("友達", first("朋友"));
        assertEquals("食べる", first("eat"));
        // 日语的「便宜」是方便的意思，原样对上排第一；中文的便宜（安い）紧跟着
        assertTrue(dict.search("便宜", List.of("便宜"), List.of()).stream().limit(3)
                .anyMatch(h -> h.entry().headword().equals("安い")));

        List<DictViews.Hit> sweet = dict.search("甜蜜", List.of("甜蜜"), List.of());
        assertEquals(sweet.stream().map(h -> h.entry().headword() + "|" + h.entry().reading() + "|"
                + h.entry().senses()).distinct().count(), sweet.size());
    }

    private String first(String query) {
        return dict.search(query, List.of(query), List.of()).getFirst().entry().headword();
    }
}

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
        assertEquals(62, hit(dict.search("可爱", List.of("可爱"), List.of()), "j9000000001").orElseThrow().score());
        assertTrue(hit(dict.search("可爱的", List.of("可爱的"), List.of()), "j9000000001").isPresent());
        assertTrue(hit(dict.search("讨人", List.of("讨人"), List.of()), "j9000000001").isPresent());
        assertTrue(hit(dict.search("meet", List.of("meet"), List.of()), "j9000000004").isPresent());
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
}

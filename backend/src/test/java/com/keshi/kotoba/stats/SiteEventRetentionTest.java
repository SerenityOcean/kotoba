package com.keshi.kotoba.stats;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.HexFormat;
import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 访问统计的明细按期清掉。连真库（先 docker compose up）。
 * 只动 2000 年以前的行：别的测试（SiteStatsIntegrationTest 用 2001 年）碰不到这一段。
 */
@SpringBootTest
class SiteEventRetentionTest {

    @Autowired
    private SiteEventRetention retention;

    @Autowired
    private JdbcTemplate jdbc;

    private String tag;

    @BeforeEach
    void setUp() {
        tag = "it-" + HexFormat.of().toHexDigits(ThreadLocalRandom.current().nextInt());
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM site_event WHERE visitor LIKE ?", tag + "%");
    }

    @Test
    @DisplayName("截止时间以前的删掉，以后的留着")
    void purgesOnlyOldEvents() {
        insert("1998-03-01T00:00:00Z");
        insert("1999-12-31T23:59:59Z");
        insert("2000-01-01T00:00:00Z");

        retention.purgeBefore(Instant.parse("2000-01-01T00:00:00Z"));

        Integer left = jdbc.queryForObject("SELECT count(*) FROM site_event WHERE visitor LIKE ?",
                Integer.class, tag + "%");
        assertEquals(1, left);
    }

    private void insert(String at) {
        jdbc.update("INSERT INTO site_event (at, name, path, visitor) VALUES (?, 'pageview', '/', ?)",
                Timestamp.from(Instant.parse(at)), tag + "-visitor");
    }
}

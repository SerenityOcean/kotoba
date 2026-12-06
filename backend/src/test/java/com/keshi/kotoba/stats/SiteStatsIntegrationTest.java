package com.keshi.kotoba.stats;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 访问统计：记事件、按天汇总、谁能调。连真库（先 docker compose up）。
 *
 * <p>事件表是大家共用的，所以汇总的测试都放在 2001 年 —— 那段时间里只有这里写进去的行。
 */
@SpringBootTest
@AutoConfigureMockMvc
class SiteStatsIntegrationTest {

    private static final String CHROME = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/140 Safari/537.36";
    private static final String IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0) AppleWebKit/605 Mobile/15E148 Safari/604";
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");

    @Autowired
    private SiteStatsService stats;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private MockMvc mvc;

    private String tag;
    private Long userId;

    @BeforeEach
    void setUp() {
        tag = "it-" + HexFormat.of().toHexDigits(ThreadLocalRandom.current().nextInt());
    }

    @AfterEach
    void cleanUp() {
        jdbc.update("DELETE FROM site_event WHERE visitor LIKE ?", tag + "%");
        if (userId != null) {
            jdbc.update("DELETE FROM app_user WHERE id = ?", userId);
        }
    }

    @Test
    @DisplayName("路径去掉查询串，数字段换成 :id；不是站内路径的不要")
    void normalizesPaths() {
        assertEquals("/", SiteStatsService.normalizePath("/"));
        assertEquals("/reading/:id", SiteStatsService.normalizePath("/reading/12"));
        assertEquals("/reading/:id/edit", SiteStatsService.normalizePath("/reading/12/edit/"));
        assertEquals("/essay/first-year", SiteStatsService.normalizePath("/essay/first-year#top"));
        assertEquals("/reset-password", SiteStatsService.normalizePath("/reset-password?token=secret"));
        assertNull(SiteStatsService.normalizePath("https://example.com/"));
        assertNull(SiteStatsService.normalizePath("//example.com/"));
        assertNull(SiteStatsService.normalizePath("/" + "a".repeat(300)));
        assertNull(SiteStatsService.normalizePath(null));
    }

    @Test
    @DisplayName("不认识的事件、爬虫、形状不对的访客号都不记")
    void dropsWhatItDoesNotTrust() {
        Instant now = Instant.parse("2001-03-01T04:00:00Z");
        assertFalse(stats.record(new TrackRequest("drop_table", "/", tag + "-a", null), null, false, CHROME, now));
        assertFalse(stats.record(new TrackRequest("pageview", "/", tag + "-a", null), null, false,
                "Mozilla/5.0 (compatible; Googlebot/2.1)", now));
        assertFalse(stats.record(new TrackRequest("pageview", "/", tag + "-a", null), null, false, null, now));
        assertFalse(stats.record(new TrackRequest("pageview", "/", "x y", null), null, false, CHROME, now));
        assertFalse(stats.record(new TrackRequest("pageview", "nowhere", tag + "-a", null), null, false, CHROME, now));
        assertFalse(stats.record(null, null, false, CHROME, now));
        assertEquals(0, count());

        assertTrue(stats.record(new TrackRequest("pageview", "/", tag + "-a", null), null, false, CHROME, now));
        assertEquals(1, count());
    }

    @Test
    @DisplayName("来源只留域名，站内跳转不记")
    void keepsOnlyExternalReferrerHost() {
        assertEquals("xiaohongshu.com", stats.externalHost("https://www.xiaohongshu.com/explore/abc?x=1"));
        assertNull(stats.externalHost("http://localhost:5173/reading"));
        assertNull(stats.externalHost("not a url"));
        assertNull(stats.externalHost(""));
    }

    @Test
    @DisplayName("按查的人的时区分天；人数去重，漏斗按人算")
    void summarizesByDay() {
        userId = jdbc.queryForObject(
                "INSERT INTO app_user (username, password_hash, created_at) VALUES (?, 'NOT_SET', ?) RETURNING id",
                Long.class, tag, Timestamp.from(Instant.parse("2001-03-02T03:00:00Z")));

        // 3 月 1 日（上海）：a 看了展示页两次、进了体验账号；b 用手机从小红书来，只看了展示页
        Instant day1 = Instant.parse("2001-03-01T04:00:00Z");
        visit("pageview", "/", "a", null, false, CHROME, day1, "https://github.com/keshi");
        visit("pageview", "/", "a", null, false, CHROME, day1.plusSeconds(60), null);
        visit("demo_enter", "/", "a", null, false, CHROME, day1.plusSeconds(90), null);
        visit("pageview", "/reading/12", "a", userId, true, CHROME, day1.plusSeconds(120), null);
        visit("pageview", "/", "b", null, false, IPHONE, day1.plusSeconds(200), "https://www.xiaohongshu.com/x");
        // UTC 还是 3 月 1 日 17 点，上海已经是 3 月 2 日：a 注册了，登录着看首页、拆了一句
        Instant day2 = Instant.parse("2001-03-01T17:00:00Z");
        visit("signup", "/login", "a", userId, false, CHROME, day2, null);
        visit("pageview", "/", "a", userId, false, CHROME, day2.plusSeconds(5), null);
        visit("analyze", "/reading/37", "a", userId, false, CHROME, day2.plusSeconds(60), null);

        SiteStats s = stats.summary(3, SHANGHAI, Instant.parse("2001-03-03T02:00:00Z"));

        assertEquals(List.of(
                new SiteStats.Day(LocalDate.of(2001, 3, 1), 2, 4, 0),
                new SiteStats.Day(LocalDate.of(2001, 3, 2), 1, 1, 1),
                new SiteStats.Day(LocalDate.of(2001, 3, 3), 0, 0, 0)), s.days());
        assertEquals(2, s.visitors());
        assertEquals(5, s.pageviews());
        assertEquals(1, s.mobile());
        // 体验账号那次不算「用起来的人」
        assertEquals(1, s.members());
        assertEquals(1, s.signups());
        assertEquals(new SiteStats.Funnel(2, 1, 1), s.funnel());
        assertEquals(List.of(
                new SiteStats.Page("/ 展示页", 3, 2),
                new SiteStats.Page("/ 首页", 1, 1),
                new SiteStats.Page("/reading/:id", 1, 1)), s.pages());
        assertEquals(List.of(
                new SiteStats.Referrer("github.com", 1),
                new SiteStats.Referrer("xiaohongshu.com", 1)), s.referrers());
        assertEquals(List.of(
                new SiteStats.Action("analyze", 1, 1),
                new SiteStats.Action("demo_enter", 1, 1),
                new SiteStats.Action("signup", 1, 1)), s.actions());

        assertThrows(IllegalArgumentException.class, () -> stats.summary(0, SHANGHAI, day1));
    }

    @Test
    @DisplayName("没登录也能报事件；汇总没登录看不了")
    void anyoneTracksOnlyOwnerReads() throws Exception {
        mvc.perform(post("/api/track").with(csrf())
                        .header("User-Agent", CHROME)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"pageview\",\"path\":\"/\",\"visitor\":\"" + tag + "-web\"}"))
                .andExpect(status().isNoContent());
        assertEquals(1, count());

        // 不合规的也是 204，只是不记
        mvc.perform(post("/api/track").with(csrf())
                        .header("User-Agent", CHROME)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"nope\",\"path\":\"/\",\"visitor\":\"" + tag + "-web\"}"))
                .andExpect(status().isNoContent());
        assertEquals(1, count());

        mvc.perform(get("/api/site-stats").param("tz", "Asia/Shanghai"))
                .andExpect(status().isUnauthorized());
    }

    private void visit(String name, String path, String who, Long user, boolean demo,
                       String userAgent, Instant at, String referrer) {
        assertTrue(stats.record(new TrackRequest(name, path, tag + "-" + who, referrer), user, demo, userAgent, at));
    }

    private int count() {
        return jdbc.queryForObject("SELECT count(*) FROM site_event WHERE visitor LIKE ?", Integer.class, tag + "%");
    }
}

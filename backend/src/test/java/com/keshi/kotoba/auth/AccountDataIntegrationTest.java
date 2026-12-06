package com.keshi.kotoba.auth;

import com.jayway.jsonpath.JsonPath;
import com.keshi.kotoba.self.SelfOwner;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 导出我的数据、注销账号。走真的 Spring Security、Spring Session JDBC 和本地 Postgres
 * （先 docker compose up），和 {@link AuthFlowIntegrationTest} 一样用 {@link Browser} 扮浏览器。
 */
@SpringBootTest
@AutoConfigureMockMvc
class AccountDataIntegrationTest {

    private static final String PASSWORD = "correct-horse-1";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private AuthService authService;

    @Autowired
    private AccountService accountService;

    @Autowired
    private AccountDataService accountDataService;

    private String username;
    private String ip;

    @BeforeEach
    void setUp() {
        username = "it_" + HexFormat.of().toHexDigits(ThreadLocalRandom.current().nextInt());
        ip = "10.%d.%d.%d".formatted(rnd(), rnd(), rnd());
    }

    @AfterEach
    void cleanUp() {
        // 注销失败的用例里号还在：按注销的顺序手动清
        Long id = userId();
        if (id != null) {
            jdbc.update("DELETE FROM spring_session WHERE principal_name = ?", username);
            accountDataService.delete(id);
        }
    }

    @Test
    @DisplayName("导出：卡片连同复习进度、文章、目标、复习记录都在 JSON 里，下载成文件")
    void exportsEverything() throws Exception {
        Browser browser = registered();
        long cardId = seed(browser);
        browser.send(post("/api/cards/" + cardId + "/review").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"rating\":\"GOOD\"}"))
                .andExpect(status().isOk());

        String body = browser.send(get("/api/account/export"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("attachment")))
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertEquals(AccountExport.FORMAT, JsonPath.read(body, "$.format"));
        assertEquals(username, JsonPath.read(body, "$.account.username"));
        assertEquals(List.of("勉強[べんきょう]"), JsonPath.read(body, "$.decks[*].cards[*].front"), body);
        assertEquals(List.of(1), JsonPath.read(body, "$.decks[*].cards[*].repetitions"), body);
        assertEquals("雨の日", JsonPath.read(body, "$.articles[0].title"));
        assertEquals("N3 合格", JsonPath.read(body, "$.goal.title"));
        assertEquals("GOOD", JsonPath.read(body, "$.reviews[0].rating"));
        assertEquals("勉強[べんきょう]", JsonPath.read(body, "$.reviews[0].front"));
    }

    @Test
    @DisplayName("卡片的 TSV：带 Anki 认的文件头，有换行的背面包一层引号")
    void exportsCardsForAnki() throws Exception {
        Browser browser = registered();
        seed(browser);

        String tsv = browser.send(get("/api/account/export/cards"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(tsv.startsWith("#separator:tab\n"), tsv);
        assertTrue(tsv.contains("#deck column:4\n"), tsv);
        assertTrue(tsv.contains("勉強[べんきょう]\t\"べんきょう\n学习\"\tべんきょう\tit 导出\n"), tsv);
    }

    @Test
    @DisplayName("TSV 的字段：普通的原样，有 Tab、换行、引号的包引号，引号写两遍")
    void quotesTsvFields() {
        assertEquals("", AccountDataService.tsvField(null));
        assertEquals("勉強", AccountDataService.tsvField("勉強"));
        assertEquals("\"a\tb\"", AccountDataService.tsvField("a\tb"));
        assertEquals("\"say \"\"hi\"\"\"", AccountDataService.tsvField("say \"hi\""));
    }

    @Test
    @DisplayName("注销：密码不对 400、什么也不删；对了号和数据全没了，所有设备一起下线")
    void deletesAccount() throws Exception {
        Browser laptop = registered();
        seed(laptop);
        Browser phone = new Browser();
        phone.send(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(credentials(PASSWORD)))
                .andExpect(status().isOk());
        Long id = userId();

        laptop.send(post("/api/account/delete").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"wrong-password\"}"))
                .andExpect(status().isBadRequest());
        assertEquals(1, count("SELECT count(*) FROM card WHERE owner_id = ?", id));

        laptop.send(post("/api/account/delete").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isNoContent());

        laptop.send(get("/api/auth/me")).andExpect(status().isUnauthorized());
        phone.send(get("/api/auth/me")).andExpect(status().isUnauthorized());
        assertEquals(0, count("SELECT count(*) FROM app_user WHERE id = ?", id));
        for (String table : List.of("card", "deck", "article", "goal", "exam", "folder")) {
            assertEquals(0, count("SELECT count(*) FROM " + table + " WHERE owner_id = ?", id), table);
        }
        for (String table : List.of("review_log", "user_card_state", "study_settings")) {
            assertEquals(0, count("SELECT count(*) FROM " + table + " WHERE user_id = ?", id), table);
        }
        assertEquals(0, count("SELECT count(*) FROM spring_session WHERE principal_name = ?", username));

        new Browser().send(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(credentials(PASSWORD)))
                .andExpect(status().isUnauthorized());
    }

    /*
     * 下面两个不走 MockMvc 的 with(authentication(...)).with(csrf())：csrf() 会把共用的 Spring 上下文里
     * CsrfFilter 的令牌仓库换成存在会话里的那种，之后别的测试类拿不到 XSRF-TOKEN cookie，写请求全成 403。
     * 没有密码的号也没法用 Browser 登进来（只能走 GitHub），所以直接调服务和 controller。
     */

    @Test
    @DisplayName("没有密码的号（GitHub 建的）手打用户名确认，打错了不删")
    void passwordlessAccountConfirmsByUsername() {
        AppUser user = authService.registerWithoutPassword(username);
        username = user.getUsername();

        assertThrows(IllegalArgumentException.class,
                () -> accountService.confirmDeletion(user.getId(), null, "someone-else"));
        assertThrows(IllegalArgumentException.class,
                () -> accountService.confirmDeletion(user.getId(), null, null));
        accountService.confirmDeletion(user.getId(), null, username.toUpperCase());

        accountDataService.delete(user.getId());
        assertEquals(0, count("SELECT count(*) FROM app_user WHERE id = ?", user.getId()));
    }

    @Test
    @DisplayName("站长的号不能在这里注销：先认是不是站长，别的什么都不碰")
    void ownerCannotDeleteHere() {
        AccountController controller = new AccountController(
                null, null, null, null, null, new SelfOwner("it_owner"), null);
        assertThrows(AccountConflictException.class, () -> controller.deleteAccount(
                AppUserPrincipal.forSession(-1L, "it_owner"),
                new AccountController.DeleteAccountRequest("whatever", null), null));
    }

    // ---- 准备 -----------------------------------------------------------------

    private Browser registered() throws Exception {
        Browser browser = new Browser();
        browser.send(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(credentials(PASSWORD)))
                .andExpect(status().isCreated());
        return browser;
    }

    /** 一个包、一张卡、一篇文章、一个目标。返回卡片 id */
    private long seed(Browser browser) throws Exception {
        String deck = browser.send(post("/api/decks").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"it 导出\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        long deckId = ((Number) JsonPath.read(deck, "$.id")).longValue();

        String card = browser.send(post("/api/cards?deckId=" + deckId).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"front\":\"勉強[べんきょう]\",\"back\":\"べんきょう\\n学习\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        browser.send(post("/api/articles").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"雨の日\",\"body\":\"雨[あめ]が降[ふ]っています。\"}"))
                .andExpect(status().isCreated());
        browser.send(put("/api/goal").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"N3 合格\",\"targetDate\":\"" + LocalDate.now().plusMonths(6) + "\"}"))
                .andExpect(status().isOk());
        return ((Number) JsonPath.read(card, "$.id")).longValue();
    }

    private Long userId() {
        return jdbc.query("SELECT id FROM app_user WHERE username = ?", (rs, i) -> rs.getLong("id"), username)
                .stream().findFirst().orElse(null);
    }

    private int count(String sql, Object arg) {
        Integer n = jdbc.queryForObject(sql, Integer.class, arg);
        return n == null ? 0 : n;
    }

    private String credentials(String password) {
        return "{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}";
    }

    private static int rnd() {
        return ThreadLocalRandom.current().nextInt(1, 255);
    }

    /** 记 cookie 的"浏览器"，和 AuthFlowIntegrationTest 里那个一样。 */
    private final class Browser {
        private String session;
        private String xsrf;

        Browser() throws Exception {
            send(get("/api/auth/features"));
        }

        ResultActions send(MockHttpServletRequestBuilder request) throws Exception {
            request.with(r -> {
                r.setRemoteAddr(ip);
                return r;
            });
            if (session != null) {
                request.cookie(new Cookie("SESSION", session));
            }
            if (xsrf != null) {
                request.cookie(new Cookie("XSRF-TOKEN", xsrf)).header("X-XSRF-TOKEN", xsrf);
            }
            ResultActions result = mvc.perform(request);
            remember(result.andReturn().getResponse());
            return result;
        }

        private void remember(MockHttpServletResponse response) {
            Cookie s = response.getCookie("SESSION");
            if (s != null) {
                session = s.getMaxAge() == 0 ? null : s.getValue();
            }
            Cookie x = response.getCookie("XSRF-TOKEN");
            if (x != null) {
                xsrf = x.getMaxAge() == 0 ? null : x.getValue();
            }
        }
    }
}

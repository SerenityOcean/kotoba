package com.keshi.kotoba.dict;

import com.keshi.kotoba.analyze.AnalysisEngine;
import com.keshi.kotoba.analyze.AnalysisUnavailableException;
import com.keshi.kotoba.analyze.AnalyzeLimitException;
import com.keshi.kotoba.analyze.AnalyzeQuota;
import com.keshi.kotoba.analyze.StubEngine;
import com.keshi.kotoba.auth.AppUserPrincipal;
import com.keshi.kotoba.auth.DemoAccount;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 中文句子译成日语：用一个一截一截吐字的假模型测流、注音、缓存和配额 */
class TranslateServiceTest {

    private static final AppUserPrincipal USER = new AppUserPrincipal(1L, "reader", null);
    private final ObjectMapper json = new ObjectMapper();

    /** 一截一截往外给的假引擎，记着被调了几次、收到的提示词 */
    private static final class Pieces extends StubEngine {
        private final String[] pieces;
        String prompt;

        Pieces(String... pieces) {
            this.pieces = pieces;
        }

        @Override
        public void stream(String systemPrompt, String text, Consumer<String> onText) {
            calls++;
            prompt = systemPrompt;
            lastText = text;
            for (String piece : pieces) {
                onText.accept(piece);
            }
        }
    }

    private static TranslateService service(AnalysisEngine engine) {
        return new TranslateService(StubEngine.provide(engine));
    }

    @Test
    @DisplayName("译文一截一截交出去，写完注上读音、切成词；再查同一句不再调模型")
    void streamsAnnotatesAndCaches() {
        Pieces engine = new Pieces("来月から", "日本語を", "勉強します。");
        TranslateService translator = service(engine);
        List<String> seen = new ArrayList<>();

        TranslateService.Translation result = translator.translate("  我下个月开始学日语。 ", seen::add);

        assertEquals(List.of("来月から", "日本語を", "勉強します。"), seen);
        assertEquals("我下个月开始学日语。", engine.lastText);
        assertEquals(TranslateService.PROMPT, engine.prompt);
        assertEquals("来月から日本語を勉強します。", result.ja());
        assertTrue(result.annotated().contains("勉強[べんきょう]"), result.annotated());
        assertTrue(result.words().stream().anyMatch(w -> w.baseForm().equals("勉強")), result.words().toString());

        assertEquals(result, translator.cached("我下个月开始学日语。"));
        translator.translate("我下个月开始学日语。", seen::add);
        assertEquals(1, engine.calls);
    }

    @Test
    @DisplayName("模型给整句套了引号就去掉")
    void stripsWrappingQuotes() {
        assertEquals("こんにちは", TranslateService.clean("「こんにちは」\n"));
        assertEquals("「はい」と言った", TranslateService.clean("「はい」と言った"));
    }

    @Test
    @DisplayName("空的、太长的不翻；没配模型抛 AnalysisUnavailableException")
    void rejectsBadInputAndMissingEngine() {
        TranslateService translator = service(new Pieces("x"));
        assertThrows(IllegalArgumentException.class, () -> translator.translate("  ", s -> { }));
        assertThrows(IllegalArgumentException.class, () -> translator.translate("长".repeat(301), s -> { }));
        assertThrows(AnalysisUnavailableException.class, () -> service(null).requireEngine());
    }

    private DictController controller(TranslateService translator, AnalyzeQuota quota) {
        return new DictController(null, translator, quota, new DemoAccount(""), json);
    }

    @Test
    @DisplayName("接口：一截一条 delta，最后 done 带整理好的结果；译过的不扣配额")
    void endpointStreamsAndSkipsQuotaWhenCached() throws Exception {
        Pieces engine = new Pieces("你好\"", "です");
        TranslateService translator = service(engine);
        // 每人每分钟只给 1 次：第二次没走缓存的话会抛 AnalyzeLimitException
        AnalyzeQuota quota = new AnalyzeQuota(Clock.systemUTC(), 1, 300, 2000, 20);
        DictController controller = controller(translator, quota);

        MockHttpServletResponse first = new MockHttpServletResponse();
        controller.translate(USER, new DictController.TranslateRequest("你好"), first);
        String body = first.getContentAsString(StandardCharsets.UTF_8);
        assertEquals("text/event-stream;charset=UTF-8", first.getContentType());
        assertTrue(body.startsWith(
                "event: delta\ndata: \"你好\\\"\"\n\nevent: delta\ndata: \"です\"\n\nevent: done\ndata: "), body);
        JsonNode done = json.readTree(body.substring(body.indexOf("event: done\ndata: ") + 18).strip());
        assertEquals("你好\"です", done.path("ja").asString());

        MockHttpServletResponse second = new MockHttpServletResponse();
        controller.translate(USER, new DictController.TranslateRequest("你好"), second);
        assertTrue(second.getContentAsString(StandardCharsets.UTF_8).startsWith("event: done\n"));
        assertEquals(1, engine.calls);

        assertThrows(AnalyzeLimitException.class, () -> controller.translate(
                USER, new DictController.TranslateRequest("别的句子"), new MockHttpServletResponse()));
        assertNull(translator.cached("别的句子"));
    }
}

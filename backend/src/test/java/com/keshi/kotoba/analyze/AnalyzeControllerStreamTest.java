package com.keshi.kotoba.analyze;

import com.keshi.kotoba.auth.AppUserPrincipal;
import com.keshi.kotoba.auth.DemoAccount;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** 提问的流式接口往外写的是什么：前端按这个格式一行行读 */
class AnalyzeControllerStreamTest {

    private static final AppUserPrincipal USER = new AppUserPrincipal(1L, "reader", null);
    private static final AskRequest REQUEST = new AskRequest("変えられる", "什么意思？", null, null);

    private static AnalyzeController controller(AnalysisEngine engine) {
        var engines = StubEngine.provide(engine);
        return new AnalyzeController(new AnalyzeService(engines), new ReadingAssistService(engines),
                new AnalyzeQuota(Clock.systemUTC(), 30, 300, 2000, 20), new DemoAccount(""), new ObjectMapper());
    }

    /** 一截一截往外给的假引擎 */
    private static AnalysisEngine pieces(String... pieces) {
        return new StubEngine() {
            @Override
            public void stream(String systemPrompt, String text, Consumer<String> onText) {
                for (String piece : pieces) {
                    onText.accept(piece);
                }
            }
        };
    }

    @Test
    @DisplayName("回答一截一条 delta，最后一条 done；换行和引号包在 JSON 字符串里")
    void writesDeltasThenDone() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        controller(pieces("是\"可能形\"。\n", "不是被动。")).askStream(USER, REQUEST, response);

        assertEquals("text/event-stream;charset=UTF-8", response.getContentType());
        assertEquals("no", response.getHeader("X-Accel-Buffering"));
        assertEquals("""
                event: delta
                data: "是\\"可能形\\"。\\n"

                event: delta
                data: "不是被动。"

                event: done
                data: ""

                """, response.getContentAsString(StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("写到一半上游出错：已经写出去的留着，后面跟一条 error")
    void upstreamFailureMidwayBecomesErrorEvent() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        AnalysisEngine failing = new StubEngine() {
            @Override
            public void stream(String systemPrompt, String text, Consumer<String> onText) {
                onText.accept("是");
                throw new AnalysisFailedException("模型服务报错：超时", null);
            }
        };

        controller(failing).askStream(USER, REQUEST, response);

        assertEquals("""
                event: delta
                data: "是"

                event: error
                data: "模型服务报错：超时"

                """, response.getContentAsString(StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("没配 key：还没开始写就拒掉，照常回 503 而不是一条流")
    void withoutEngineFailsBeforeStreaming() {
        MockHttpServletResponse response = new MockHttpServletResponse();

        assertThrows(AnalysisUnavailableException.class,
                () -> controller(null).askStream(USER, REQUEST, response));
        assertEquals(null, response.getContentType());
    }
}

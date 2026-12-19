package com.keshi.kotoba.dict;

import com.keshi.kotoba.analyze.AnalysisFailedException;
import com.keshi.kotoba.analyze.AnalysisUnavailableException;
import com.keshi.kotoba.analyze.AnalyzeLimitException;
import com.keshi.kotoba.analyze.AnalyzeQuota;
import com.keshi.kotoba.auth.AppUserPrincipal;
import com.keshi.kotoba.auth.DemoAccount;
import com.keshi.kotoba.web.ApiError;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.PrintWriter;
import java.util.ArrayList;
import java.util.List;

/** 辞書的词库。见 {@link DictService} */
@RestController
@RequestMapping("/api/dict")
public class DictController {

    /** 一次最多收这么多个写法：前端倒推三层，几十个就够了，再多就是乱发 */
    private static final int MAX_KEYS = 4;
    private static final int MAX_INFLECTED = 120;

    private final DictService dict;
    private final TranslateService translator;
    private final AnalyzeQuota quota;
    private final DemoAccount demo;
    private final ObjectMapper json;

    public DictController(DictService dict, TranslateService translator, AnalyzeQuota quota,
                          DemoAccount demo, ObjectMapper json) {
        this.dict = dict;
        this.translator = translator;
        this.quota = quota;
        this.demo = demo;
        this.json = json;
    }

    /**
     * @param q 原样的查询词（按意思反查用）
     * @param k 规范化过的查询词，打罗马字时还有转成的假名
     * @param d 倒推出来的原形，写成「原形|哪一形」
     */
    @GetMapping("/search")
    public List<DictViews.Hit> search(@RequestParam(defaultValue = "") String q,
                                      @RequestParam(name = "k", required = false) List<String> k,
                                      @RequestParam(name = "d", required = false) List<String> d) {
        List<String> keys = k == null ? List.of() : k.stream().limit(MAX_KEYS).toList();
        List<DictService.Inflected> inflected = new ArrayList<>();
        if (d != null) {
            for (String item : d.stream().limit(MAX_INFLECTED).toList()) {
                int bar = item.indexOf('|');
                if (bar > 0) inflected.add(new DictService.Inflected(item.substring(0, bar), item.substring(bar + 1)));
            }
        }
        return dict.search(q, keys, inflected);
    }

    @GetMapping("/words/{id}")
    public ResponseEntity<?> word(@PathVariable String id) {
        return dict.find(id).<ResponseEntity<?>>map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND).body(new ApiError("没有这个词条")));
    }

    @GetMapping("/summary")
    public DictViews.Summary summary() {
        return dict.summary();
    }

    public record TranslateRequest(String text) {
    }

    /**
     * 中文句子译成日语（见 {@link TranslateService}），边译边推（text/event-stream）：
     * 一截译文是一条 delta（data 是 JSON 字符串），写完是 done（data 是整理好的
     * {@link TranslateService.Translation}），中途出错是 error。句子放在 POST 的正文里，不进 URL 和访问日志。
     *
     * <p>译过的句子直接给 done，不扣配额；没译过的和 AI 拆解扣同一份配额。额度用完、没配模型
     * 在开始推之前查，照常回 429 / 503。页面换了句子会断开连接，这边写不出去就停，模型不再白写。
     */
    @PostMapping("/translate")
    public void translate(@AuthenticationPrincipal AppUserPrincipal user, @RequestBody TranslateRequest request,
                          HttpServletResponse response) throws IOException {
        String text = TranslateService.source(request.text());
        TranslateService.Translation cached = translator.cached(text);
        if (cached == null) {
            quota.acquire(user.id(), demo.is(user.username()));
            translator.requireEngine();
        }

        response.setContentType("text/event-stream;charset=UTF-8");
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-cache");
        // nginx 默认会攒够一缓冲区再往下发，那就不是流了
        response.setHeader("X-Accel-Buffering", "no");
        PrintWriter out = response.getWriter();
        try {
            TranslateService.Translation result = cached != null
                    ? cached
                    : translator.translate(text, piece -> send(out, "delta", json.writeValueAsString(piece)));
            send(out, "done", json.writeValueAsString(result));
        } catch (AnalysisFailedException e) {
            send(out, "error", json.writeValueAsString(e.getMessage()));
        } catch (ClientGoneException e) {
            // 页面换了句子、关掉了：不用再写了
        }
    }

    private static void send(PrintWriter out, String event, String data) {
        out.write("event: " + event + "\ndata: " + data + "\n\n");
        out.flush();
        // PrintWriter 不抛异常，对面断了只能这样问出来 —— 断了就别让模型接着白写
        if (out.checkError()) {
            throw new ClientGoneException();
        }
    }

    private static final class ClientGoneException extends RuntimeException {
    }

    @ExceptionHandler(AnalyzeLimitException.class)
    ResponseEntity<ApiError> onLimit(AnalyzeLimitException e) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(Math.max(1, e.getRetryAfter().toSeconds())))
                .body(new ApiError(e.getMessage()));
    }

    @ExceptionHandler(AnalysisUnavailableException.class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    ApiError onUnavailable(AnalysisUnavailableException e) {
        return new ApiError(e.getMessage());
    }

    @ExceptionHandler(AnalysisFailedException.class)
    @ResponseStatus(HttpStatus.BAD_GATEWAY)
    ApiError onFailed(AnalysisFailedException e) {
        return new ApiError(e.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    ApiError onBadRequest(IllegalArgumentException e) {
        return new ApiError(e.getMessage());
    }
}

package com.keshi.kotoba.analyze;

import com.keshi.kotoba.auth.AppUserPrincipal;
import com.keshi.kotoba.auth.DemoAccount;
import com.keshi.kotoba.web.ApiError;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.PrintWriter;

/**
 * 粘一段日语进来，拿回逐句的翻译 + 动词用法 + 语法点。
 * 拆解结果不落库 —— 想留下来的，前端勾选后走 /api/cards/import 建成卡片。
 *
 * <p>读的时候选中一段，还能只要译文（/translate）、就着这段提问（/ask）。
 * 这两样和拆解算同一份配额：都是调一次模型。
 */
@RestController
@RequestMapping("/api/analyze")
public class AnalyzeController {

    private final AnalyzeService analyzeService;
    private final ReadingAssistService assist;
    private final AnalyzeQuota quota;
    private final DemoAccount demo;
    private final ObjectMapper json;

    public AnalyzeController(AnalyzeService analyzeService, ReadingAssistService assist,
                             AnalyzeQuota quota, DemoAccount demo, ObjectMapper json) {
        this.json = json;
        this.analyzeService = analyzeService;
        this.assist = assist;
        this.quota = quota;
        this.demo = demo;
    }

    @PostMapping
    public Analysis analyze(@AuthenticationPrincipal AppUserPrincipal user,
                            @Valid @RequestBody AnalyzeRequest request) {
        quota.acquire(user.id(), demo.is(user.username()));
        return analyzeService.analyze(request.text());
    }

    @PostMapping("/translate")
    public Translation translate(@AuthenticationPrincipal AppUserPrincipal user,
                                 @Valid @RequestBody TranslateRequest request) {
        quota.acquire(user.id(), demo.is(user.username()));
        return assist.translate(request.text(), request.context());
    }

    @PostMapping("/ask")
    public Answer ask(@AuthenticationPrincipal AppUserPrincipal user,
                      @Valid @RequestBody AskRequest request) {
        quota.acquire(user.id(), demo.is(user.username()));
        return assist.ask(request.text(), request.question(), request.context(), request.history());
    }

    /**
     * 提问，回答边生成边推（text/event-stream）：一截回答是一条 delta，写完了是 done，
     * 中途出错是 error，data 都是一个 JSON 字符串。额度、没配 key 这些在开始推之前查，
     * 照常回 429 / 503；开始推以后状态码改不了了，错误只能走 error 事件。
     */
    @PostMapping("/ask/stream")
    public void askStream(@AuthenticationPrincipal AppUserPrincipal user,
                          @Valid @RequestBody AskRequest request,
                          HttpServletResponse response) throws IOException {
        quota.acquire(user.id(), demo.is(user.username()));
        assist.requireEngine();

        response.setContentType("text/event-stream;charset=UTF-8");
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-cache");
        // nginx 默认会攒够一缓冲区再往下发，那就不是流了
        response.setHeader("X-Accel-Buffering", "no");
        PrintWriter out = response.getWriter();
        try {
            assist.askStreaming(request.text(), request.question(), request.context(), request.history(),
                    piece -> send(out, "delta", piece));
            send(out, "done", "");
        } catch (AnalysisFailedException e) {
            send(out, "error", e.getMessage());
        } catch (ClientGoneException e) {
            // 读者收起侧栏、关了页面：不用再写了
        }
    }

    private void send(PrintWriter out, String event, String text) {
        out.write("event: " + event + "\ndata: " + json.writeValueAsString(text) + "\n\n");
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

    @ExceptionHandler(MethodArgumentNotValidException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    ApiError onInvalidRequest(MethodArgumentNotValidException e) {
        String message = e.getBindingResult().getFieldErrors().stream()
                .map(FieldError::getDefaultMessage)
                .findFirst()
                .orElse("请求参数不合法");
        return new ApiError(message);
    }
}

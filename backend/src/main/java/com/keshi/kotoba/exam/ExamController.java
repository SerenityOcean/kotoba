package com.keshi.kotoba.exam;

import com.keshi.kotoba.analyze.AnalysisFailedException;
import com.keshi.kotoba.analyze.AnalysisUnavailableException;
import com.keshi.kotoba.analyze.AnalyzeLimitException;
import com.keshi.kotoba.auth.AppUserPrincipal;
import com.keshi.kotoba.web.ApiError;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

/**
 * 应试：导入的读解真题。卷子在前端解析、注好音再提交；判分在这边，
 * 按存下的答案算，成绩记录和分数一起存。每道题还能自己标个难度、让模型写解析，
 * 卷面上的字能涂重点。
 */
@RestController
@RequestMapping("/api/exams")
public class ExamController {

    private final ExamService examService;
    private final ExplanationService explanationService;

    public ExamController(ExamService examService, ExplanationService explanationService) {
        this.examService = examService;
        this.explanationService = explanationService;
    }

    @GetMapping
    public List<ExamSummary> list(@AuthenticationPrincipal AppUserPrincipal user) {
        return examService.list(user.id());
    }

    @GetMapping("/{id}")
    public ExamResponse get(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id) {
        return examService.find(user.id(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ExamResponse create(@AuthenticationPrincipal AppUserPrincipal user,
                               @Valid @RequestBody ExamRequest request) {
        return examService.create(user.id(), request.title(), request.content(),
                request.folderId());
    }

    /** 多选之后一次挪进某个集；folderId 不传是退回未归档。 */
    @PostMapping("/move")
    public MoveResult move(@AuthenticationPrincipal AppUserPrincipal user,
                           @Valid @RequestBody MoveRequest request) {
        return new MoveResult(examService.moveToFolder(user.id(), request.ids(), request.folderId()));
    }

    public record MoveRequest(
            @NotEmpty(message = "没有选中的卷子")
            @Size(max = 500, message = "一次最多挪 500 份")
            List<Long> ids,
            Long folderId) {
    }

    public record MoveResult(int moved) {
    }

    /** 改标题：导进来时从文件名取的标题常常要改 */
    @PutMapping("/{id}/title")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void rename(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id,
                       @Valid @RequestBody RenameRequest request) {
        examService.rename(user.id(), id, request.title());
    }

    public record RenameRequest(
            @NotBlank(message = "标题不能为空")
            @Size(max = 200, message = "标题太长了")
            String title) {
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id) {
        examService.delete(user.id(), id);
    }

    @PostMapping("/{id}/attempts")
    @ResponseStatus(HttpStatus.CREATED)
    public AttemptResponse submit(@AuthenticationPrincipal AppUserPrincipal user,
                                  @PathVariable Long id,
                                  @Valid @RequestBody AttemptRequest request) {
        return examService.submit(user.id(), id, request.answers(), request.elapsedSeconds());
    }

    /** 只要进度：页面切回前台时看一眼别的设备有没有接着做。没存过回空。 */
    @GetMapping("/{id}/progress")
    public ProgressResponse progress(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id) {
        return examService.progress(user.id(), id);
    }

    /** 做到一半的进度，换台设备接着做。重做也是存进来，答案是空的。 */
    @PutMapping("/{id}/progress")
    public ProgressResponse saveProgress(@AuthenticationPrincipal AppUserPrincipal user,
                                         @PathVariable Long id,
                                         @Valid @RequestBody ProgressRequest request) {
        return examService.saveProgress(user.id(), id, request.answers(), request.elapsedSeconds(),
                request.recordedAttemptId(), request.base());
    }

    /** 别的设备先存过：409，回后端眼下那份进度（后端没有是空体），前端合并了再存。 */
    @ExceptionHandler(ProgressConflictException.class)
    ResponseEntity<ProgressResponse> onProgressConflict(ProgressConflictException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(e.getCurrent());
    }

    @PutMapping("/{id}/marks/{number}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void mark(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id,
                     @PathVariable int number, @Valid @RequestBody MarkRequest request) {
        examService.mark(user.id(), id, number, request.level());
    }

    @DeleteMapping("/{id}/marks/{number}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unmark(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id,
                       @PathVariable int number) {
        examService.unmark(user.id(), id, number);
    }

    /** 盖「复习过」戳，回盖章时间。 */
    @PutMapping("/{id}/reviewed")
    public Reviewed review(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id) {
        return new Reviewed(examService.review(user.id(), id));
    }

    public record Reviewed(Instant reviewedAt) {
    }

    @DeleteMapping("/{id}/reviewed")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unreview(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id) {
        examService.unreview(user.id(), id);
    }

    /** 涂重点：只送改了的那几段文字，各自现在涂着哪几截。 */
    @PutMapping("/{id}/highlights")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void highlight(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id,
                          @Valid @RequestBody HighlightRequest request) {
        examService.highlight(user.id(), id, request.highlights());
    }

    /** 一道题的解析：生成过的直接给，没有的现调模型，要十几秒。 */
    @PostMapping("/{id}/questions/{number}/explanation")
    public QuestionExplanation explain(@AuthenticationPrincipal AppUserPrincipal user,
                                       @PathVariable Long id, @PathVariable int number) {
        return explanationService.explain(user.id(), id, number);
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

    @ExceptionHandler(InvalidExamException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    ApiError onInvalidExam(InvalidExamException e) {
        return new ApiError(e.getMessage());
    }
}

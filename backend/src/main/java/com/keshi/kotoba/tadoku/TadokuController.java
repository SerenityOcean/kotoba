package com.keshi.kotoba.tadoku;

import com.keshi.kotoba.auth.AppUserPrincipal;
import com.keshi.kotoba.self.NotOwnerException;
import com.keshi.kotoba.self.SelfOwner;
import com.keshi.kotoba.web.ApiError;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.util.Map;

@RestController
@RequestMapping("/api/tadoku")
public class TadokuController {

    private final TadokuService tadoku;
    private final SelfOwner owner;
    private final Clock clock;

    public TadokuController(TadokuService tadoku, SelfOwner owner, Clock clock) {
        this.tadoku = tadoku;
        this.owner = owner;
        this.clock = clock;
    }

    @GetMapping
    public TadokuViews.Page page(@AuthenticationPrincipal AppUserPrincipal user,
                                 @RequestParam(required = false) Integer level,
                                 @RequestParam(required = false) String kind,
                                 @RequestParam(defaultValue = "false") boolean saved,
                                 @RequestParam(defaultValue = "0") int page) {
        return tadoku.page(user.id(), level, kind, saved, page);
    }

    @GetMapping("/{id}")
    public TadokuViews.Article find(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id) {
        return tadoku.find(user.id(), id);
    }

    @PostMapping("/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markRead(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id) {
        tadoku.markRead(user.id(), id, clock.instant());
    }

    @PutMapping("/{id}/saved")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setSaved(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id,
                         @RequestBody Map<String, Boolean> body) {
        tadoku.setSaved(user.id(), id, Boolean.TRUE.equals(body.get("saved")), clock.instant());
    }

    @PostMapping("/{id}/copy")
    public TadokuViews.Copied copy(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable Long id) {
        return tadoku.copyToReading(user.id(), id);
    }

    @PutMapping("/admin/{slug}")
    public Map<String, Object> upsert(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable String slug,
                                      @Valid @RequestBody TadokuUpsertRequest request) {
        owner.check(user);
        TadokuArticle saved = tadoku.upsert(slug, request, clock.instant());
        return Map.of("id", saved.getId(), "slug", saved.getSlug(), "length", saved.getLength());
    }

    @ExceptionHandler(NotOwnerException.class)
    @ResponseStatus(HttpStatus.FORBIDDEN)
    ApiError onNotOwner(NotOwnerException e) {
        return new ApiError(e.getMessage());
    }

    @ExceptionHandler(TadokuNotFoundException.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    ApiError onNotFound(TadokuNotFoundException e) {
        return new ApiError(e.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    ApiError onBadRequest(IllegalArgumentException e) {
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

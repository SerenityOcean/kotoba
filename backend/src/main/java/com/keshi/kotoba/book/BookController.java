package com.keshi.kotoba.book;

import com.keshi.kotoba.auth.AppUserPrincipal;
import com.keshi.kotoba.web.ApiError;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** 自己放进来的书。见 {@link BookService} */
@RestController
@RequestMapping("/api/books")
public class BookController {

    private final BookService books;

    public BookController(BookService books) {
        this.books = books;
    }

    @GetMapping
    public List<BookViews.Meta> list(@AuthenticationPrincipal AppUserPrincipal user) {
        return books.list(user.id());
    }

    @GetMapping("/{id}")
    public BookViews.Meta find(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable String id) {
        return books.find(user.id(), id);
    }

    @PutMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void upload(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable String id,
                       @Valid @RequestBody BookViews.Upload book) {
        books.upload(user.id(), id, book);
    }

    @PutMapping("/{id}/chapters")
    public BookViews.Stored chapters(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable String id,
                                     @Valid @RequestBody BookViews.ChapterBatch batch) {
        return books.storeChapters(user.id(), id, batch);
    }

    @GetMapping("/{id}/chapters/{index}")
    public BookViews.ChapterText chapter(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable String id,
                                         @PathVariable int index) {
        return new BookViews.ChapterText(books.chapter(user.id(), id, index));
    }

    @PatchMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void progress(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable String id,
                         @Valid @RequestBody BookViews.Progress progress) {
        books.progress(user.id(), id, progress);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable String id) {
        books.delete(user.id(), id);
    }

    @ExceptionHandler(BookNotFoundException.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    ApiError onNotFound(BookNotFoundException e) {
        return new ApiError(e.getMessage());
    }

    @ExceptionHandler(BookLimitException.class)
    @ResponseStatus(HttpStatus.CONTENT_TOO_LARGE)
    ApiError onLimit(BookLimitException e) {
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

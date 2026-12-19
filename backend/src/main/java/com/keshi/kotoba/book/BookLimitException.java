package com.keshi.kotoba.book;

/** 书架满了：本数或总字数到了上限。回 413 */
public class BookLimitException extends RuntimeException {

    public BookLimitException(String message) {
        super(message);
    }
}

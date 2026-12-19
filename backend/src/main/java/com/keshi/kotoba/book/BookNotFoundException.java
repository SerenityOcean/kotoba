package com.keshi.kotoba.book;

public class BookNotFoundException extends RuntimeException {

    public BookNotFoundException() {
        super("书架上没有这本书");
    }
}

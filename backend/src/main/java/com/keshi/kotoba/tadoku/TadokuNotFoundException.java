package com.keshi.kotoba.tadoku;

public class TadokuNotFoundException extends RuntimeException {

    public TadokuNotFoundException() {
        super("没有这篇文章");
    }
}

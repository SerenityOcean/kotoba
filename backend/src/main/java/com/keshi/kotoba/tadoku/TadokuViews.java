package com.keshi.kotoba.tadoku;

import java.time.Instant;
import java.util.List;

/** 多読接口回出去的几种形状 */
public final class TadokuViews {

    private TadokuViews() {
    }

    /** 列表上的一张卡片。excerpt 是正文开头的一截，带注音 */
    public record Card(Long id, String title, String kind, int level, String excerpt, int length,
                       String author, String source, String style, String tint, String glyph,
                       boolean read, boolean saved, Instant publishedAt) {
    }

    /** 一页卡片，外加筛选用的题材（全部文章里有的，不随筛选变）和存着稍后读的篇数 */
    public record Page(List<Card> items, boolean hasMore, List<String> kinds, long savedCount) {
    }

    /** 点开读的一篇 */
    public record Article(Long id, String title, String kind, int level, String body, int length,
                          String author, String source, String sourceUrl, boolean read, boolean saved,
                          Instant publishedAt) {
    }

    /** 存到我的阅读之后，那篇在「阅读」里的 id */
    public record Copied(Long articleId) {
    }
}

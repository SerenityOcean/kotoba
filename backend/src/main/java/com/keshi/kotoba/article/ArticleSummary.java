package com.keshi.kotoba.article;

import com.keshi.kotoba.text.FuriganaNotation;

import java.time.Instant;

/**
 * 列表用，不带正文 —— 文章可能上万字，列一页就把整库正文拖出来了。
 * 给个开头和字数，够列表显示。
 */
public record ArticleSummary(
        Long id,
        String title,
        String excerpt,
        int length,
        String sourceUrl,
        Long folderId,
        boolean read,
        Instant createdAt
) {

    private static final int EXCERPT_LENGTH = 120;

    public static ArticleSummary from(Article article) {
        // 先剥注音再截断：方括号既占字数配额，又可能从注音中间被切断，
        // 列表里就会露出「適当[てき」这种半截记法
        String body = FuriganaNotation.strip(article.getBody());
        return new ArticleSummary(
                article.getId(),
                article.getTitle(),
                body.length() <= EXCERPT_LENGTH ? body : body.substring(0, EXCERPT_LENGTH) + "…",
                body.length(),
                article.getSourceUrl(),
                article.getFolderId(),
                article.getReadAt() != null,
                article.getCreatedAt());
    }
}

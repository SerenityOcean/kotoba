package com.keshi.kotoba.auth;

import tools.jackson.databind.JsonNode;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * 「导出我的数据」那个 JSON 文件的形状：这个号在站里留下的、自己写的东西全在里面。
 * 拿走就能另找地方用，也是注销之前留个底。
 *
 * 不导的：模型生成的东西（选项解析，随时能重新生成）、资料包和多読文章的正文（不是你的，
 * 只记你读过、存过哪几篇）、登录设备和 GitHub 绑定（换个地方没有意义）。
 *
 * @param format  固定是 kotoba-export，认文件用
 * @param version 形状变了就加一
 */
public record AccountExport(
        String format,
        int version,
        Instant exportedAt,
        Profile account,
        Integer dailyNewLimit,
        Goal goal,
        List<Deck> decks,
        List<Folder> folders,
        List<Article> articles,
        List<Exam> exams,
        List<Review> reviews,
        List<Tadoku> tadoku
) {

    static final String FORMAT = "kotoba-export";
    static final int VERSION = 1;

    public record Profile(String username, String email, Instant createdAt) {
    }

    public record Goal(String title, LocalDate targetDate, Instant startedAt) {
    }

    /** 复习进度跟着卡走：dueAt 之前不会再出现，intervalDays 是眼下的间隔 */
    public record Deck(String name, Instant createdAt, List<Card> cards) {
    }

    public record Card(String front, String back, String reading, Instant createdAt,
                       Instant dueAt, Integer intervalDays, Integer repetitions, Double easeFactor, Integer lapses) {
    }

    /** kind 是 ARTICLE 或 EXAM */
    public record Folder(String kind, String name) {
    }

    /** body 里的注音是方括号记法：漢字[かんじ] */
    public record Article(String title, String body, String sourceUrl, String folder,
                          Instant createdAt, Instant readAt) {
    }

    /** content 是卷面（大题 → 本文 → 小题，连答案），和导入后存的是同一份 */
    public record Exam(String title, String folder, Instant createdAt, Instant reviewedAt, JsonNode content,
                       List<Attempt> attempts, List<Mark> marks, List<Highlight> highlights) {
    }

    public record Attempt(Instant submittedAt, int correct, int graded, int elapsedSeconds, JsonNode answers) {
    }

    /** level：1 简单、2 一般、3 难 */
    public record Mark(int question, int level) {
    }

    /** 学习模式里涂的重点。ranges 按去掉振り仮名的字数记 */
    public record Highlight(String anchor, JsonNode ranges) {
    }

    /** 卡片删掉以后复习记录还在，那时 deck、front 是 null */
    public record Review(String deck, String front, String rating, Instant reviewedAt, int intervalAfterDays) {
    }

    public record Tadoku(String slug, String title, Instant readAt, Instant savedAt) {
    }
}

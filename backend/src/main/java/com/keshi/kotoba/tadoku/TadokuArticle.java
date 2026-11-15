package com.keshi.kotoba.tadoku;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/** 多読的一篇文章。见 V22__add_tadoku.sql */
@Entity
@Table(name = "tadoku_article")
public class TadokuArticle {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String slug;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false)
    private String kind;

    @Column(nullable = false)
    private short level;

    @Column(nullable = false)
    private String body;

    @Column(nullable = false)
    private int length;

    private String author;

    @Column(nullable = false)
    private String source;

    @Column(name = "source_url")
    private String sourceUrl;

    @Column(nullable = false)
    private String style;

    private String tint;

    private String glyph;

    @Column(name = "published_at", nullable = false)
    private Instant publishedAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected TadokuArticle() {
    }

    TadokuArticle(String slug, Instant now) {
        this.slug = slug;
        this.publishedAt = now;
    }

    /** 整份覆盖。发出来的时刻只在头一次上传时定下，改了再传不算新文章 */
    void rewrite(String title, String kind, int level, String body, int length, String author, String source,
                 String sourceUrl, String style, String tint, String glyph, Instant now) {
        this.title = title;
        this.kind = kind;
        this.level = (short) level;
        this.body = body;
        this.length = length;
        this.author = author;
        this.source = source;
        this.sourceUrl = sourceUrl;
        this.style = style;
        this.tint = tint;
        this.glyph = glyph;
        this.updatedAt = now;
    }

    public Long getId() { return id; }
    public String getSlug() { return slug; }
    public String getTitle() { return title; }
    public String getKind() { return kind; }
    public int getLevel() { return level; }
    public String getBody() { return body; }
    public int getLength() { return length; }
    public String getAuthor() { return author; }
    public String getSource() { return source; }
    public String getSourceUrl() { return sourceUrl; }
    public String getStyle() { return style; }
    public String getTint() { return tint; }
    public String getGlyph() { return glyph; }
    public Instant getPublishedAt() { return publishedAt; }
}

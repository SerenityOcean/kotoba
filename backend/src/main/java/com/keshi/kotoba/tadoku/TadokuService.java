package com.keshi.kotoba.tadoku;

import com.keshi.kotoba.analyze.FuriganaService;
import com.keshi.kotoba.article.Article;
import com.keshi.kotoba.article.ArticleService;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 多読：一批挑好的文章，登录了就能读。列表带着每个人读没读过、存没存稍后读；
 * 读完可以把一篇复制进自己的「阅读」，在那边接着改、归集。
 */
@Service
public class TadokuService {

    /** 一页几张卡片。三列瀑布，十八张是每列六张 */
    static final int PAGE_SIZE = 18;

    /** 卡片上的摘要截到这么多字（不算注音），够封面卡片排四五行 */
    static final int EXCERPT = 160;

    private static final Pattern RUBY = Pattern.compile("\\[[^\\[\\]]*\\]");
    private static final Pattern SLUG = Pattern.compile("[a-z0-9]+(-[a-z0-9]+)*");

    private final TadokuArticleRepository articles;
    private final NamedParameterJdbcTemplate jdbc;
    private final FuriganaService furigana;
    private final ArticleService reading;

    public TadokuService(TadokuArticleRepository articles, NamedParameterJdbcTemplate jdbc,
                         FuriganaService furigana, ArticleService reading) {
        this.articles = articles;
        this.jdbc = jdbc;
        this.furigana = furigana;
        this.reading = reading;
    }

    /**
     * 一页卡片。level 是 1–5（不传是全部），kind 是题材，saved 只看存了稍后读的。
     * 按发出来的先后倒序；多取一张看后面还有没有。
     */
    @Transactional(readOnly = true)
    public TadokuViews.Page page(Long userId, Integer level, String kind, boolean saved, int page) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("user", userId)
                .addValue("limit", PAGE_SIZE + 1)
                .addValue("offset", Math.max(0, page) * PAGE_SIZE);
        StringBuilder where = new StringBuilder("TRUE");
        if (level != null) {
            where.append(" AND a.level = :level");
            params.addValue("level", level);
        }
        if (kind != null && !kind.isBlank()) {
            where.append(" AND a.kind = :kind");
            params.addValue("kind", kind.strip());
        }
        if (saved) {
            where.append(" AND s.saved_at IS NOT NULL");
        }

        List<TadokuViews.Card> cards = jdbc.query("""
                SELECT a.id, a.title, a.kind, a.level, a.body, a.length, a.author, a.source,
                       a.style, a.tint, a.glyph, a.published_at,
                       s.read_at IS NOT NULL AS read, s.saved_at IS NOT NULL AS saved
                FROM tadoku_article a
                LEFT JOIN tadoku_state s ON s.article_id = a.id AND s.user_id = :user
                WHERE %s
                ORDER BY a.published_at DESC, a.id DESC
                LIMIT :limit OFFSET :offset
                """.formatted(where), params, (rs, i) -> new TadokuViews.Card(
                rs.getLong("id"), rs.getString("title"), rs.getString("kind"), rs.getInt("level"),
                excerpt(rs.getString("body")), rs.getInt("length"), rs.getString("author"),
                rs.getString("source"), rs.getString("style"), rs.getString("tint"), rs.getString("glyph"),
                rs.getBoolean("read"), rs.getBoolean("saved"), rs.getTimestamp("published_at").toInstant()));

        boolean hasMore = cards.size() > PAGE_SIZE;
        List<String> kinds = jdbc.queryForList("""
                SELECT kind FROM tadoku_article GROUP BY kind ORDER BY count(*) DESC, kind
                """, new MapSqlParameterSource(), String.class);
        Long savedCount = jdbc.queryForObject("""
                SELECT count(*) FROM tadoku_state WHERE user_id = :user AND saved_at IS NOT NULL
                """, new MapSqlParameterSource("user", userId), Long.class);
        return new TadokuViews.Page(hasMore ? cards.subList(0, PAGE_SIZE) : cards, hasMore, kinds,
                savedCount == null ? 0 : savedCount);
    }

    @Transactional(readOnly = true)
    public TadokuViews.Article find(Long userId, Long id) {
        TadokuArticle a = articles.findById(id).orElseThrow(TadokuNotFoundException::new);
        List<Boolean[]> state = jdbc.query("""
                SELECT read_at IS NOT NULL AS read, saved_at IS NOT NULL AS saved
                FROM tadoku_state WHERE user_id = :user AND article_id = :article
                """, new MapSqlParameterSource().addValue("user", userId).addValue("article", id),
                (rs, i) -> new Boolean[] {rs.getBoolean("read"), rs.getBoolean("saved")});
        boolean read = !state.isEmpty() && state.getFirst()[0];
        boolean saved = !state.isEmpty() && state.getFirst()[1];
        return new TadokuViews.Article(a.getId(), a.getTitle(), a.getKind(), a.getLevel(), a.getBody(),
                a.getLength(), a.getAuthor(), a.getSource(), a.getSourceUrl(), read, saved, a.getPublishedAt());
    }

    /** 读完了。读过的再读一遍不改时间 —— 记的是头一次读完 */
    @Transactional
    public void markRead(Long userId, Long id, Instant now) {
        exists(id);
        jdbc.update("""
                INSERT INTO tadoku_state (user_id, article_id, read_at) VALUES (:user, :article, :now)
                ON CONFLICT (user_id, article_id) DO UPDATE
                    SET read_at = coalesce(tadoku_state.read_at, excluded.read_at)
                """, state(userId, id, now));
    }

    /** 存进或拿出「稍后读」 */
    @Transactional
    public void setSaved(Long userId, Long id, boolean saved, Instant now) {
        exists(id);
        jdbc.update("""
                INSERT INTO tadoku_state (user_id, article_id, saved_at) VALUES (:user, :article, :saved)
                ON CONFLICT (user_id, article_id) DO UPDATE SET saved_at = excluded.saved_at
                """, state(userId, id, now).addValue("saved", saved ? Timestamp.from(now) : null));
        // 两样都空的行没有意义，删掉
        jdbc.update("""
                DELETE FROM tadoku_state
                WHERE user_id = :user AND article_id = :article AND read_at IS NULL AND saved_at IS NULL
                """, state(userId, id, now));
    }

    /** 复制一份到自己的「阅读」里（未归档），带上原文链接 */
    @Transactional
    public TadokuViews.Copied copyToReading(Long userId, Long id) {
        TadokuArticle a = articles.findById(id).orElseThrow(TadokuNotFoundException::new);
        Article copy = reading.create(userId, a.getTitle(), a.getBody(), a.getSourceUrl());
        return new TadokuViews.Copied(copy.getId());
    }

    /**
     * 主人传一篇（按 slug 整份覆盖）。标题和正文里没注音的汉字这时注上，原文自带的注音不动 ——
     * 青空文庫的作品自带作者那时的读法，比词典猜的准。
     */
    @Transactional
    public TadokuArticle upsert(String slug, TadokuUpsertRequest request, Instant now) {
        if (slug == null || slug.length() > 80 || !SLUG.matcher(slug).matches()) {
            throw new IllegalArgumentException("slug 只能是小写字母、数字和横线");
        }
        String style = request.style() == null || request.style().isBlank() ? "plain" : request.style();
        String tint = blankToNull(request.tint());
        String glyph = blankToNull(request.glyph());
        if ("cover".equals(style) && (tint == null || glyph == null)) {
            throw new IllegalArgumentException("cover 样式要给 tint 和 glyph");
        }
        String body = furigana.annotate(normalize(request.body())).text();
        TadokuArticle article = articles.findBySlug(slug).orElseGet(() -> new TadokuArticle(slug, now));
        article.rewrite(furigana.annotate(request.title().strip()).text(), request.kind().strip(),
                request.level(), body, plain(body).replaceAll("\\s", "").length(),
                blankToNull(request.author()), request.source().strip(), blankToNull(request.sourceUrl()),
                style, tint, glyph, now);
        return articles.save(article);
    }

    private void exists(Long id) {
        if (!articles.existsById(id)) {
            throw new TadokuNotFoundException();
        }
    }

    private static MapSqlParameterSource state(Long userId, Long id, Instant now) {
        return new MapSqlParameterSource()
                .addValue("user", userId)
                .addValue("article", id)
                .addValue("now", Timestamp.from(now));
    }

    /**
     * 正文开头的一截：按不带注音的字数截，注音整个跳过、不会截成「漢字[かん」这种半截，
     * 截在汉字后面的话连读音一起带上。截了的话在句子边界上收尾。
     */
    static String excerpt(String body) {
        String text = flatten(body);
        int counted = 0;
        int i = 0;
        while (i < text.length() && counted < EXCERPT) {
            char c = text.charAt(i);
            if (c == '[') {
                int close = text.indexOf(']', i);
                i = close < 0 ? text.length() : close + 1;
                continue;
            }
            counted++;
            i++;
        }
        // 截在汉字和它的读音之间：读音一起带上，不然最后那个词没注音
        if (i < text.length() && text.charAt(i) == '[') {
            int close = text.indexOf(']', i);
            i = close < 0 ? text.length() : close + 1;
        }
        if (i >= text.length()) {
            return text;
        }
        // 往回找最近的句号，太靠前（不到一半）就不找了，直接加省略号
        int stop = Math.max(text.lastIndexOf('。', i - 1), text.lastIndexOf('\n', i - 1));
        if (stop > i / 2) {
            return text.substring(0, stop + 1).strip();
        }
        return text.substring(0, i).strip() + "…";
    }

    /**
     * 卡片上的摘要排成一段：章节号那种短行（「一」「（上）」）不要，段首的全角空格去掉，
     * 段和段直接接上 —— 卡片就那么几行，空一格、换一行都是浪费。
     */
    static String flatten(String body) {
        StringBuilder out = new StringBuilder();
        for (String line : body.split("\n")) {
            String trimmed = line.strip();
            String bare = plain(trimmed);
            if (bare.isEmpty() || (bare.length() <= 4 && !bare.matches(".*[。！？」]$"))) {
                continue;
            }
            out.append(trimmed);
        }
        return out.length() == 0 ? body.strip() : out.toString();
    }

    static String plain(String text) {
        return RUBY.matcher(text).replaceAll("");
    }

    /** 换行统一成 \n，段与段之间最多空一行，两头不留空白 */
    static String normalize(String body) {
        return body.replace("\r\n", "\n").replace('\r', '\n')
                .replaceAll("[ \\t\\u3000]+\\n", "\n")
                .replaceAll("\\n{3,}", "\n\n")
                .strip();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}

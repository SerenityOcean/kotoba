package com.keshi.kotoba.dict;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 在导入的词库里查词。
 *
 * 倒推活用（諦めた → 諦める）在前端做（dict/search.ts），手写的样例条目也用同一套规则：
 * 前端把规范化过的查询词（{@code keys}）和倒推出来的原形（{@code inflected}，带着「た形」这样的说明）
 * 一起送来，这边只管对键。打分和前端一样：原样对上 100，倒推对上 92，前缀 72，按中文意思对上 62／前缀 50。
 *
 * <p>按意思反查时一个意思常对上一大串词（「可爱」有かわいい、愛嬌、可憐、愛おしい……），
 * 所以这一档再按 {@link #relevance} 加 0～9 分：考纲越低、越常用、这个意思排得越靠前的越先出来。
 * 加完也够不着上一档（62+9 &lt; 72），和前端手写条目合在一起排时不会乱。
 *
 * <p>打的全是汉字时（多半是中文），写法前缀和生僻词的写法往后放，见 {@link #hanziKeyScore}；
 * 还按日文写法的简体样子查一遍（dict_hanzi：电车 → 電車），对上 96。
 */
@Service
public class DictService {

    static final int LIMIT = 30;
    private static final int PREFIX_LIMIT = 40;
    private static final int MAX_FORM_LENGTH = 40;

    private static final Pattern CJK = Pattern.compile("[\\u4e00-\\u9fff]");
    private static final Pattern KANA = Pattern.compile("[\u3041-\u3096\u30a1-\u30fa\u30fc]");
    /** rank 3：既不常用也不在考纲里 */
    private static final int RARE = 3;
    /** 100 → 58、前缀 60 → 18：都落到按意思整个对上（62 起）的下面 */
    private static final int RARE_PENALTY = 42;
    /** 换成简体才对上（电车 → 電車）：比原样对上（100）低，比倒推活用（92）高 */
    private static final int HANZI_EXACT = 96;
    private static final String HANZI_VIA = "中文简体写法";
    private static final Pattern LATIN = Pattern.compile("^[a-z][a-z '\\-]*$");
    /** 「可爱的」「好看地」：中文义项里不带这些尾巴 */
    private static final Pattern CHINESE_TAIL = Pattern.compile("(的话|的|地|得|了|吗|呢)$");

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    private volatile DictViews.Summary summary;
    private volatile long summaryAt;

    public DictService(JdbcTemplate jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** 倒推出来的一个原形，和它是哪一形 */
    record Inflected(String form, String via) {
    }

    /** gloss：是按意思对上的（exact = 整个对上），出结果前再按 {@link #relevance} 加分 */
    private record Score(int score, String via, Gloss gloss) {
    }

    private enum Gloss { NONE, EXACT, PREFIX }

    public List<DictViews.Hit> search(String query, List<String> keys, List<Inflected> inflected) {
        String raw = query == null ? "" : query.strip();
        Set<String> direct = new LinkedHashSet<>();
        for (String key : keys) {
            String k = DictText.normalize(key);
            if (!k.isEmpty() && k.length() <= MAX_FORM_LENGTH) direct.add(k);
        }
        if (direct.isEmpty() && !raw.isEmpty()) direct.add(DictText.normalize(raw));
        direct.remove("");
        if (direct.isEmpty()) return List.of();

        Map<Long, List<Score>> scores = new HashMap<>();

        // 原样和倒推出来的原形，都是整个对上
        Map<String, Inflected> byForm = new HashMap<>();
        for (Inflected i : inflected) {
            String form = DictText.normalize(i.form());
            if (!form.isEmpty() && form.length() <= MAX_FORM_LENGTH && !direct.contains(form)) {
                byForm.putIfAbsent(form, new Inflected(form, i.via()));
            }
        }
        List<String> exact = new ArrayList<>(direct);
        exact.addAll(byForm.keySet());
        jdbc.query("select key, word_id from dict_key where key = any(?)",
                ps -> ps.setArray(1, textArray(ps.getConnection(), exact)),
                (RowCallbackHandler) rs -> {
                    String key = rs.getString(1);
                    Inflected i = byForm.get(key);
                    bump(scores, rs.getLong(2), direct.contains(key) ? 100 : 92, direct.contains(key) ? null : i.via(),
                            Gloss.NONE);
                });

        // 前缀：打「あざ」出「鮮やか」
        for (String key : direct) {
            jdbc.query("""
                            select k.word_id from dict_key k join dict_word w on w.id = k.word_id
                            where k.key like ? escape '\\' and k.key <> ?
                            order by w.rank, length(k.key), w.id limit ?
                            """,
                    (RowCallbackHandler) rs -> bump(scores, rs.getLong(1), 72, null, Gloss.NONE),
                    escapeLike(key) + "%", key, PREFIX_LIMIT);
        }

        String gloss = DictText.glossKey(raw);
        boolean chinese = CJK.matcher(gloss).find();
        // 打的全是汉字（多半是中文）
        boolean hanziOnly = chinese && !KANA.matcher(raw).find();

        // 简体写法：电车 → 電車、经济 → 経済，前缀也算（图书 → 図書館）。比原样对上低一点
        if (hanziOnly) {
            List<String> hanzi = List.copyOf(direct);
            jdbc.query("select word_id from dict_hanzi where key = any(?)",
                    ps -> ps.setArray(1, textArray(ps.getConnection(), hanzi)),
                    (RowCallbackHandler) rs -> bump(scores, rs.getLong(1), HANZI_EXACT, HANZI_VIA, Gloss.NONE));
            for (String key : direct) {
                jdbc.query("""
                                select h.word_id from dict_hanzi h join dict_word w on w.id = h.word_id
                                where h.key like ? escape '\\' and h.key <> ?
                                order by w.rank, length(h.key), w.id limit ?
                                """,
                        (RowCallbackHandler) rs -> bump(scores, rs.getLong(1), 72, null, Gloss.NONE),
                        escapeLike(key) + "%", key, PREFIX_LIMIT);
            }
        }

        // 按意思：中文（可爱 → かわいい），或者整个英文词（cute）
        Set<String> terms = new LinkedHashSet<>();
        if (chinese || LATIN.matcher(gloss).matches()) {
            terms.add(gloss);
            if (chinese) {
                // 义项里常写成「可爱的」：打「可爱」也要整个对上它；打「可爱的」也对得上「可爱」
                String bare = CHINESE_TAIL.matcher(gloss).replaceFirst("");
                terms.add(bare);
                if (!bare.isEmpty()) terms.add(bare + "的");
            }
            terms.remove("");
            List<String> termList = List.copyOf(terms);
            int exactScore = chinese ? 62 : 48;
            jdbc.query("select word_id from dict_gloss where term = any(?)",
                    ps -> ps.setArray(1, textArray(ps.getConnection(), termList)),
                    (RowCallbackHandler) rs -> bump(scores, rs.getLong(1), exactScore, null, Gloss.EXACT));
            if (chinese) {
                for (String term : termList) {
                    jdbc.query("""
                                    select g.word_id from dict_gloss g join dict_word w on w.id = g.word_id
                                    where g.term like ? escape '\\' and g.term <> ?
                                    order by w.rank, length(g.term), w.id limit ?
                                    """,
                            (RowCallbackHandler) rs -> bump(scores, rs.getLong(1), 50, null, Gloss.PREFIX),
                            escapeLike(term) + "%", term, PREFIX_LIMIT);
                }
            }
        }

        if (scores.isEmpty()) return List.of();
        Map<Long, Row> rows = load(scores.keySet());
        // 全是汉字时，生僻词靠写法对上的往后放，让按意思对上的常用词先出来 ——
        // 「吃」原样对上的是麻将的チー，想找的是食べる
        // 一个词常同时从几条路对上（かわいい：意思对上「可爱」，简体写法「可爱い」又以「可爱」开头），
        // 每条路各自算出最后的分数再取最高的 —— 先比原始分的话，前缀的 72 会盖掉意思的 62，降完却只剩 60
        List<DictViews.Hit> hits = new ArrayList<>();
        for (Map.Entry<Long, List<Score>> e : scores.entrySet()) {
            Row row = rows.get(e.getKey());
            if (row == null) continue;
            Score best = null;
            int bestTotal = Integer.MIN_VALUE;
            for (Score score : e.getValue()) {
                int total = switch (score.gloss()) {
                    case NONE -> hanziOnly ? hanziKeyScore(score.score(), row.rank) : score.score();
                    case EXACT -> score.score() + relevance(row.word, terms, true);
                    case PREFIX -> score.score() + relevance(row.word, terms, false);
                };
                if (total > bestTotal) {
                    bestTotal = total;
                    best = score;
                }
            }
            hits.add(new DictViews.Hit(row.word, bestTotal, best.via()));
        }
        hits.sort(Comparator.<DictViews.Hit>comparingInt(h -> -h.score())
                .thenComparingInt(h -> rows.get(seq(h)).rank)
                .thenComparingInt(h -> -levelOf(h.entry()))
                .thenComparingInt(h -> h.entry().headword().length())
                .thenComparingLong(DictService::seq));

        // JMdict 里同形同读、意思也一样的两条（スイート：sweet 和 suite 配上了同一份中文）只留一条
        Set<String> seen = new HashSet<>();
        List<DictViews.Hit> out = new ArrayList<>();
        for (DictViews.Hit hit : hits) {
            DictViews.Word w = hit.entry();
            String meaning = String.join("；", w.senses().isEmpty() ? w.english() : w.senses());
            if (seen.add(w.headword() + "|" + w.reading() + "|" + meaning)) out.add(hit);
            if (out.size() == LIMIT) break;
        }
        return out;
    }

    /**
     * 全是汉字的查询，靠写法对上的怎么算：前缀（「吃」→ 吃驚）72 降到 60，排在按意思整个对上（62 起）的下面、
     * 按意思前缀（50 起）的上面；生僻词再减 42。原样对上的常用词还是 100（打「学校」出学校）。
     */
    static int hanziKeyScore(int score, int rank) {
        int base = score == 72 ? 60 : score;
        return rank == RARE ? base - RARE_PENALTY : base;
    }

    /**
     * 按意思对上的词再加几分（0～9）：考纲 N5 +4 … N2 +1；常用词 +2；
     * 整个对上时，对上的是第一个义项 +3、第二个 +2、第三个 +1。
     */
    static int relevance(DictViews.Word word, Set<String> terms, boolean exact) {
        int bonus = Math.max(0, levelOf(word) - 1) + (word.common() ? 2 : 0);
        if (exact) {
            List<String> senses = word.senses();
            boolean latin = terms.stream().allMatch(t -> LATIN.matcher(t).matches());
            for (int i = 0; !latin && i < Math.min(3, senses.size()); i++) {
                if (DictImport.chineseTerms(senses.get(i)).stream().anyMatch(terms::contains)) {
                    bonus += 3 - i;
                    break;
                }
            }
            if (latin) {
                List<String> english = word.english();
                for (int i = 0; i < Math.min(3, english.size()); i++) {
                    // 一条英文义项是「cute; adorable」这样分号连起来的几个词
                    if (Arrays.stream(english.get(i).split(";"))
                            .flatMap(g -> DictImport.englishTerms(g.strip()).stream()).anyMatch(terms::contains)) {
                        bonus += 3 - i;
                        break;
                    }
                }
            }
        }
        return bonus;
    }

    /** JLPT 级别的数字（5 = N5，越大越简单），没有考纲是 0 */
    private static int levelOf(DictViews.Word word) {
        return word.level() == null ? 0 : word.level();
    }

    private static long seq(DictViews.Hit hit) {
        return Long.parseLong(hit.entry().id().substring(1));
    }

    /** 前端条目 id 是 'j' + JMdict 序号 */
    public Optional<DictViews.Word> find(String id) {
        if (id == null || !id.matches("j\\d{1,12}")) return Optional.empty();
        long seq = Long.parseLong(id.substring(1));
        return Optional.ofNullable(load(List.of(seq)).get(seq)).map(Row::word);
    }

    /** 词库多大：辞書页底下那行。表只在导入时变，记五分钟 */
    public DictViews.Summary summary() {
        long now = System.currentTimeMillis();
        DictViews.Summary s = summary;
        if (s == null || now - summaryAt > 300_000) {
            s = jdbc.queryForObject(
                    "select count(*), count(*) filter (where jsonb_array_length(senses) > 0) from dict_word",
                    (rs, n) -> new DictViews.Summary(rs.getLong(1), rs.getLong(2)));
            summary = s;
            summaryAt = now;
        }
        return s;
    }

    private record Row(DictViews.Word word, int rank) {
    }

    private Map<Long, Row> load(Collection<Long> ids) {
        Map<Long, Row> rows = new HashMap<>();
        List<Long> idList = List.copyOf(ids);
        jdbc.query("""
                        select id, headword, reading, spellings, pos, conjugation, transitivity, level, common, rank,
                               senses, english, examples
                        from dict_word where id = any(?)
                        """,
                ps -> ps.setArray(1, ps.getConnection().createArrayOf("bigint", idList.toArray())),
                (RowCallbackHandler) rs -> rows.put(rs.getLong("id"), new Row(toWord(rs), rs.getInt("rank"))));
        return rows;
    }

    private DictViews.Word toWord(ResultSet rs) throws SQLException {
        int level = rs.getInt("level");
        Integer lvl = rs.wasNull() ? null : level;
        String[] spellings = (String[]) rs.getArray("spellings").getArray();
        List<DictViews.Example> examples = new ArrayList<>();
        for (JsonNode e : json.readTree(rs.getString("examples"))) {
            examples.add(new DictViews.Example(e.path("ja").asString(), e.path("zh").asString()));
        }
        return new DictViews.Word("word", "j" + rs.getLong("id"), rs.getString("headword"), rs.getString("reading"),
                rs.getString("pos"), rs.getString("conjugation"), rs.getString("transitivity"), lvl,
                strings(rs.getString("senses")), strings(rs.getString("english")), List.of(spellings), examples,
                rs.getBoolean("common"), "jmdict");
    }

    private List<String> strings(String array) {
        List<String> out = new ArrayList<>();
        for (JsonNode n : json.readTree(array)) out.add(n.asString());
        return out;
    }

    /** 记下这个词从哪条路对上、多少分；同一条路（同一种 gloss）只留分高的 */
    private static void bump(Map<Long, List<Score>> scores, long id, int score, String via, Gloss gloss) {
        List<Score> list = scores.computeIfAbsent(id, k -> new ArrayList<>(2));
        for (int i = 0; i < list.size(); i++) {
            Score old = list.get(i);
            if (old.gloss() == gloss) {
                if (score > old.score()) list.set(i, new Score(score, via, gloss));
                return;
            }
        }
        list.add(new Score(score, via, gloss));
    }

    private static Array textArray(java.sql.Connection connection, List<String> values) throws SQLException {
        return connection.createArrayOf("text", values.toArray());
    }

    private static String escapeLike(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}

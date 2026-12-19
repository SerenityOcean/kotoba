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
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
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
 */
@Service
public class DictService {

    static final int LIMIT = 30;
    private static final int PREFIX_LIMIT = 40;
    private static final int MAX_FORM_LENGTH = 40;

    private static final Pattern CJK = Pattern.compile("[\\u4e00-\\u9fff]");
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

    private record Score(int score, String via) {
    }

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

        Map<Long, Score> scores = new HashMap<>();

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
                    bump(scores, rs.getLong(2), direct.contains(key) ? 100 : 92, direct.contains(key) ? null : i.via());
                });

        // 前缀：打「あざ」出「鮮やか」
        for (String key : direct) {
            jdbc.query("""
                            select k.word_id from dict_key k join dict_word w on w.id = k.word_id
                            where k.key like ? escape '\\' and k.key <> ?
                            order by w.rank, length(k.key), w.id limit ?
                            """,
                    (RowCallbackHandler) rs -> bump(scores, rs.getLong(1), 72, null),
                    escapeLike(key) + "%", key, PREFIX_LIMIT);
        }

        // 按意思：中文（可爱 → かわいい），或者整个英文词（cute）
        String gloss = DictText.glossKey(raw);
        boolean chinese = CJK.matcher(gloss).find();
        if (chinese || LATIN.matcher(gloss).matches()) {
            Set<String> terms = new LinkedHashSet<>();
            terms.add(gloss);
            if (chinese) terms.add(CHINESE_TAIL.matcher(gloss).replaceFirst(""));
            terms.remove("");
            List<String> termList = List.copyOf(terms);
            int exactScore = chinese ? 62 : 48;
            jdbc.query("select word_id from dict_gloss where term = any(?)",
                    ps -> ps.setArray(1, textArray(ps.getConnection(), termList)),
                    (RowCallbackHandler) rs -> bump(scores, rs.getLong(1), exactScore, null));
            if (chinese) {
                for (String term : termList) {
                    jdbc.query("""
                                    select g.word_id from dict_gloss g join dict_word w on w.id = g.word_id
                                    where g.term like ? escape '\\' and g.term <> ?
                                    order by w.rank, length(g.term), w.id limit ?
                                    """,
                            (RowCallbackHandler) rs -> bump(scores, rs.getLong(1), 50, null),
                            escapeLike(term) + "%", term, PREFIX_LIMIT);
                }
            }
        }

        if (scores.isEmpty()) return List.of();
        Map<Long, Row> rows = load(scores.keySet());
        return scores.entrySet().stream()
                .filter(e -> rows.containsKey(e.getKey()))
                .sorted(Comparator.<Map.Entry<Long, Score>>comparingInt(e -> -e.getValue().score())
                        .thenComparingInt(e -> rows.get(e.getKey()).rank)
                        .thenComparingInt(e -> rows.get(e.getKey()).word.headword().length())
                        .thenComparingLong(Map.Entry::getKey))
                .limit(LIMIT)
                .map(e -> new DictViews.Hit(rows.get(e.getKey()).word, e.getValue().score(), e.getValue().via()))
                .toList();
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

    private static void bump(Map<Long, Score> scores, long id, int score, String via) {
        Score old = scores.get(id);
        if (old == null || score > old.score()) scores.put(id, new Score(score, via));
    }

    private static Array textArray(java.sql.Connection connection, List<String> values) throws SQLException {
        return connection.createArrayOf("text", values.toArray());
    }

    private static String escapeLike(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}

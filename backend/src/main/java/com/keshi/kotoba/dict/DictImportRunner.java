package com.keshi.kotoba.dict;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Types;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * 把词典数据导进 dict_word / dict_key / dict_gloss / dict_hanzi。平时不跑，带上
 * {@code --kotoba.dict.import-dir=目录} 启动时才跑，跑完就退出。会话那些组件要网页环境，
 * 所以照常起服务，只是端口随便给一个（{@code --server.port=0}），不和正在跑的后端抢 8080：
 *
 * <pre>
 * java -Xmx3g -jar kotoba.jar --kotoba.dict.import-dir=data/dict --server.port=0
 * </pre>
 *
 * 目录里放这些（文件名按开头认）：
 * <ul>
 *   <li>{@code jmdict-eng-*.json}：JMdict，© Electronic Dictionary Research and Development Group，CC BY-SA 4.0，
 *       用的是 scriptin/jmdict-simplified 转好的 JSON</li>
 *   <li>{@code kaikki*.jsonl}：中文维基词典的日语词条（kaikki.org 抽取），CC BY-SA；可以放好几份</li>
 *   <li>{@code n1.csv}…{@code n5.csv}：JLPT 词表（Jonathan Waller，CC BY；stephenmk/yomitan-jlpt-vocab 按 JMdict 序号整理）</li>
 *   <li>{@code TSCharacters.txt}：OpenCC 的繁转简字表，Apache 2.0；没有就不转</li>
 *   <li>{@code JPShinjitaiCharacters.txt}：OpenCC 的日本新字体表，Apache 2.0；和上面那张一起把日文写法换成简体（dict_hanzi）</li>
 * </ul>
 * 另外还读仓库里的 {@code resources/dict/basic-zh.tsv}：基础词的中文释义，由 AI 撰写。
 *
 * 四张表整个换掉，在一个事务里：导入途中查词照常用旧的，提交之后一下子换成新的。
 */
@Component
@ConditionalOnProperty("kotoba.dict.import-dir")
class DictImportRunner implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DictImportRunner.class);
    private static final int BATCH = 2000;
    private static final String BASIC = "/dict/basic-zh.tsv";

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final ObjectMapper json;
    private final ConfigurableApplicationContext context;
    private final Path dir;
    private final boolean exitAfter;

    DictImportRunner(JdbcTemplate jdbc, TransactionTemplate tx, ObjectMapper json,
                     ConfigurableApplicationContext context,
                     @Value("${kotoba.dict.import-dir}") String dir,
                     @Value("${kotoba.dict.exit-after-import:true}") boolean exitAfter) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.json = json;
        this.context = context;
        this.dir = Path.of(dir);
        this.exitAfter = exitAfter;
    }

    @Override
    public void run(ApplicationArguments args) {
        DictImport data = read(dir, json);
        write(data);
        if (exitAfter) {
            System.exit(SpringApplication.exit(context, () -> 0));
        }
    }

    static DictImport read(Path dir, ObjectMapper json) {
        DictImport data = new DictImport(json);
        List<Path> files = list(dir);

        // 两张字表要在读 JMdict 之前读好：读词条时就把写法换成简体记下来
        files.stream().filter(f -> name(f).equals("TSCharacters.txt")).findFirst().ifPresent(data::readSimplifiedTable);
        files.stream().filter(f -> name(f).equals("JPShinjitaiCharacters.txt")).findFirst()
                .ifPresentOrElse(data::readShinjitaiTable,
                        () -> log.warn("目录里没有 JPShinjitaiCharacters.txt：日本新字体（経、図……）换不成简体，打简体查不到这些词"));

        Path jmdict = files.stream().filter(f -> name(f).startsWith("jmdict") && name(f).endsWith(".json"))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("目录里没有 jmdict-*.json：" + dir.toAbsolutePath()));
        log.info("读 JMdict：{}", jmdict.getFileName());
        data.readJmdict(jmdict);
        log.info("JMdict {} 条", data.words().size());

        for (int level = 1; level <= 5; level++) {
            Path csv = dir.resolve("n" + level + ".csv");
            if (Files.exists(csv)) data.readJlpt(csv, level);
        }

        for (Path f : files) {
            if (name(f).startsWith("kaikki") && name(f).endsWith(".jsonl")) {
                log.info("读维基词典：{}", f.getFileName());
                data.readWiktionary(f);
            }
        }
        log.info("基础词的中文释义换了 {} 个", data.readBasic(basicLines()));
        long withChinese = data.words().values().stream().filter(w -> !w.senses.isEmpty()).count();
        long withLevel = data.words().values().stream().filter(w -> w.level != null).count();
        log.info("维基词典挂上 {} 条、没对上 {} 条；有中文释义的词 {}，有 JLPT 级别的 {}",
                data.wiktionaryMatched, data.wiktionarySkipped, withChinese, withLevel);
        return data;
    }

    /** 跟着代码走的那份基础词释义，不在导入目录里 */
    static List<String> basicLines() {
        try (InputStream in = DictImportRunner.class.getResourceAsStream(BASIC)) {
            if (in == null) throw new IllegalStateException("找不到 " + BASIC);
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    void write(DictImport data) {
        List<DictImport.Word> words = new ArrayList<>(data.words().values());
        tx.executeWithoutResult(status -> {
            jdbc.execute("truncate dict_hanzi, dict_gloss, dict_key, dict_word");
            insert(words);
        });
        log.info("词库写好了：{} 条", words.size());
    }

    /** 只插不清：write 先清表再调它；测试拿它插几条自己的 */
    void insert(List<DictImport.Word> words) {
        for (int i = 0; i < words.size(); i += BATCH) {
            List<DictImport.Word> batch = words.subList(i, Math.min(words.size(), i + BATCH));
            insertWords(batch);
            insertKeys(batch);
            insertGlosses(batch);
            insertHanzi(batch);
        }
    }

    private void insertHanzi(List<DictImport.Word> batch) {
        List<Object[]> rows = new ArrayList<>();
        for (DictImport.Word w : batch) for (String key : w.hanzi) rows.add(new Object[]{key, w.id});
        jdbc.batchUpdate("insert into dict_hanzi (key, word_id) values (?, ?)", rows);
    }

    private void insertWords(List<DictImport.Word> batch) {
        jdbc.batchUpdate("""
                insert into dict_word (id, headword, reading, spellings, pos, conjugation, transitivity, level,
                                       common, rank, senses, english, examples)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?::jsonb)
                """, batch, batch.size(), (ps, w) -> {
            ps.setLong(1, w.id);
            ps.setString(2, w.headword);
            ps.setString(3, w.reading);
            ps.setArray(4, ps.getConnection().createArrayOf("text", w.spellings.toArray()));
            ps.setString(5, w.pos);
            ps.setString(6, w.conjugation);
            ps.setString(7, w.transitivity);
            if (w.level == null) ps.setNull(8, Types.SMALLINT);
            else ps.setShort(8, w.level.shortValue());
            ps.setBoolean(9, w.common);
            ps.setShort(10, (short) w.rank());
            ps.setString(11, json.writeValueAsString(w.senses));
            ps.setString(12, json.writeValueAsString(w.english));
            ps.setString(13, json.writeValueAsString(
                    w.examples.stream().map(e -> Map.of("ja", e.ja(), "zh", e.zh())).toList()));
        });
    }

    private void insertKeys(List<DictImport.Word> batch) {
        List<Object[]> rows = new ArrayList<>();
        for (DictImport.Word w : batch) for (String key : w.keys) rows.add(new Object[]{key, w.id});
        jdbc.batchUpdate("insert into dict_key (key, word_id) values (?, ?)", rows);
    }

    private void insertGlosses(List<DictImport.Word> batch) {
        List<Object[]> rows = new ArrayList<>();
        for (DictImport.Word w : batch) for (String term : w.glossTerms()) rows.add(new Object[]{term, w.id});
        jdbc.batchUpdate("insert into dict_gloss (term, word_id) values (?, ?)", rows);
    }

    private static List<Path> list(Path dir) {
        try (Stream<Path> files = Files.list(dir)) {
            return files.sorted().toList();
        } catch (IOException e) {
            throw new UncheckedIOException("读不了目录 " + dir.toAbsolutePath(), e);
        }
    }

    private static String name(Path file) {
        return file.getFileName().toString();
    }
}

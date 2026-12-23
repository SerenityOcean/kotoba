package com.keshi.kotoba.dict;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.ObjectReader;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 把几份开放的词典数据拼成辞書的词库。只解析、不碰数据库（写库在 {@link DictImportRunner}），
 * 所以能拿小样例文件单独测。
 *
 * <ul>
 *   <li>JMdict（jmdict-simplified 的 JSON 版）：词条的骨架 —— 写法、读音、词性、英文义项。</li>
 *   <li>中文维基词典的日语词条（kaikki.org 抽出来的 JSONL）：中文义项和带翻译的例句，
 *       按「写法 + 读音」挂到 JMdict 的词条上，挂不上、分不清是哪个同音词的丢掉。</li>
 *   <li>basic-zh.tsv（在仓库里）：几百个基础词的中文释义，由 AI 撰写，盖掉维基词典的。</li>
 *   <li>JLPT 词表（按 JMdict 序号列的 CSV）：N5～N1。</li>
 *   <li>OpenCC 的繁转简字表：维基词典的释义简繁混写，统一成简体。</li>
 *   <li>OpenCC 的日本新字体表：和繁转简一起，把日文写法换成简体（経済 → 经济），打简体也查得到。</li>
 * </ul>
 */
final class DictImport {

    /** 一个词条在导入过程中的样子；读完 JMdict 之后中文释义、级别再往上加 */
    static final class Word {
        final long id;
        final String headword;
        final String reading;
        final List<String> spellings;
        final String pos;
        final String conjugation;
        final String transitivity;
        final boolean common;
        final List<String> english;
        final List<String> englishTerms;
        /** 规范化过的写法和读音，查词用 */
        final Set<String> keys;
        /** 所有读音（规范化过），对维基词典的读音用 */
        final Set<String> readings;
        /** 带汉字的写法换成中文简体的样子（電車 → 电车），和原样一样的不记 */
        final Set<String> hanzi = new LinkedHashSet<>();
        Integer level;
        final List<String> senses = new ArrayList<>();
        final List<Example> examples = new ArrayList<>();

        Word(long id, String headword, String reading, List<String> spellings, String pos, String conjugation,
             String transitivity, boolean common, List<String> english, List<String> englishTerms,
             Set<String> keys, Set<String> readings) {
            this.id = id;
            this.headword = headword;
            this.reading = reading;
            this.spellings = spellings;
            this.pos = pos;
            this.conjugation = conjugation;
            this.transitivity = transitivity;
            this.common = common;
            this.english = english;
            this.englishTerms = englishTerms;
            this.keys = keys;
            this.readings = readings;
        }

        /** 0 常用且在考纲，1 常用，2 只在考纲，3 都不是 */
        int rank() {
            return (common ? 0 : 2) + (level != null ? 0 : 1);
        }

        /** 按意思反查的词：中文义项拆开，加上英文义项 */
        Set<String> glossTerms() {
            Set<String> terms = new LinkedHashSet<>();
            for (String sense : senses) terms.addAll(chineseTerms(sense));
            terms.addAll(englishTerms);
            return terms;
        }
    }

    record Example(String ja, String zh) {
    }

    /** 每个词最多留几条中文义项、几个例句：详情页放得下，列表里也不至于一大段 */
    static final int MAX_SENSES = 8;
    static final int MAX_EXAMPLES = 3;

    private final ObjectMapper json;
    private final Map<Integer, String> simplified = new HashMap<>();
    /** 日本新字体 → 繁体（JPShinjitaiCharacters.txt）：経 → 經 */
    private final Map<Integer, String> japaneseToTraditional = new HashMap<>();
    private final Map<Long, Word> words = new LinkedHashMap<>();
    /** 规范化的写法 → 有这个写法的词条 */
    private final Map<String, List<Word>> byForm = new HashMap<>();

    int wiktionaryMatched;
    int wiktionarySkipped;

    DictImport(ObjectMapper json) {
        this.json = json;
    }

    Map<Long, Word> words() {
        return words;
    }

    // ---- 繁转简 ---------------------------------------------------------------

    /** TSCharacters.txt：一行「繁<Tab>简 [别的简体写法…]」，取第一个 */
    void readSimplifiedTable(Path file) {
        for (String line : lines(file)) {
            if (line.isBlank() || line.startsWith("#")) continue;
            String[] parts = line.split("\t");
            if (parts.length < 2) continue;
            String from = parts[0].strip();
            String to = parts[1].strip().split("\\s+")[0];
            if (from.codePointCount(0, from.length()) == 1 && !to.isEmpty()) {
                simplified.put(from.codePointAt(0), to);
            }
        }
    }

    String simplify(String text) {
        return DictText.toSimplified(text, simplified);
    }

    /**
     * JPShinjitaiCharacters.txt：一行「日本新字体<Tab>繁体 [别的写法…]」（学→學、経→經、図→圖）。
     * 日文写法换简体时先换回繁体再繁转简：経 → 經 → 经。取第一个和新字体不一样的写法。
     */
    void readShinjitaiTable(Path file) {
        for (String line : lines(file)) {
            if (line.isBlank() || line.startsWith("#")) continue;
            String[] parts = line.split("\t");
            if (parts.length < 2) continue;
            String shinjitai = parts[0].strip();
            if (shinjitai.codePointCount(0, shinjitai.length()) != 1) continue;
            for (String traditional : parts[1].strip().split("\\s+")) {
                if (traditional.codePointCount(0, traditional.length()) == 1 && !traditional.equals(shinjitai)) {
                    japaneseToTraditional.putIfAbsent(shinjitai.codePointAt(0), traditional);
                    break;
                }
            }
        }
    }

    /**
     * 日文写法换成中文简体：電車 → 电车（繁转简直接有）、経済 → 经济（新字体先换回繁体）、
     * 学校 → 学校（本来就一样）。两张表都没有的字照原样。
     */
    String hanziOf(String japanese) {
        StringBuilder out = new StringBuilder(japanese.length());
        japanese.codePoints().forEach(cp -> {
            String s = simplified.get(cp);
            if (s == null) {
                String traditional = japaneseToTraditional.get(cp);
                if (traditional != null) s = simplified.getOrDefault(traditional.codePointAt(0), traditional);
            }
            if (s != null) out.append(s);
            else out.appendCodePoint(cp);
        });
        return out.toString();
    }

    // ---- JMdict ---------------------------------------------------------------

    /** jmdict-simplified 的 JSON：{ ..., "words": [ {...}, ... ] }，词条一个个流式读，不整个读进内存 */
    void readJmdict(Path file) {
        // 一个个词条从同一个流里读成树：后面还有别的词条，所以不能要求读完就到头
        ObjectReader reader = json.readerFor(JsonNode.class).without(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
        try (JsonParser parser = json.createParser(file.toFile())) {
            while (parser.nextToken() != null) {
                if (parser.currentToken() == JsonToken.PROPERTY_NAME && "words".equals(parser.currentName())) {
                    parser.nextToken();
                    while (parser.nextToken() == JsonToken.START_OBJECT) {
                        JsonNode node = reader.readValue(parser);
                        Word word = fromJmdict(node);
                        if (word != null) add(word);
                    }
                }
            }
        }
    }

    private void add(Word word) {
        words.put(word.id, word);
        for (String key : word.keys) {
            byForm.computeIfAbsent(key, k -> new ArrayList<>(1)).add(word);
            // 带汉字的写法再记一份简体的样子，和原样不一样才记
            if (DictText.hasCjk(key)) {
                String hanzi = hanziOf(key);
                if (!word.keys.contains(hanzi)) word.hanzi.add(hanzi);
            }
        }
    }

    static Word fromJmdict(JsonNode node) {
        long id = Long.parseLong(node.path("id").asString());
        List<JsonNode> kanji = list(node.path("kanji"));
        List<JsonNode> kana = list(node.path("kana"));
        List<JsonNode> senses = list(node.path("sense"));
        if (kana.isEmpty() || senses.isEmpty()) return null;

        // 「sK / sk」只是查得到的写法（常见的错写之类），不拿来显示
        List<String> shownKanji = kanji.stream().filter(k -> !hasTag(k.path("tags"), "sK"))
                .map(k -> k.path("text").asString()).toList();
        List<JsonNode> shownKana = kana.stream().filter(k -> !hasTag(k.path("tags"), "sk")).toList();
        if (shownKana.isEmpty()) shownKana = kana;

        // 第一个义项标着 uk（通常写假名）的词，词形就用假名：かわいい，不是可愛い
        boolean usuallyKana = hasTag(senses.getFirst().path("misc"), "uk");
        String headword = !usuallyKana && !shownKanji.isEmpty()
                ? shownKanji.getFirst()
                : shownKana.getFirst().path("text").asString();

        String reading = shownKana.getFirst().path("text").asString();
        if (!shownKanji.isEmpty() && !usuallyKana) {
            for (JsonNode k : shownKana) {
                JsonNode applies = k.path("appliesToKanji");
                if (hasTag(applies, "*") || hasTag(applies, headword)) {
                    reading = k.path("text").asString();
                    break;
                }
            }
        }

        Set<String> spellings = new LinkedHashSet<>(shownKanji);
        shownKana.forEach(k -> spellings.add(k.path("text").asString()));
        spellings.remove(headword);
        spellings.remove(reading);

        Set<String> keys = new LinkedHashSet<>();
        Set<String> readings = new LinkedHashSet<>();
        kanji.forEach(k -> keys.add(DictText.normalize(k.path("text").asString())));
        kana.forEach(k -> {
            String r = DictText.normalize(k.path("text").asString());
            keys.add(r);
            readings.add(r);
        });
        keys.remove("");

        boolean common = kanji.stream().anyMatch(k -> k.path("common").asBoolean(false))
                || kana.stream().anyMatch(k -> k.path("common").asBoolean(false));

        Set<String> tags = new LinkedHashSet<>();
        for (JsonNode sense : senses) list(sense.path("partOfSpeech")).forEach(t -> tags.add(t.asString()));
        List<String> firstTags = list(senses.getFirst().path("partOfSpeech")).stream().map(JsonNode::asString).toList();

        List<String> english = new ArrayList<>();
        Set<String> englishTerms = new LinkedHashSet<>();
        for (JsonNode sense : senses) {
            List<String> glosses = new ArrayList<>();
            for (JsonNode gloss : list(sense.path("gloss"))) {
                String lang = gloss.path("lang").asString("eng");
                if (!lang.equals("eng")) continue;
                String text = gloss.path("text").asString().strip();
                if (text.isEmpty()) continue;
                glosses.add(text);
                englishTerms.addAll(englishTerms(text));
            }
            if (!glosses.isEmpty()) english.add(String.join("; ", glosses));
        }

        return new Word(id, headword, reading, List.copyOf(spellings), posLabel(tags), conjugation(firstTags),
                transitivity(tags), common, english, List.copyOf(englishTerms), keys, readings);
    }

    /** JMdict 的词性标签 → 写给人看的，和样例词库一个说法 */
    static String posLabel(Set<String> tags) {
        Set<String> labels = new LinkedHashSet<>();
        boolean noun = tags.stream().anyMatch(t -> t.equals("n") || t.equals("n-adv") || t.equals("n-t"));
        for (String tag : tags) {
            String label = switch (tag) {
                case "n", "n-adv", "n-t", "n-pr" -> "名词";
                case "pn" -> "代词";
                case "v1", "v1-s" -> "一段动词";
                case "vs", "vs-i", "vs-s", "vs-c" -> "サ变动词";
                case "vk" -> "カ变动词";
                case "vz" -> "ザ变动词";
                case "adj-i", "adj-ix" -> "い形容词";
                case "adj-na" -> "な形容词";
                case "adj-pn" -> "连体词";
                case "adj-no" -> noun ? null : "名词";
                case "adv", "adv-to" -> "副词";
                case "prt" -> "助词";
                case "conj" -> "接续词";
                case "int" -> "感叹词";
                case "aux", "aux-v", "aux-adj", "cop" -> "助动词";
                case "exp" -> "惯用语";
                case "pref" -> "前缀";
                case "suf", "n-suf" -> "后缀";
                case "n-pref" -> "前缀";
                case "ctr" -> "量词";
                case "num" -> "数词";
                default -> tag.startsWith("v5") || tag.startsWith("v4") ? "五段动词" : null;
            };
            if (label != null) labels.add(label);
        }
        if (labels.isEmpty()) return "词";
        return String.join("・", labels.stream().limit(3).toList());
    }

    /** 活用类型看第一个义项：动词优先，其次形容词，最后才是「名词加する」 */
    static String conjugation(List<String> tags) {
        for (String t : tags) {
            if (t.startsWith("v5")) return "v5";
            if (t.equals("v1") || t.equals("v1-s")) return "v1";
            if (t.equals("vk")) return "vk";
            if (t.equals("vs-i") || t.equals("vs-s")) return "vs";
        }
        for (String t : tags) {
            if (t.equals("adj-i") || t.equals("adj-ix")) return "adj-i";
            if (t.equals("adj-na")) return "adj-na";
        }
        return tags.contains("vs") ? "vs" : null;
    }

    static String transitivity(Set<String> tags) {
        boolean vi = tags.contains("vi");
        boolean vt = tags.contains("vt");
        if (vi == vt) return null;
        return vi ? "自" : "他";
    }

    // ---- JLPT ---------------------------------------------------------------

    /** jmdict_seq,kana,kanji,waller_definition；一个词出现在好几级时取最低的那级（N5 最先学） */
    void readJlpt(Path file, int level) {
        boolean header = true;
        for (String line : lines(file)) {
            if (header) {
                header = false;
                continue;
            }
            int comma = line.indexOf(',');
            if (comma <= 0) continue;
            try {
                Word word = words.get(Long.parseLong(line.substring(0, comma).strip()));
                if (word != null && (word.level == null || level > word.level)) word.level = level;
            } catch (NumberFormatException ignored) {
                // 表里偶尔有空行、注释
            }
        }
    }

    // ---- 中文维基词典 -------------------------------------------------------

    /** 这些「词性」不是词：罗马字转写、单字、跳转页 */
    private static final Set<String> NOT_WORDS = Set.of("romanization", "character", "soft-redirect", "syllable",
            "symbol", "punct");

    /** 只是「××的舊字體」「××的另一種寫法」的义项，没有意思可看 */
    private static final Set<String> REFERENCE_TAGS = Set.of("form-of", "alt-of", "no-gloss");

    /** 一行一条，九十多兆，一行行读，不整个读进内存 */
    void readWiktionary(Path file) {
        try (BufferedReader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.isBlank()) readWiktionaryRecord(json.readTree(line));
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    void readWiktionaryRecord(JsonNode record) {
        if (!"ja".equals(record.path("lang_code").asString())) return;
        if (NOT_WORDS.contains(record.path("pos").asString())) return;
        List<Word> targets = match(record);
        if (targets.isEmpty()) {
            wiktionarySkipped++;
            return;
        }
        wiktionaryMatched++;
        String page = record.path("word").asString();
        boolean kanaPage = DictText.hasKana(page) && !DictText.hasCjk(page);
        for (JsonNode sense : list(record.path("senses"))) {
            JsonNode tags = sense.path("tags");
            if (REFERENCE_TAGS.stream().anyMatch(t -> hasTag(tags, t))) continue;
            // 多层的义项是 [上位义, 本义]，最后一个是这一条自己的
            List<String> glosses = list(sense.path("glosses")).stream().map(JsonNode::asString).toList();
            if (glosses.isEmpty()) continue;
            Owned owned = kanaPage ? ownersOnKanaPage(page, glosses, targets) : new Owned(targets, glosses.getLast());
            String gloss = cleanGloss(simplify(owned.gloss()));
            if (gloss.contains(PLACEHOLDER)) continue;
            for (Word word : owned.words()) {
                if (!gloss.isEmpty() && word.senses.size() < MAX_SENSES && !word.senses.contains(gloss)) {
                    word.senses.add(gloss);
                }
            }
            for (JsonNode example : list(sense.path("examples"))) {
                Example ex = example(example);
                if (ex == null) continue;
                for (Word word : owned.words()) {
                    if (word.examples.size() < MAX_EXAMPLES && !word.examples.contains(ex)) word.examples.add(ex);
                }
            }
        }
    }

    /** 「（以下词条尚未创建：赤撞木鮫。）」：维基词典的占位，不是释义。繁转简之后再比 */
    private static final String PLACEHOLDER = "尚未创建";

    // ---- 只写假名的页面 -----------------------------------------------------

    /** 一个义项归哪些词条，以及去掉写法标记之后的释义 */
    private record Owned(List<Word> words, String gloss) {
    }

    /** 义项上标的写法；rest 是去掉标记剩下的释义 */
    private record Mark(List<String> forms, String rest) {
    }

    /**
     * 只写假名的页面（「とき」）对得上所有同音词，不能把释义给每一个，不然「時」就成了「斋；朱鹭」。
     * 义项标了写法的（「目，眼： 眼睛」）只给有那个写法的词条；没标的，只有一个词条就给它，
     * 有好几个就只给词形本来就是这个假名的。都不符合就不给：宁可没有中文，不要错的中文。
     */
    private Owned ownersOnKanaPage(String page, List<String> glosses, List<Word> targets) {
        String own = glosses.getLast();
        // 写法多半标在义项自己身上，也有标在上位义里的：[「【塵】」, 「塵埃，垃圾」]
        for (int i = glosses.size() - 1; i >= 0; i--) {
            Mark mark = mark(glosses.get(i));
            if (mark == null) continue;
            List<Word> spelt = speltAs(mark.forms(), targets);
            if (!spelt.isEmpty()) return new Owned(spelt, i == glosses.size() - 1 ? mark.rest() : own);
            if (looksLikeSpelling(mark.forms(), page)) {
                // 说的是 JMdict 里没对上的词（「啓之，慶司： 男性人名」不是「広し」）；
                // 唯一的词条本来就写假名时，多半只是 JMdict 没收这个写法，照旧给它
                boolean kanaWord = targets.size() == 1
                        && DictText.normalize(targets.getFirst().headword).equals(DictText.normalize(page));
                return new Owned(kanaWord ? targets : List.of(), own);
            }
        }
        if (targets.size() == 1) return new Owned(targets, own);
        return new Owned(targets.stream().filter(w -> w.headword.equals(page)).toList(), own);
    }

    private static final String FORM_CHARS = "\\p{IsHan}\\p{IsHiragana}\\p{IsKatakana}ー";
    private static final String FORM_SEPARATORS = "、，,・·•／/ ";
    /** 「目，眼： 眼睛」 */
    private static final Pattern COLON_MARK = Pattern.compile(
            "^([" + FORM_CHARS + FORM_SEPARATORS + "]+)[：:]\\s*(.*)$", Pattern.DOTALL);
    /** 「【塵】」「（他五）【濯ぐ】漂洗，涮」 */
    private static final Pattern BRACKET_MARK = Pattern.compile(
            "^((?:[（(][^）)]*[）)]\\s*)*)【([" + FORM_CHARS + FORM_SEPARATORS + "]+)】\\s*[：:]?\\s*(.*)$", Pattern.DOTALL);
    private static final Pattern FORM_SPLIT = Pattern.compile("[" + FORM_SEPARATORS + "]+");

    /** 要在繁转简之前认：「時： 时间」转过之后是「时」，就和日文写法对不上了 */
    private static Mark mark(String gloss) {
        var colon = COLON_MARK.matcher(gloss);
        if (colon.matches()) return new Mark(forms(colon.group(1)), colon.group(2));
        var bracket = BRACKET_MARK.matcher(gloss);
        if (bracket.matches()) return new Mark(forms(bracket.group(2)), bracket.group(1) + bracket.group(3));
        return null;
    }

    private static List<String> forms(String marked) {
        return FORM_SPLIT.splitAsStream(marked).filter(f -> !f.isEmpty()).toList();
    }

    /** 有其中某个写法的词条；字形完全一样的优先，没有再按简体比（「【荚】豆荚」是「莢」） */
    private List<Word> speltAs(List<String> forms, List<Word> targets) {
        List<Word> exact = targets.stream().filter(w -> forms.stream().anyMatch(f -> hasHan(f)
                ? w.keys.contains(DictText.normalize(f))
                // 假名的写法人人都有，只认词形就是它的：「ホテル： 饭店」不是「火照る」
                : w.headword.equals(f))).toList();
        if (!exact.isEmpty()) return exact;
        return targets.stream().filter(w -> forms.stream().filter(DictImport::hasHan)
                .map(f -> hanziOf(DictText.normalize(f)))
                .anyMatch(h -> w.hanzi.contains(h) || w.keys.contains(h))).toList();
    }

    /**
     * 没有词条对得上的标记，是别的写法，还是「表示程度：」「【音樂】」这样的说明。
     * 写法不会比读音长；片假名的页面是外来语，冒号、括号里的汉字都是说明。
     */
    private static boolean looksLikeSpelling(List<String> forms, String page) {
        if (page.equals(DictText.toHiragana(page))) {
            return forms.stream().anyMatch(DictImport::hasHan)
                    && forms.stream().allMatch(f -> f.codePointCount(0, f.length()) <= page.length());
        }
        return false;
    }

    /** 比 {@link DictText#hasCjk} 宽：扩展区的字（𩺊）也算 */
    private static boolean hasHan(String text) {
        return text.codePoints().anyMatch(cp -> Character.UnicodeScript.of(cp) == Character.UnicodeScript.HAN);
    }

    /**
     * 维基词典的一条挂到哪些 JMdict 词条上：写法要对上，读音（从注音拼出来）也要对上；
     * 没有注音的（多半是假名词）只要写法唯一就挂。只写假名的页面会对上所有同音词，
     * 哪个义项归哪个词由 {@link #ownersOnKanaPage} 再分。
     */
    List<Word> match(JsonNode record) {
        String word = record.path("word").asString();
        String canonical = word;
        JsonNode ruby = null;
        for (JsonNode form : list(record.path("forms"))) {
            if (hasTag(form.path("tags"), "canonical")) {
                canonical = form.path("form").asString(word);
                ruby = form.path("ruby");
                break;
            }
        }
        // 动词的规范形写成「解体する」，JMdict 里是「解体」
        if (canonical.endsWith("する") && !word.endsWith("する")) {
            canonical = canonical.substring(0, canonical.length() - 2);
        }
        // 抽取偶尔把别的词挂在这一页下（「先生」页里的「教師」）：规范形和词对不上的整条不要
        if (!DictText.normalize(canonical).equals(DictText.normalize(word))) return List.of();
        List<Word> candidates = byForm.getOrDefault(DictText.normalize(word), List.of());
        if (candidates.isEmpty()) return List.of();

        String reading = readingOf(canonical, ruby);
        if (reading == null) reading = readingInGloss(record);
        if (reading == null && DictText.hasKana(word) && !DictText.hasCjk(word)) reading = word;
        if (reading != null) {
            String r = DictText.normalize(reading);
            return candidates.stream().filter(w -> w.readings.contains(r)).toList();
        }
        if (candidates.size() == 1) return candidates;
        // 不知道读音、写法又有好几个词（先生：せんせい、せんじょう、シーサン）：只有一个常用的就是它
        List<Word> common = candidates.stream().filter(w -> w.common).toList();
        return common.size() == 1 ? common : List.of();
    }

    private static final Pattern GLOSS_READING = Pattern.compile("【([ぁ-ゖァ-ヺー]+)】");

    /** 老格式的条目把读音写在释义开头：「大臣【だいじん】\n大臣。」 */
    static String readingInGloss(JsonNode record) {
        for (JsonNode sense : list(record.path("senses"))) {
            for (JsonNode gloss : list(sense.path("glosses"))) {
                var m = GLOSS_READING.matcher(gloss.asString());
                if (m.find()) return m.group(1);
            }
        }
        return null;
    }

    /** 注音 [[底字, 读音], ...] 按顺序替换进写法里，拼出整个词的读音；对不上就算不知道 */
    static String readingOf(String form, JsonNode ruby) {
        if (ruby == null || !ruby.isArray() || ruby.isEmpty()) return null;
        StringBuilder out = new StringBuilder();
        int cursor = 0;
        for (JsonNode pair : ruby) {
            String base = pair.path(0).asString();
            String reading = pair.path(1).asString();
            int at = form.indexOf(base, cursor);
            if (base.isEmpty() || at < 0) return null;
            out.append(form, cursor, at).append(reading);
            cursor = at + base.length();
        }
        out.append(form.substring(cursor));
        String result = out.toString();
        return DictText.hasCjk(result) ? null : result;
    }

    private static final Pattern BRACKETED_READING = Pattern.compile("【[^】]*】");

    /** 「大臣【だいじん】\n大臣。」→「大臣」 */
    static String cleanGloss(String gloss) {
        String g = gloss;
        int newline = g.lastIndexOf('\n');
        if (newline >= 0) g = g.substring(newline + 1);
        g = BRACKETED_READING.matcher(g).replaceAll("").strip();
        g = unwiki(g);
        while (g.endsWith("。") || g.endsWith("；") || g.endsWith(";")) g = g.substring(0, g.length() - 1).strip();
        return g;
    }

    /**
     * 维基词典的链接偶尔没转干净：「[[立刻]]」「地方政府|地方政府]]名」「廉价，[便宜]]」都只留字面。
     * 「[接动词连体形下]」这种成对的方括号是用法说明，留着。
     */
    static String unwiki(String text) {
        String g = WIKI_LINK.matcher(text).replaceAll("$1");
        g = WIKI_LINK_TAIL.matcher(g).replaceAll("$1");
        g = g.replace("[[", "").replace("]]", "");
        if (g.chars().filter(c -> c == '[').count() != g.chars().filter(c -> c == ']').count()) {
            g = g.replace("[", "").replace("]", "");
        }
        return g;
    }

    private static final Pattern WIKI_LINK = Pattern.compile("\\[\\[(?:[^\\]|]*\\|)?([^\\]]*)\\]\\]");
    private static final Pattern WIKI_LINK_TAIL = Pattern.compile("[^\\s，,；;\\[\\]]*\\|([^\\]]*)\\]\\]");

    /** 带翻译的短例句才要；日文按注音写成站里的 漢字[かな] */
    Example example(JsonNode node) {
        String text = node.path("text").asString().strip();
        String translation = node.path("translation").asString().strip();
        if (text.isEmpty() || translation.isEmpty() || text.length() > 80) return null;
        if (!DictText.hasKana(text) && !DictText.hasCjk(text)) return null;
        return new Example(withRuby(text, node.path("ruby")), simplify(translation));
    }

    static String withRuby(String text, JsonNode ruby) {
        if (ruby == null || !ruby.isArray()) return text;
        StringBuilder out = new StringBuilder();
        int cursor = 0;
        for (JsonNode pair : ruby) {
            String base = pair.path(0).asString();
            String reading = DictText.toHiragana(pair.path(1).asString());
            // 底字只认汉字，和 reading.ts 的 RUBY 一样；「50」「お茶」这种整段的注音放掉
            if (!DictText.isRubyBase(base) || reading.isEmpty()) continue;
            int at = text.indexOf(base, cursor);
            if (at < 0) continue;
            // 前面紧挨着一个没注音的汉字时，加上括号会把它也算进底字里，读音就错了
            boolean afterRuby = at == cursor && !out.isEmpty() && out.charAt(out.length() - 1) == ']';
            if (at > 0 && DictText.isRubyBase(String.valueOf(text.charAt(at - 1))) && !afterRuby) continue;
            out.append(text, cursor, at + base.length()).append('[').append(reading).append(']');
            cursor = at + base.length();
        }
        out.append(text.substring(cursor));
        return out.toString();
    }

    // ---- 基础词的中文释义 ---------------------------------------------------

    /**
     * basic-zh.tsv：「序号<Tab>释义／释义[<Tab>去例句]」。要在维基词典之后读：整个换掉它的释义，
     * 标了「去例句」的连例句也去掉。返回换了几个词。
     */
    int readBasic(List<String> lines) {
        int replaced = 0;
        for (String line : lines) {
            if (line.isBlank() || line.startsWith("#")) continue;
            String[] parts = line.split("\t");
            Word word = words.get(Long.parseLong(parts[0].strip()));
            if (word == null) continue;
            word.senses.clear();
            word.senses.addAll(List.of(parts[1].strip().split("／")));
            if (parts.length > 2 && parts[2].strip().equals("去例句")) word.examples.clear();
            replaced++;
        }
        return replaced;
    }

    // ---- 拆反查用的词 -------------------------------------------------------

    private static final Pattern NOTES = Pattern.compile("〈[^〉]*〉|\\[[^\\]]*\\]");
    private static final Pattern PARENS = Pattern.compile("（[^）]*）|\\([^)]*\\)");
    private static final Pattern CHINESE_SPLIT = Pattern.compile("[，,；;、／/]");
    private static final Pattern QUOTES = Pattern.compile("[“”「」『』\"]");

    /** 「（尤指学生的）兼职工作；打工」→「兼职工作」「打工」 */
    static List<String> chineseTerms(String sense) {
        List<String> terms = new ArrayList<>();
        // 「〈谑〉」「〈医〉」这种语体、领域标签和「[接动词连体形下]」这种用法说明，显示时留着，反查时不算
        String bare = QUOTES.matcher(PARENS.matcher(NOTES.matcher(sense).replaceAll("")).replaceAll("")).replaceAll("");
        for (String part : CHINESE_SPLIT.split(bare)) {
            String term = DictText.glossKey(part);
            if (!term.isEmpty() && term.length() <= 20) terms.add(term);
        }
        return terms;
    }

    /** 「to meet (someone)」→「to meet」「meet」 */
    static List<String> englishTerms(String gloss) {
        String term = DictText.glossKey(PARENS.matcher(gloss).replaceAll(""));
        if (term.isEmpty() || term.length() > 40) return List.of();
        if (term.startsWith("to ") && term.length() > 3) return List.of(term, term.substring(3));
        return List.of(term);
    }

    // ---- 小工具 -------------------------------------------------------------

    private static boolean hasTag(JsonNode array, String tag) {
        for (JsonNode t : array) if (tag.equals(t.asString())) return true;
        return false;
    }

    private static List<JsonNode> list(JsonNode array) {
        List<JsonNode> out = new ArrayList<>();
        if (array != null && array.isArray()) array.forEach(out::add);
        return out;
    }

    private static List<String> lines(Path file) {
        try (BufferedReader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            return reader.lines().toList();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}

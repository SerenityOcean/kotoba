package com.keshi.kotoba.dict;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.BufferedWriter;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 用网站的 {@link DictImport} 读词典数据，把手机里要放的词一行一条写成 JSON，由 build.py 装进 SQLite。
 * 和它同一个包，才用得上那些包内可见的方法：两边的读音、释义、查词用的键因此总是一样的。
 */
final class Dump {
    /** 「目，眼： 眼睛」：假名页里标明了是哪几个写法的义项 */
    private static final Pattern SPELT = Pattern.compile("^([\\p{IsHan}\\p{IsHiragana}々、，,・／/ ]+)[：:]\\s*(.+)$");

    /**
     * 只写假名的页面（「とき」）对得上好几个同音词，DictImport 会把释义给每一个，「時」就成了「斋；朱鹭」。
     * 这里收回来：义项标了写法的只给那个写法，没标的只给本来就写假名的那个词。宁可没有中文，不要错的中文。
     */
    private static void read(DictImport data, JsonNode record) {
        String page = record.path("word").asString();
        if (DictText.hasCjk(page) || !"ja".equals(record.path("lang_code").asString())) {
            data.readWiktionaryRecord(record);
            return;
        }
        List<DictImport.Word> targets = data.match(record);
        List<List<String>> senses = targets.stream().map(w -> List.copyOf(w.senses)).toList();
        List<List<DictImport.Example>> examples = targets.stream().map(w -> List.copyOf(w.examples)).toList();
        data.readWiktionaryRecord(record);
        for (int i = 0; i < targets.size(); i++) {
            DictImport.Word w = targets.get(i);
            boolean own = targets.size() == 1 || w.headword.equals(page);
            List<String> added = List.copyOf(w.senses.subList(senses.get(i).size(), w.senses.size()));
            w.senses.retainAll(senses.get(i));
            for (String sense : added) {
                Matcher m = SPELT.matcher(sense);
                String kept = sense;
                if (m.matches() && DictText.hasCjk(m.group(1))) {
                    List<String> forms = List.of(m.group(1).split("[、，,・／/ ]+"));
                    kept = forms.stream().anyMatch(f -> f.equals(w.headword) || w.spellings.contains(f)) ? m.group(2) : null;
                } else if (!own) {
                    kept = null;
                }
                if (kept != null && !w.senses.contains(kept)) w.senses.add(kept);
            }
            if (!own) w.examples.retainAll(examples.get(i));
        }
    }

    public static void main(String[] args) throws Exception {
        Path dir = Path.of(args[0]);
        ObjectMapper json = new ObjectMapper();
        DictImport data = new DictImport(json);
        // 顺序和 DictImportRunner.read 一样：两张字表要在 JMdict 之前
        data.readSimplifiedTable(dir.resolve("TSCharacters.txt"));
        data.readShinjitaiTable(dir.resolve("JPShinjitaiCharacters.txt"));
        List<Path> files;
        try (var all = Files.list(dir)) {
            files = all.sorted().toList();
        }
        for (Path f : files) if (f.getFileName().toString().startsWith("jmdict")) data.readJmdict(f);
        for (int level = 1; level <= 5; level++) data.readJlpt(dir.resolve("n" + level + ".csv"), level);
        for (Path f : files) {
            if (!f.getFileName().toString().startsWith("kaikki")) continue;
            try (var lines = Files.lines(f)) {
                lines.filter(l -> !l.isBlank()).forEach(l -> read(data, json.readTree(l)));
            }
        }
        for (DictImport.Word w : data.words().values()) w.senses.removeIf(s -> s.contains("尚未创建"));

        try (BufferedWriter out = Files.newBufferedWriter(Path.of(args[1]))) {
            for (DictImport.Word w : data.words().values()) {
                if (w.senses.isEmpty() && w.level == null && !w.common) continue;
                // 每个反查词最早出现在第几个义项里：排序时靠前的先出来（DictService.relevance）
                Map<String, Integer> terms = new HashMap<>();
                for (String t : w.glossTerms()) terms.put(t, 9);
                for (int i = 0; i < w.english.size(); i++) {
                    for (String g : w.english.get(i).split(";")) {
                        for (String t : DictImport.englishTerms(g.strip())) terms.merge(t, i, Math::min);
                    }
                }
                for (int i = 0; i < w.senses.size(); i++) {
                    for (String t : DictImport.chineseTerms(w.senses.get(i))) terms.merge(t, i, Math::min);
                }
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("id", w.id);
                row.put("headword", w.headword);
                row.put("reading", w.reading);
                row.put("spellings", w.spellings);
                row.put("pos", w.pos);
                row.put("conjugation", w.conjugation);
                row.put("transitivity", w.transitivity);
                row.put("level", w.level);
                row.put("rank", w.rank());
                row.put("senses", w.senses);
                row.put("english", w.english);
                row.put("examples", w.examples.stream().map(e -> List.of(e.ja(), e.zh())).toList());
                row.put("keys", w.keys);
                row.put("hanzi", w.hanzi);
                row.put("terms", terms);
                out.write(json.writeValueAsString(row));
                out.newLine();
            }
        }
    }
}

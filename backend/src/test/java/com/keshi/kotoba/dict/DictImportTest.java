package com.keshi.kotoba.dict;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.net.URISyntaxException;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 拿 test/resources/dict 里的几条样例走一遍导入的解析：不连库 */
class DictImportTest {

    private static DictImport data;

    @BeforeAll
    static void load() throws URISyntaxException {
        Path dir = Path.of(DictImportTest.class.getResource("/dict/n5.csv").toURI()).getParent();
        data = DictImportRunner.read(dir, new ObjectMapper());
    }

    private static DictImport.Word word(long id) {
        return data.words().get(id);
    }

    @Test
    @DisplayName("日文写法换成简体：繁转简直接有的、日本新字体先换回繁体的、本来就一样的")
    void hanzi() {
        assertEquals("电车", data.hanziOf("電車"));
        assertEquals("经济", data.hanziOf("経済"));
        assertEquals("图书", data.hanziOf("図書"));
        assertEquals("学习", data.hanziOf("学習"));
        assertEquals("かわいい", data.hanziOf("かわいい"));
        // 勉強 → 勉强 记下来；可愛い → 可爱い 也记；和原样一样的不记
        assertTrue(word(9000000003L).hanzi.contains("勉强"), word(9000000003L).hanzi.toString());
        assertTrue(word(9000000001L).hanzi.contains("可爱い"));
        assertTrue(word(9000000002L).hanzi.isEmpty(), word(9000000002L).hanzi.toString());
    }

    @Test
    @DisplayName("通常写假名的词，词形用假名，汉字放进别的写法")
    void usuallyKana() {
        DictImport.Word kawaii = word(9000000001L);
        assertEquals("かわいい", kawaii.headword);
        assertEquals("かわいい", kawaii.reading);
        assertEquals(List.of("可愛い"), kawaii.spellings);
        assertEquals("い形容词", kawaii.pos);
        assertEquals("adj-i", kawaii.conjugation);
        assertTrue(kawaii.keys.containsAll(Set.of("可愛い", "かわいい")));
    }

    @Test
    @DisplayName("词性、活用、自他从 JMdict 的标签来；只用来查的写法不显示但查得到")
    void partsOfSpeech() {
        DictImport.Word hajimeru = word(9000000002L);
        assertEquals("始める", hajimeru.headword);
        assertEquals("一段动词", hajimeru.pos);
        assertEquals("v1", hajimeru.conjugation);
        assertEquals("他", hajimeru.transitivity);

        DictImport.Word benkyou = word(9000000003L);
        assertEquals("名词・サ变动词", benkyou.pos);
        assertEquals("vs", benkyou.conjugation);
        // 第一个义项他动、第二个自动：说不准，不标
        assertNull(benkyou.transitivity);
        assertEquals(List.of(), benkyou.spellings);
        assertTrue(benkyou.keys.contains("勉彊"));

        DictImport.Word au = word(9000000004L);
        assertEquals("五段动词", au.pos);
        assertEquals("v5", au.conjugation);
        assertEquals("自", au.transitivity);
    }

    @Test
    @DisplayName("JLPT：出现在好几级时取最早学的那级")
    void levels() {
        assertEquals(5, word(9000000001L).level);
        assertEquals(5, word(9000000002L).level);
        assertEquals(4, word(9000000003L).level);
        assertNull(word(9000000004L).level);
        assertEquals(0, word(9000000001L).rank());
        assertEquals(3, word(9000000004L).rank());
    }

    @Test
    @DisplayName("中文释义按写法和读音挂上，转成简体；只是指向别的写法的义项不要")
    void chineseSenses() {
        DictImport.Word kawaii = word(9000000001L);
        assertEquals(List.of("可爱，讨人喜欢"), kawaii.senses);
        assertTrue(kawaii.glossTerms().containsAll(Set.of("可爱", "讨人喜欢", "cute", "adorable")));
    }

    @Test
    @DisplayName("读音对不上的维基词条不挂；「動詞する」的规范形对得上名词；【】里的读音去掉")
    void matching() {
        assertEquals(List.of("学习", "努力"), word(9000000003L).senses);
        assertEquals(List.of("开始（做某事）"), word(9000000002L).senses);
    }

    @Test
    @DisplayName("只写假名的页面对上好几个同音词：没标写法的义项和例句只给本来就写假名的那个")
    void kanaPageUnmarked() {
        assertEquals("とき", word(9000000006L).headword);
        assertEquals(List.of(), word(9000000005L).senses);
        assertEquals(List.of("斋", "朱鹭"), word(9000000006L).senses);

        assertEquals(List.of(), word(9000000007L).senses);
        assertEquals(List.of(), word(9000000007L).examples);
        assertEquals(List.of("颜色深浅不一，斑点"), word(9000000008L).senses);
        assertEquals(List.of(new DictImport.Example("色にむらがある。", "颜色深浅不一。")), word(9000000008L).examples);
    }

    @Test
    @DisplayName("只写假名的页面：标了写法的义项和例句只给那个写法，去掉前缀；没有词条对得上的不给")
    void kanaPageMarked() {
        assertEquals(List.of("眼睛", "某事物的突出特征", "小洞，眼"), word(9000000009L).senses);
        assertEquals(List.of(new DictImport.Example("目がかゆいです。", "眼睛痒。")), word(9000000009L).examples);
        assertEquals(List.of("芽"), word(9000000010L).senses);
        assertEquals(List.of(), word(9000000010L).examples);
        // 写法要在繁转简之前认；也有标成【塵】的，或者标在上位义里的
        assertEquals(List.of("尘世", "尘埃，垃圾"), word(9000000011L).senses);
        assertEquals(List.of("地理"), word(9000000012L).senses);
    }

    @Test
    @DisplayName("只对上一个词条的假名页面照旧有释义；明写着是别的词的义项不要，「表示程度：」不当成写法")
    void kanaPageSingleWord() {
        assertEquals(List.of("照相机"), word(9000000013L).senses);
        assertEquals(List.of("脸", "面子"), word(9000000014L).senses);
        assertEquals(List.of("表示程度：左右、上下"), word(9000000015L).senses);
    }

    @Test
    @DisplayName("「尚未创建」的占位不算释义，繁体写的也认得出")
    void placeholders() {
        assertTrue(data.words().values().stream().flatMap(w -> w.senses.stream())
                .noneMatch(s -> s.contains("尚未")));
    }

    @Test
    @DisplayName("基础词的释义盖掉维基词典的，例句只在标了「去例句」时去掉；词库里没有的序号跳过")
    void basicMeanings() throws URISyntaxException {
        Path dir = Path.of(DictImportTest.class.getResource("/dict/n5.csv").toURI()).getParent();
        DictImport fresh = DictImportRunner.read(dir, new ObjectMapper());
        assertEquals(3, fresh.readBasic(List.of("# 说明", "", "9000000005\t时间／时候", "9000000008\t不均匀\t去例句",
                "9000000009\t眼睛", "1\t没有这个词")));

        assertEquals(List.of("时间", "时候"), fresh.words().get(9000000005L).senses);
        assertTrue(fresh.words().get(9000000005L).glossTerms().contains("时候"));
        assertEquals(List.of("不均匀"), fresh.words().get(9000000008L).senses);
        assertEquals(List.of(), fresh.words().get(9000000008L).examples);
        assertEquals(List.of("眼睛"), fresh.words().get(9000000009L).senses);
        assertEquals(1, fresh.words().get(9000000009L).examples.size());
    }

    @Test
    @DisplayName("basic-zh.tsv 每行格式对、序号不重复")
    void basicFile() {
        Set<String> ids = new java.util.HashSet<>();
        for (String line : DictImportRunner.basicLines()) {
            if (line.startsWith("#")) continue;
            assertTrue(line.matches("\\d{7}\\t[^\\t]*[^\\t／](\\t去例句)?"), line);
            assertTrue(ids.add(line.substring(0, 7)), "重复：" + line);
        }
        assertTrue(ids.size() > 300);
    }

    @Test
    @DisplayName("例句的注音写成站里的 漢字[かな]，翻译转简体")
    void examples() {
        assertEquals(List.of(new DictImport.Example("この猫[ねこ]は可愛[かわい]いです。", "这只猫很可爱。")),
                word(9000000001L).examples);
        assertEquals("来月[らいげつ]から日本語[にほんご]の勉強[べんきょう]を始[はじ]めます。",
                word(9000000002L).examples.getFirst().ja());
    }

    @Test
    @DisplayName("前面紧挨着没注音的汉字时，不加注音，免得底字连在一起")
    void rubyNextToBareKanji() {
        ObjectMapper json = new ObjectMapper();
        assertEquals("日[に]本[ほん]語",
                DictImport.withRuby("日本語", json.readTree("[[\"日\",\"に\"],[\"本\",\"ほん\"]]")));
        assertEquals("日本語", DictImport.withRuby("日本語", json.readTree("[[\"本\",\"ほん\"]]")));
    }

    @Test
    @DisplayName("中英文义项拆成反查用的词")
    void terms() {
        assertEquals(List.of("兼职工作", "打工"), DictImport.chineseTerms("（尤指学生的）兼职工作；打工"));
        assertEquals(List.of("to meet", "meet"), DictImport.englishTerms("to meet (someone)"));
        assertEquals("大臣", DictImport.cleanGloss("大臣【だいじん】\n大臣。"));
    }

    @Test
    @DisplayName("规范化和前端一样：片假名转平假名，去掉〜和空白")
    void normalize() {
        assertEquals("あるばいと", DictText.normalize("アルバイト"));
        assertEquals("わけにはいかない", DictText.normalize("〜わけには いかない"));
    }

    @Test
    @DisplayName("维基链接的残留只留字面；成对方括号的用法说明留着")
    void unwiki() {
        assertEquals("廉价，便宜", DictImport.unwiki("廉价，[便宜]]"));
        assertEquals("刚刚，立刻", DictImport.unwiki("刚刚，[[立刻]"));
        assertEquals("立刻", DictImport.unwiki("[[立刻]]"));
        assertEquals("东京都区部之一", DictImport.unwiki("23个东京都区部|东京都区部]]之一"));
        assertEquals("[接动词连体形下]每当", DictImport.unwiki("[接动词连体形下]每当"));
    }

    @Test
    @DisplayName("反查的词不带〈谑〉这种标签和 [用法说明]")
    void chineseTermsDropNotes() {
        assertEquals(java.util.List.of("亲密", "不寻常"), DictImport.chineseTerms("〈谑〉(男女间的关系)亲密，不寻常"));
        assertEquals(java.util.List.of("每当", "每逢"), DictImport.chineseTerms("[接动词连体形下]每当，每逢"));
    }
}

package com.keshi.kotoba.dict;

import java.text.Normalizer;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 辞書里比较文字用的几个小工具。
 *
 * {@link #normalize} 必须和前端 dict/search.ts 的 normalize 一致：前端把查的词和倒推出来的原形
 * 规范化之后送过来，这边存的键也是同样规范化过的，两边对不上就查不到。改一边要一起改。
 */
final class DictText {

    private DictText() {
    }

    private static final Pattern IGNORED = Pattern.compile("[\\s〜~・、。,.「」]");

    /** 全角半角统一、小写、去掉空白和〜、片假名转平假名 */
    static String normalize(String text) {
        String s = Normalizer.normalize(text, Normalizer.Form.NFKC).toLowerCase();
        s = IGNORED.matcher(s).replaceAll("");
        return toHiragana(s);
    }

    /** 片假名（ァ-ヶ）转平假名；长音符号和别的字不动 */
    static String toHiragana(String text) {
        StringBuilder out = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            out.append(c >= 'ァ' && c <= 'ヶ' ? (char) (c - 0x60) : c);
        }
        return out.toString();
    }

    /** 和前端 reading.ts 的 RUBY 一样：注音的底字只认这些 */
    static boolean isRubyBase(String text) {
        if (text.isEmpty()) return false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            boolean kanji = (c >= '一' && c <= '鿿') || c == '々' || c == '〆' || c == 'ヶ';
            if (!kanji) return false;
        }
        return true;
    }

    static boolean hasCjk(String text) {
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= '一' && c <= '鿿') return true;
        }
        return false;
    }

    static boolean hasKana(String text) {
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if ((c >= 'ぁ' && c <= 'ゖ') || (c >= 'ァ' && c <= 'ヺ') || c == 'ー') return true;
        }
        return false;
    }

    /**
     * 按意思反查用的形式：NFKC、小写、去掉空白。中文义项在导入时已经转成简体，
     * 查的人打的也是简体，这里不再转。
     */
    static String glossKey(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFKC).toLowerCase().replaceAll("\\s+", " ").strip();
    }

    /** 逐字繁转简。字表来自 OpenCC 的 TSCharacters.txt（导入时读进来） */
    static String toSimplified(String text, Map<Integer, String> table) {
        if (table.isEmpty()) return text;
        StringBuilder out = new StringBuilder(text.length());
        text.codePoints().forEach(cp -> {
            String s = table.get(cp);
            if (s != null) out.append(s);
            else out.appendCodePoint(cp);
        });
        return out.toString();
    }
}

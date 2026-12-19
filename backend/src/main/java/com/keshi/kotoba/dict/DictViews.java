package com.keshi.kotoba.dict;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.util.List;

/**
 * 回给前端的样子，和前端 dict/types.ts 的 WordEntry、Hit 对得上：页面不分词条是手写的还是导入的。
 */
final class DictViews {

    private DictViews() {
    }

    record Example(String ja, String zh) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Word(
            String kind,
            /** 'j' + JMdict 序号 */
            String id,
            String headword,
            String reading,
            String pos,
            String conjugation,
            String transitivity,
            Integer level,
            /** 中文义项；没有中文释义时是空的，页面改用 english */
            List<String> senses,
            List<String> english,
            List<String> spellings,
            List<Example> examples,
            boolean common,
            /** 固定是 'jmdict'：页面据此标出处 */
            String source
    ) {
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Hit(Word entry, int score, String via) {
    }

    record Summary(long words, long withChinese) {
    }
}

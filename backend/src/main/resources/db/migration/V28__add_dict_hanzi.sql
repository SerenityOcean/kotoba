-- 辞書：日文写法换成中文简体之后的样子（電車 → 电车、経済 → 经济、図書館 → 图书馆），
-- 中国人打简体也能查到日语词。和 dict_key 分开放：原样对上和「换成简体才对上」分数不一样。
-- 由导入程序整体重建（dict/DictImportRunner），和 V27 的三张表一起。

create table dict_hanzi (
    key     text   not null,
    word_id bigint not null references dict_word (id) on delete cascade,
    primary key (key, word_id)
);
-- 前缀查（打「图书」出「図書館」）
create index dict_hanzi_prefix on dict_hanzi (key text_pattern_ops);
create index dict_hanzi_word on dict_hanzi (word_id);

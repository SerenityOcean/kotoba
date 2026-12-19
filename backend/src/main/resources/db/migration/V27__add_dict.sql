-- 辞書的词库：JMdict 的词条，配上中文维基词典里的中文释义、JLPT 级别。
-- 三张表都由导入程序整体重建（dict/DictImportRunner），不跟着用户走，也没人会手改。
-- 数据来源和授权写在 DictImportRunner 和辞書页底下。

create table dict_word (
    -- JMdict 的 ent_seq。前端的条目 id 是 'j' + 它，和手写的样例条目（罗马字 id）分开
    id           bigint primary key,
    headword     text     not null,
    reading      text     not null,
    -- 别的写法（汉字、假名），详情页里列出来
    spellings    text[]   not null default '{}',
    -- 写给人看的词性：五段动词、名词・サ变动词……
    pos          text     not null,
    -- v5 / v1 / vs / vk / adj-i / adj-na，前端据此排活用表；不变的词为空
    conjugation  text,
    -- 自 / 他
    transitivity text,
    -- JLPT：5 = N5 … 1 = N1
    level        smallint,
    common       boolean  not null,
    -- 排序用，越小越常用：0 常用且在考纲，1 常用，2 只在考纲，3 都不是
    rank         smallint not null,
    -- 中文义项，["开始（做某事）", ...]；没有中文释义的词是空数组
    senses       jsonb    not null default '[]',
    -- JMdict 的英文义项，没有中文时拿来顶
    english      jsonb    not null default '[]',
    -- [{"ja": "囲碁[いご]は…", "zh": "围棋是…"}]
    examples     jsonb    not null default '[]'
);

-- 查词用的键：每个写法和读音规范化之后（全角半角统一、片假名转平假名），一条一行
create table dict_key (
    key     text   not null,
    word_id bigint not null references dict_word (id) on delete cascade,
    primary key (key, word_id)
);
-- 前缀查（打「あざ」出「鮮やか」）
create index dict_key_prefix on dict_key (key text_pattern_ops);
create index dict_key_word on dict_key (word_id);

-- 按意思反查：中文义项拆成一个个词（「可爱，讨人喜欢」→「可爱」「讨人喜欢」），英文义项也拆
create table dict_gloss (
    term    text   not null,
    word_id bigint not null references dict_word (id) on delete cascade,
    primary key (term, word_id)
);
create index dict_gloss_prefix on dict_gloss (term text_pattern_ops);
create index dict_gloss_word on dict_gloss (word_id);

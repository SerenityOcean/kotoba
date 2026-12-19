-- 自己放进来的书（EPUB、PDF、TXT），跟着账号走：电脑上放进来，手机上同一个账号也能读。
-- 只存解析出来的正文（方括号记法注音），不存原文件 —— 纯文本小得多，原文件对读书也没用。
-- 只有书的主人读得到；书的 id 是前端生成的 UUID，和主人一起当主键。

CREATE TABLE book (
    owner_id         bigint      NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    id               text        NOT NULL,
    title            text        NOT NULL,
    author           text,
    -- epub / pdf / txt / html
    format           text        NOT NULL,
    file_name        text        NOT NULL,
    -- 原文件多大（字节），书架上显示用
    size             bigint      NOT NULL,
    -- 全书字数（不算注音）
    length           integer     NOT NULL,
    -- 目录：[{title, length}]，正文在 book_chapter
    chapters         jsonb       NOT NULL,
    tint             text        NOT NULL,
    ruby             boolean     NOT NULL,
    added_at         timestamptz NOT NULL,
    opened_at        timestamptz,
    finished_at      timestamptz,
    -- 读到哪：第几章，这一章里滚到了几成
    position_chapter integer     NOT NULL DEFAULT 0,
    position_ratio   real        NOT NULL DEFAULT 0,
    -- 正文分批传上来，传齐了才算一本书，书架上才列出来
    complete         boolean     NOT NULL DEFAULT false,
    PRIMARY KEY (owner_id, id)
);

CREATE TABLE book_chapter (
    owner_id bigint  NOT NULL,
    book_id  text    NOT NULL,
    idx      integer NOT NULL,
    text     text    NOT NULL,
    PRIMARY KEY (owner_id, book_id, idx),
    FOREIGN KEY (owner_id, book_id) REFERENCES book (owner_id, id) ON DELETE CASCADE
);

package com.keshi.kotoba.book;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * 书的接口收发的形状。时间都是毫秒（前端的 Date.now()），和前端原来存在 IndexedDB 里的一样，
 * 前端的类型不用改。
 */
public final class BookViews {

    private BookViews() {
    }

    public record Chapter(
            @NotNull(message = "章节要有标题")
            @Size(max = 300, message = "章节标题太长了")
            String title,

            @PositiveOrZero
            int length) {
    }

    public record Position(
            @PositiveOrZero int chapter,
            @Min(0) @Max(1) double ratio) {
    }

    /** 书架上的一本，前端的 BookMeta */
    public record Meta(String id, String title, String author, String format, String fileName, long size,
                       long addedAt, Long openedAt, int length, List<Chapter> chapters, Position position,
                       Long finishedAt, String tint, boolean ruby) {
    }

    /** 放进一本书：先传书的信息和目录，正文随后按章分批传（{@link ChapterBatch}） */
    public record Upload(
            @NotBlank(message = "书名不能为空")
            @Size(max = 300, message = "书名太长了")
            String title,

            @Size(max = 200, message = "作者名太长了")
            String author,

            @Pattern(regexp = "epub|pdf|txt|html", message = "不认识的格式")
            String format,

            @NotBlank
            @Size(max = 300, message = "文件名太长了")
            String fileName,

            @PositiveOrZero
            long size,

            @PositiveOrZero
            long addedAt,

            @NotEmpty(message = "书里没有章节")
            @Size(max = 5000, message = "章节太多了")
            List<@Valid Chapter> chapters,

            @Pattern(regexp = "sakura|take|ai|kin", message = "不认识的颜色")
            String tint,

            boolean ruby,

            @Valid
            Position position,

            Long openedAt,

            Long finishedAt) {
    }

    /** 从第 from 章起的一批正文 */
    public record ChapterBatch(
            @PositiveOrZero
            int from,

            @NotEmpty(message = "这一批是空的")
            @Size(max = 400, message = "一批太多章了")
            List<@NotNull String> texts) {
    }

    /** 传完这一批：传齐了没有 */
    public record Stored(int received, int total, boolean complete) {
    }

    /** 改读到哪、什么时候打开、什么时候读完。不传的不改；finishedAt 传 0 是撤掉「读完」 */
    public record Progress(
            @Valid Position position,
            Long openedAt,
            Long finishedAt) {
    }

    public record ChapterText(String text) {
    }
}

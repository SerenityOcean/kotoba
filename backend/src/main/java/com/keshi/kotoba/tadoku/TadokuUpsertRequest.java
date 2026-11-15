package com.keshi.kotoba.tadoku;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** 主人传一篇多読文章。body 可以自带注音（漢字[かんじ]），没注的上传时补上 */
public record TadokuUpsertRequest(

        @NotBlank(message = "标题不能为空")
        @Size(max = 200, message = "标题太长了")
        String title,

        @NotBlank(message = "题材不能为空")
        @Size(max = 20, message = "题材太长了")
        String kind,

        @Min(value = 1, message = "level 是 1–5（N1–N5）")
        @Max(value = 5, message = "level 是 1–5（N1–N5）")
        int level,

        @NotBlank(message = "正文不能为空")
        @Size(max = 60000, message = "正文太长了")
        String body,

        @Size(max = 100, message = "作者名太长了")
        String author,

        @NotBlank(message = "出处不能为空")
        @Size(max = 100, message = "出处太长了")
        String source,

        @Size(max = 2000, message = "链接太长了")
        @Pattern(regexp = "\\s*(https?://\\S+)?\\s*", flags = Pattern.Flag.CASE_INSENSITIVE,
                message = "链接要以 http:// 或 https:// 开头")
        String sourceUrl,

        @Pattern(regexp = "cover|plain|quote", message = "style 是 cover、plain 或 quote")
        String style,

        @Pattern(regexp = "sakura|take|ai|kin", message = "tint 是 sakura、take、ai 或 kin")
        String tint,

        @Size(max = 2, message = "glyph 是一个字")
        String glyph
) {
}

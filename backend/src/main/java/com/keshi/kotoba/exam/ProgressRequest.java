package com.keshi.kotoba.exam;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.Map;

/**
 * 存进度：和交卷一样的答案格式，再带上这一遍做完记下的成绩（没做完不传）。
 * base 是这份是在后端哪一版上接着做的（取到的 updatedAt 原样带回来，后端还没有就不传）：
 * 后端那份已经被别的设备改过，就不收，免得拿旧的盖掉新的。
 */
public record ProgressRequest(

        @NotNull(message = "没有答案")
        @Size(max = 500, message = "答案太多了")
        Map<@NotNull Integer, @NotNull @Min(value = 1, message = "选项不对") @Max(value = 8, message = "选项不对") Integer> answers,

        @Min(value = 0, message = "用时不对")
        @Max(value = 86400, message = "用时不对")
        int elapsedSeconds,

        Long recordedAttemptId,

        Instant base
) {
}

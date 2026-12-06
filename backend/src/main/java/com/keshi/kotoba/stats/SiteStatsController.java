package com.keshi.kotoba.stats;

import com.keshi.kotoba.activity.ActivityService;
import com.keshi.kotoba.auth.AppUserPrincipal;
import com.keshi.kotoba.auth.DemoAccount;
import com.keshi.kotoba.self.NotOwnerException;
import com.keshi.kotoba.self.SelfOwner;
import com.keshi.kotoba.web.ApiError;
import com.keshi.kotoba.web.RateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Duration;

/**
 * 访问统计。报事件谁都能调（没登录的访客正是最想数的那批人），看汇总只有主人能看。
 */
@RestController
public class SiteStatsController {

    /** 正常翻页一分钟到不了这个数；到了多半是有人在刷，后面的悄悄丢掉。 */
    private static final int EVENTS_PER_MINUTE = 120;

    private final SiteStatsService stats;
    private final SelfOwner owner;
    private final DemoAccount demo;
    private final Clock clock;
    private final RateLimiter limiter;

    public SiteStatsController(SiteStatsService stats, SelfOwner owner, DemoAccount demo, Clock clock) {
        this.stats = stats;
        this.owner = owner;
        this.demo = demo;
        this.clock = clock;
        this.limiter = new RateLimiter(EVENTS_PER_MINUTE, Duration.ofMinutes(1), clock);
    }

    /**
     * POST /api/track。记没记下都回 204：统计出了岔子不该在页面上露出来。
     * 主人自己的访问不记 —— 不然数字里一大半是自己。
     */
    @PostMapping("/api/track")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void track(@AuthenticationPrincipal AppUserPrincipal user,
                      @RequestBody TrackRequest request,
                      HttpServletRequest http) {
        if (owner.is(user) || limiter.tryAcquire(http.getRemoteAddr()) != null) {
            return;
        }
        stats.record(request,
                user == null ? null : user.id(),
                user != null && demo.is(user.username()),
                http.getHeader(HttpHeaders.USER_AGENT),
                clock.instant());
    }

    /** GET /api/site-stats?days=30&tz=Asia/Shanghai */
    @GetMapping("/api/site-stats")
    public SiteStats summary(@AuthenticationPrincipal AppUserPrincipal user,
                             @RequestParam(defaultValue = "30") int days,
                             @RequestParam String tz) {
        owner.check(user);
        return stats.summary(days, ActivityService.parseZone(tz), clock.instant());
    }

    @ExceptionHandler(NotOwnerException.class)
    @ResponseStatus(HttpStatus.FORBIDDEN)
    ApiError onNotOwner(NotOwnerException e) {
        return new ApiError("这一页只有主人能看");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    ApiError onIllegalArgument(IllegalArgumentException e) {
        return new ApiError(e.getMessage());
    }
}

package com.keshi.kotoba.stats;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

/**
 * 访问统计的明细只留 400 天：汇总最多看一年（{@link SiteStatsService#MAX_DAYS}），
 * 再早的留着没用，还白占地方 —— 报事件的口子谁都能调，一直攒下去表只会越来越大。
 * 每天清晨清一次。
 */
@Component
class SiteEventRetention {

    static final Duration KEEP = Duration.ofDays(400);

    private final NamedParameterJdbcTemplate jdbc;
    private final Clock clock;

    SiteEventRetention(NamedParameterJdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Scheduled(cron = "0 17 4 * * *", zone = "Asia/Shanghai")
    void purge() {
        purgeBefore(clock.instant().minus(KEEP));
    }

    /** 删掉 cutoff 以前的，返回删了几条。一句 DELETE，本身就是原子的 */
    int purgeBefore(Instant cutoff) {
        return jdbc.update("DELETE FROM site_event WHERE at < :cutoff",
                new MapSqlParameterSource("cutoff", cutoff.atOffset(ZoneOffset.UTC)));
    }
}

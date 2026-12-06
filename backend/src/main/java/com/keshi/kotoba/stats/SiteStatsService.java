package com.keshi.kotoba.stats;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 访问统计：记下前端报上来的事件，按天汇总给主人看。
 *
 * <p>报上来的东西一概不信：名字只认 {@link #NAMES} 里的，路径、来源都洗过再存。
 * 这个口子没登录也能调，谁都能往里写，所以存的每一样都有长度上限、有固定的形状。
 */
@Service
public class SiteStatsService {

    static final String PAGEVIEW = "pageview";

    /** 认得的事件。加新的要在这儿加一行，前端 track.ts 里的类型也要跟着加。 */
    static final Set<String> NAMES = Set.of(
            PAGEVIEW, "demo_enter", "signup", "login", "analyze", "translate", "ask");

    static final int MAX_DAYS = 366;

    private static final int MAX_PATH = 200;
    private static final int MAX_HOST = 100;
    private static final Pattern VISITOR = Pattern.compile("[A-Za-z0-9-]{8,40}");
    /** 会跑 JS 的爬虫和各种无头浏览器。不跑 JS 的本来就不会报上来 */
    private static final Pattern BOT = Pattern.compile("(?i)bot|spider|crawl|headless|lighthouse|preview|monitor");
    private static final Pattern MOBILE = Pattern.compile("Mobi|Android|iPhone|iPad");
    private static final Pattern NUMBER = Pattern.compile("\\d+");

    private static final String INSERT_SQL = """
            INSERT INTO site_event (at, name, path, visitor, user_id, demo, referrer, mobile)
            VALUES (:at, :name, :path, :visitor, :userId, :demo, :referrer, :mobile)
            """;

    private static final String RANGE = " at >= :start AND at < :end ";

    private static final String DAILY_SQL = """
            SELECT (at AT TIME ZONE :tz)::date AS day,
                   count(DISTINCT visitor) AS visitors,
                   count(*) FILTER (WHERE name = 'pageview') AS pageviews
            FROM site_event
            WHERE""" + RANGE + """
            GROUP BY 1
            """;

    private static final String SIGNUPS_SQL = """
            SELECT (created_at AT TIME ZONE :tz)::date AS day, count(*) AS signups
            FROM app_user
            WHERE created_at >= :start AND created_at < :end
            GROUP BY 1
            """;

    private static final String TOTALS_SQL = """
            SELECT count(DISTINCT visitor) AS visitors,
                   count(*) FILTER (WHERE name = 'pageview') AS pageviews,
                   count(DISTINCT visitor) FILTER (WHERE mobile) AS mobile,
                   count(DISTINCT user_id) FILTER (WHERE NOT demo) AS members,
                   count(DISTINCT visitor) FILTER (
                       WHERE name = 'pageview' AND path = '/' AND user_id IS NULL) AS landing,
                   count(DISTINCT visitor) FILTER (WHERE name = 'demo_enter') AS demo,
                   count(DISTINCT visitor) FILTER (WHERE name = 'signup') AS signup
            FROM site_event
            WHERE""" + RANGE;

    /** 「/」登没登录是两个页面：没登录是展示页，登录了是首页，分开数。 */
    private static final String PAGES_SQL = """
            SELECT page, views, visitors
            FROM (
                SELECT CASE WHEN path = '/' AND user_id IS NULL THEN '/ 展示页'
                            WHEN path = '/' THEN '/ 首页'
                            ELSE path END AS page,
                       count(*) AS views,
                       count(DISTINCT visitor) AS visitors
                FROM site_event
                WHERE name = 'pageview' AND path IS NOT NULL AND""" + RANGE + """
                GROUP BY 1
            ) p
            ORDER BY views DESC, page COLLATE "C"
            LIMIT 20
            """;

    private static final String REFERRERS_SQL = """
            SELECT referrer, count(DISTINCT visitor) AS visitors
            FROM site_event
            WHERE referrer IS NOT NULL AND""" + RANGE + """
            GROUP BY 1
            ORDER BY visitors DESC, referrer
            LIMIT 10
            """;

    private static final String ACTIONS_SQL = """
            SELECT name, count(*) AS count, count(DISTINCT visitor) AS visitors
            FROM site_event
            WHERE name <> 'pageview' AND""" + RANGE + """
            GROUP BY 1
            ORDER BY count DESC, name
            """;

    private final NamedParameterJdbcTemplate jdbc;
    private final String ownHost;

    public SiteStatsService(NamedParameterJdbcTemplate jdbc, @Value("${app.base-url:}") String baseUrl) {
        this.jdbc = jdbc;
        this.ownHost = host(baseUrl);
    }

    /**
     * 记一条。不合规的、爬虫报的不记，返回有没有记下。
     *
     * @param userId 没登录是 null
     * @param demo   登着的是不是共用的体验账号
     */
    @Transactional
    public boolean record(TrackRequest request, Long userId, boolean demo, String userAgent, Instant now) {
        if (request == null || request.name() == null || !NAMES.contains(request.name())) {
            return false;
        }
        if (request.visitor() == null || !VISITOR.matcher(request.visitor()).matches()) {
            return false;
        }
        if (userAgent == null || userAgent.isBlank() || BOT.matcher(userAgent).find()) {
            return false;
        }
        String path = normalizePath(request.path());
        if (path == null && PAGEVIEW.equals(request.name())) {
            return false;
        }

        jdbc.update(INSERT_SQL, new MapSqlParameterSource()
                .addValue("at", now.atOffset(ZoneOffset.UTC))
                .addValue("name", request.name())
                .addValue("path", path)
                .addValue("visitor", request.visitor())
                .addValue("userId", userId)
                .addValue("demo", demo)
                .addValue("referrer", externalHost(request.referrer()))
                .addValue("mobile", MOBILE.matcher(userAgent).find()));
        return true;
    }

    /** 到 now 所在的那天为止的 days 天，今天算一天。 */
    @Transactional(readOnly = true)
    public SiteStats summary(int days, ZoneId zone, Instant now) {
        if (days < 1 || days > MAX_DAYS) {
            throw new IllegalArgumentException("天数要在 1 到 " + MAX_DAYS + " 之间");
        }
        LocalDate last = now.atZone(zone).toLocalDate();
        LocalDate first = last.minusDays(days - 1L);
        var params = new MapSqlParameterSource()
                .addValue("tz", zone.getId())
                .addValue("start", first.atStartOfDay(zone).toOffsetDateTime())
                .addValue("end", last.plusDays(1).atStartOfDay(zone).toOffsetDateTime());

        Map<LocalDate, int[]> visits = new HashMap<>();
        jdbc.query(DAILY_SQL, params, rs -> {
            visits.put(rs.getObject("day", LocalDate.class),
                    new int[]{rs.getInt("visitors"), rs.getInt("pageviews")});
        });
        Map<LocalDate, Integer> signups = new HashMap<>();
        jdbc.query(SIGNUPS_SQL, params, rs -> {
            signups.put(rs.getObject("day", LocalDate.class), rs.getInt("signups"));
        });

        List<SiteStats.Day> daily = new ArrayList<>(days);
        int totalSignups = 0;
        for (LocalDate day = first; !day.isAfter(last); day = day.plusDays(1)) {
            int[] v = visits.getOrDefault(day, new int[]{0, 0});
            int s = signups.getOrDefault(day, 0);
            totalSignups += s;
            daily.add(new SiteStats.Day(day, v[0], v[1], s));
        }
        int newAccounts = totalSignups;

        var pages = jdbc.query(PAGES_SQL, params, (rs, row) ->
                new SiteStats.Page(rs.getString("page"), rs.getInt("views"), rs.getInt("visitors")));
        var referrers = jdbc.query(REFERRERS_SQL, params, (rs, row) ->
                new SiteStats.Referrer(rs.getString("referrer"), rs.getInt("visitors")));
        var actions = jdbc.query(ACTIONS_SQL, params, (rs, row) ->
                new SiteStats.Action(rs.getString("name"), rs.getInt("count"), rs.getInt("visitors")));

        return jdbc.queryForObject(TOTALS_SQL, params, (rs, row) -> new SiteStats(
                daily,
                rs.getInt("visitors"),
                rs.getInt("pageviews"),
                rs.getInt("mobile"),
                rs.getInt("members"),
                newAccounts,
                new SiteStats.Funnel(rs.getInt("landing"), rs.getInt("demo"), rs.getInt("signup")),
                pages,
                referrers,
                actions));
    }

    /**
     * 去掉查询串和 # 后面的（重置密码的链接把令牌放在查询串里，不能存下来），
     * 数字的那一段换成 :id，这样 /reading/12 和 /reading/37 算同一个页面。
     * 不是站内路径的返回 null。
     */
    static String normalizePath(String raw) {
        if (raw == null || !raw.startsWith("/") || raw.startsWith("//")) {
            return null;
        }
        String path = raw.split("[?#]", 2)[0];
        if (path.length() > MAX_PATH || path.chars().anyMatch(Character::isISOControl)) {
            return null;
        }
        String[] segments = path.split("/", -1);
        for (int i = 0; i < segments.length; i++) {
            if (NUMBER.matcher(segments[i]).matches()) {
                segments[i] = ":id";
            }
        }
        String joined = String.join("/", segments);
        // /reading/ 和 /reading 是同一页
        return joined.length() > 1 && joined.endsWith("/") ? joined.substring(0, joined.length() - 1) : joined;
    }

    /** 来源只留域名；自己站内的、读不出域名的不记。 */
    String externalHost(String referrer) {
        String host = host(referrer);
        return host == null || host.equals(ownHost) || host.length() > MAX_HOST ? null : host;
    }

    private static String host(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        try {
            String host = URI.create(url.strip()).getHost();
            if (host == null) {
                return null;
            }
            host = host.toLowerCase(Locale.ROOT);
            return host.startsWith("www.") ? host.substring(4) : host;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}

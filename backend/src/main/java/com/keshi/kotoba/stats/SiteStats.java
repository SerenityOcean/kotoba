package com.keshi.kotoba.stats;

import java.time.LocalDate;
import java.util.List;

/**
 * 一段时间里的访问汇总。日期是查的人所在时区的日历日。
 *
 * @param days      一天一行，没人来的日子也在（都是 0）
 * @param visitors  这段时间一共来了几个人（同一个人来几天只算一个）
 * @param pageviews 一共看了几页
 * @param mobile    其中几个人是用手机来的
 * @param members   登录着用的有几个人，体验账号不算
 * @param signups   新注册了几个账号
 * @param funnel    展示页 → 体验账号 → 注册，各走到了几个人
 * @param pages     看得最多的页面
 * @param referrers 从哪些站点过来的
 * @param actions   页面访问以外的动作各做了几次
 */
public record SiteStats(
        List<Day> days,
        int visitors,
        int pageviews,
        int mobile,
        int members,
        int signups,
        Funnel funnel,
        List<Page> pages,
        List<Referrer> referrers,
        List<Action> actions
) {

    /** signups 按 app_user 的建号时间数，GitHub 建的号也在里面。 */
    public record Day(LocalDate date, int visitors, int pageviews, int signups) {
    }

    /** 按人数，不按次数：同一个人点三次体验账号算一个。 */
    public record Funnel(int landing, int demo, int signup) {
    }

    public record Page(String path, int views, int visitors) {
    }

    public record Referrer(String host, int visitors) {
    }

    public record Action(String name, int count, int visitors) {
    }
}

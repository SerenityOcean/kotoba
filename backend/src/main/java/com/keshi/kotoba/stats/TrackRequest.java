package com.keshi.kotoba.stats;

/**
 * 前端报上来的一次访问或一个动作。哪一样不合规都只是不记，不回错误 ——
 * 统计坏了不该让页面上多出一条报错。
 *
 * @param name     pageview，或 {@link SiteStatsService#NAMES} 里的一个动作
 * @param path     当前页面的路径
 * @param visitor  浏览器里随机生成的那一串
 * @param referrer 进站时的 document.referrer，只在头一次访问带
 */
public record TrackRequest(String name, String path, String visitor, String referrer) {
}

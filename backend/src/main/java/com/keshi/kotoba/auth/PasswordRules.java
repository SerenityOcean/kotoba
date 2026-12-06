package com.keshi.kotoba.auth;

/** 注册、改密码、重置密码三处共用的密码规则。 */
final class PasswordRules {

    static final int MIN = 8;
    // 上限 72 是 bcrypt 的硬限制，按字节算：超了 encode 直接抛异常（见 PasswordBytes）
    static final int MAX = 72;
    static final String MESSAGE = "密码长度需在 8 到 72 之间";
    // 72 指的是字节：一个汉字占 3 个，见 PasswordBytes
    static final String BYTES_MESSAGE = "密码太长了：最多 72 个字节，一个汉字占 3 个";

    private PasswordRules() {
    }
}

package com.keshi.kotoba.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import com.keshi.kotoba.self.SelfOwner;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/** 登录之后的账号管理：密码、邮箱、GitHub、登录设备，导出数据、注销。 */
@RestController
@RequestMapping("/api/account")
public class AccountController {

    /** 导出文件名里的日期按东八区算：用的人基本都在这儿，差几个小时也只是文件名 */
    private static final ZoneId FILE_DATE_ZONE = ZoneId.of("Asia/Shanghai");
    private static final MediaType TSV = new MediaType("text", "tab-separated-values", StandardCharsets.UTF_8);

    private final AccountService accountService;
    private final GithubAccountService githubAccountService;
    private final AccountDataService data;
    private final SessionManager sessionManager;
    private final LoginThrottle throttle;
    private final SelfOwner owner;
    private final Clock clock;

    public AccountController(AccountService accountService,
                             GithubAccountService githubAccountService,
                             AccountDataService data,
                             SessionManager sessionManager,
                             LoginThrottle throttle,
                             SelfOwner owner,
                             Clock clock) {
        this.accountService = accountService;
        this.githubAccountService = githubAccountService;
        this.data = data;
        this.sessionManager = sessionManager;
        this.throttle = throttle;
        this.owner = owner;
        this.clock = clock;
    }

    @GetMapping
    public AccountResponse view(@AuthenticationPrincipal AppUserPrincipal user) {
        return accountService.view(user.id());
    }

    /**
     * 改完密码，别的设备全部下线，当前这台换一个 session id 接着用。
     * 验当前密码和登录共用一套失败计数 —— 偷到会话的人也别想在这儿爆破密码。
     */
    @PostMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(@AuthenticationPrincipal AppUserPrincipal user,
                               @Valid @RequestBody ChangePasswordRequest request,
                               HttpServletRequest httpRequest) {
        withPasswordCheck(user, httpRequest, () ->
                accountService.changePassword(user.id(), request.currentPassword(), request.newPassword()));
        // 顺序不能反：changeSessionId 之后新 id 要到请求结束才写进库，
        // 先换 id 再按 id 排除"当前会话"，会把自己也当成"其他设备"踢掉
        sessionManager.revokeOthers(user.username(), httpRequest.getSession().getId());
        httpRequest.changeSessionId();
    }

    /** 发验证邮件。点了邮件里的链接才算绑上，见 {@link AuthController#verifyEmail}。 */
    @PostMapping("/email")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void requestEmailChange(@AuthenticationPrincipal AppUserPrincipal user,
                                   @Valid @RequestBody EmailRequest request,
                                   HttpServletRequest httpRequest) {
        throttle.checkMail(httpRequest.getRemoteAddr());
        withPasswordCheck(user, httpRequest, () ->
                accountService.requestEmailChange(user.id(), request.currentPassword(), request.email()));
    }

    @DeleteMapping("/email")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeEmail(@AuthenticationPrincipal AppUserPrincipal user) {
        accountService.removeEmail(user.id());
    }

    @GetMapping("/sessions")
    public List<SessionView> sessions(@AuthenticationPrincipal AppUserPrincipal user,
                                      HttpSession session) {
        return sessionManager.list(user.username(), session.getId());
    }

    @DeleteMapping("/sessions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revokeSession(@AuthenticationPrincipal AppUserPrincipal user, @PathVariable String id) {
        if (!sessionManager.revoke(user.username(), id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
    }

    @PostMapping("/sessions/revoke-others")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revokeOtherSessions(@AuthenticationPrincipal AppUserPrincipal user,
                                    HttpSession session) {
        sessionManager.revokeOthers(user.username(), session.getId());
    }

    /**
     * 绑定 GitHub：在会话里记一笔"接下来这次 GitHub 回调是来绑定的"，然后跳去授权。
     * 回来之后由 {@link GithubLoginSuccessHandler} 看这一笔决定是绑定还是登录。
     *
     * 用 GET 是因为要整页跳转。它的副作用只是往自己的会话里写个标记，
     * 被别的网站诱导着点了，结果也只是把你自己的 GitHub 绑给你自己。
     */
    @GetMapping("/github/link")
    public void linkGithub(@AuthenticationPrincipal AppUserPrincipal user,
                           HttpSession session,
                           HttpServletResponse response) throws IOException {
        session.setAttribute(GithubLoginSuccessHandler.LINK_USER_ID, user.id());
        response.sendRedirect(GithubOAuthConfig.AUTHORIZATION_BASE_URI + "/" + GithubAccountService.PROVIDER);
    }

    @DeleteMapping("/github")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlinkGithub(@AuthenticationPrincipal AppUserPrincipal user) {
        githubAccountService.unlink(user.id());
    }

    /** 这个号的全部数据，一个 JSON 文件。浏览器直接存成文件，不缓存 */
    @GetMapping("/export")
    public ResponseEntity<AccountExport> export(@AuthenticationPrincipal AppUserPrincipal user) {
        Instant now = clock.instant();
        return download(fileName(user, now, "json"), MediaType.APPLICATION_JSON)
                .body(data.export(user.id(), now));
    }

    /** 只要卡片：Anki「导入文件」直接认的 TSV，见 {@link AccountDataService#exportCardsTsv} */
    @GetMapping("/export/cards")
    public ResponseEntity<String> exportCards(@AuthenticationPrincipal AppUserPrincipal user) {
        return download(fileName(user, clock.instant(), "cards.txt"), TSV)
                .body(data.exportCardsTsv(user.id()));
    }

    /**
     * 注销：删掉这个号和它的全部数据，所有设备一起下线，当前这个会话作废、cookie 清掉。
     * 有密码的验密码（和登录共用失败计数），没有密码的手打用户名确认。
     *
     * 用 POST 不用 DELETE：要带请求体，有的代理会把 DELETE 的请求体丢掉。
     * 体验账号走不到这里（DemoGuardFilter 拦写请求）；主人的号不让在这儿删 ——
     * self 的随笔、资料包、多読都挂在这个用户名上，一次误点代价太大，真要删去库里删。
     */
    @PostMapping("/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteAccount(@AuthenticationPrincipal AppUserPrincipal user,
                              @RequestBody DeleteAccountRequest request,
                              HttpServletRequest httpRequest) {
        if (owner.is(user)) {
            throw new AccountConflictException("站长的账号不能在这里注销");
        }
        withPasswordCheck(user, httpRequest, () ->
                accountService.confirmDeletion(user.id(), request.password(), request.confirmUsername()));

        data.delete(user.id());
        sessionManager.revokeAll(user.username());
        HttpSession session = httpRequest.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
    }

    /** password 对没有密码的号不用填；confirmUsername 只有没有密码的号要填 */
    public record DeleteAccountRequest(String password, String confirmUsername) {
    }

    private static ResponseEntity.BodyBuilder download(String fileName, MediaType type) {
        return ResponseEntity.ok()
                .contentType(type)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(fileName, StandardCharsets.UTF_8).build().toString());
    }

    private static String fileName(AppUserPrincipal user, Instant now, String extension) {
        return "kotoba-" + user.username() + "-" + LocalDate.ofInstant(now, FILE_DATE_ZONE) + "." + extension;
    }

    private void withPasswordCheck(AppUserPrincipal user, HttpServletRequest request, Runnable action) {
        String ip = request.getRemoteAddr();
        throttle.checkLogin(ip, user.username());
        try {
            action.run();
        } catch (WrongPasswordException e) {
            throttle.onLoginFailure(ip, user.username());
            throw e;
        }
        throttle.onLoginSuccess(ip, user.username());
    }
}

# 部署说明

服务器：阿里云轻量应用服务器，新加坡地域，Ubuntu 24.04，2 vCPU / 2 GiB
访问地址：https://kotoba.work（SSH 别名 `kotoba`，见 ~/.ssh/config）

## 服务器上的文件

| 路径 | 说明 |
|---|---|
| `/home/keshi/kotoba/app.jar` | 后端可执行 jar |
| `/home/keshi/kotoba/docker-compose.yml` | 线上 Postgres 配置 |
| `/home/keshi/kotoba/.env` | **数据库密码、模型 API key，不进仓库** |
| `/var/www/kotoba/` | 前端打包产物 |
| `/etc/nginx/sites-available/kotoba` | Nginx 站点配置 |
| `/etc/nginx/snippets/kotoba-security-headers.conf` | 安全响应头（HSTS、CSP 等），被上面那份 include |
| `/etc/systemd/system/kotoba.service` | 后端服务定义 |

本目录下的几个文件是上述配置的副本，改动时**两边都要改**。

## 发布后端

    cd backend
    ./mvnw clean package
    rsync -P -e ssh target/kotoba-0.0.1-SNAPSHOT.jar kotoba:~/kotoba/app.jar
    ssh -t kotoba "sudo systemctl restart kotoba"
    ssh kotoba "journalctl -u kotoba -n 20 --no-pager"

等日志出现 `Started KotobaApplication in x.x seconds`（这台机器约 20 秒）。

踩过的坑：

- **不要加 `-DskipTests`** —— 测试不过就不该发布
- **`ssh` 必须加 `-t`** —— 不分配终端的话 sudo 读不到密码，会直接失败
- **不要用 `sleep N` 判断服务就绪** —— 用日志或 `systemctl is-active`。
  sleep 猜的是时间，机器慢一点就猜错，而且错得很隐蔽
- 用 `rsync -P` 而不是 `scp`：跨境链路会断，rsync 重跑能续传

## 发布前端

    cd frontend
    npm run build
    rsync -rP --delete -e ssh dist/ kotoba:/var/www/kotoba/

**必须用 `rsync --delete`，不要用 `scp -r`**：scp 是覆盖不是替换，旧的带
hash 的 js 会永远留在服务器上。配合浏览器缓存，你会连着旧 html 和旧 js
一起跑 —— 页面看着完全正常，跑的却是上个版本，而且察觉不到。

nginx 已经给 `index.html` 设了 `no-cache`、给 `/assets/` 设了长缓存，
所以正常刷新就够，不用每次 `Cmd+Shift+R`。

## HTTPS

域名 kotoba.work 的 A 记录（@ 和 www）指向本机。证书用 Let's Encrypt，
certbot 只负责签发（certonly），nginx 配置由仓库里的
`deploy/nginx-kotoba.conf` 管 —— 不用 `--nginx` 插件，免得它改写配置、
和仓库里这份走散。

**顺序不能反**：443 的配置引用证书文件，证书不存在时 `nginx -t` 直接失败。

1. 阿里云轻量控制台 → 防火墙 → 放行 443（不放行的话签完也访问不了）
2. 装 certbot：`sudo apt update && sudo apt install -y certbot`
3. 签证书（此时 nginx 还是 HTTP 版配置，验证文件走 /var/www/kotoba）：

       sudo certbot certonly --webroot -w /var/www/kotoba \
         -d kotoba.work -d www.kotoba.work \
         --agree-tos -m <你的邮箱> --no-eff-email

4. 把本仓库的 `deploy/nginx-kotoba.conf` 覆盖到
   `/etc/nginx/sites-available/kotoba`
5. `sudo nginx -t && sudo systemctl reload nginx`
6. 在 `~/kotoba/.env` 里加 `COOKIE_SECURE=true`，然后重启后端

### 续期

certbot 装好时会自带一个 systemd timer，每天跑两次、到期前自动续。
验证方式：

    sudo certbot renew --dry-run
    systemctl list-timers | grep certbot

续期走的是 80 端口上的 `/.well-known/acme-challenge/`，所以 nginx 里
那一段**不能跳转到 HTTPS** —— 跳了续期就会失败，而且失败得很安静，
直到 90 天后证书过期才暴露。

### 安全响应头

HSTS、CSP、`X-Frame-Options` 等写在 `deploy/nginx-security-headers.conf`，
由站点配置 include。nginx 的 `add_header` 不继承：location 里只要写了自己的
`add_header`，server 级的就全丢了 —— 所以带 `add_header` 的 location 里也要再 include 一次。

改了这两份配置之后：

    rsync -P -e ssh deploy/nginx-kotoba.conf deploy/nginx-security-headers.conf kotoba:~/
    ssh -t kotoba "sudo install -m 644 ~/nginx-security-headers.conf /etc/nginx/snippets/kotoba-security-headers.conf \
      && sudo install -m 644 ~/nginx-kotoba.conf /etc/nginx/sites-available/kotoba \
      && sudo nginx -t && sudo systemctl reload nginx"

CSP 只放行自己的资源（外加 sql.js 要的 `wasm-unsafe-eval`）。前端要是加了外部字体、
统计脚本之类，得先改 CSP，不然会被浏览器静默拦掉。资料包付款弹层里的二维码是支付宝的页面，
放在 iframe 里，所以 `frame-src` 放行了 `*.alipay.com` 和沙箱的 `*.alipaydev.com`。

## 登录相关

- session 存在 Postgres 的 `spring_session` 表里，`systemctl restart kotoba` 不会让人掉线。
  表由 Flyway 的 V6 建；过期会话后端每分钟自己清。
- `.env` 里跟登录有关的变量：

      COOKIE_SECURE=true                 # 已上 HTTPS，必须开
      SERVER_ADDRESS=127.0.0.1           # 后端只听本机，外面只能经 nginx 进来
      APP_BASE_URL=https://kotoba.work   # 邮件链接、GitHub 回调都从它拼，不带结尾的 /

      # 找回密码 / 绑定邮箱（不配就自动隐藏这两个功能）
      MAIL_HOST=smtp.qq.com              # 或 smtp.163.com、阿里云邮件推送等
      MAIL_PORT=465
      MAIL_USERNAME=xxx@qq.com
      MAIL_PASSWORD=<SMTP 授权码，不是邮箱登录密码>
      MAIL_FROM=言葉 <xxx@qq.com>

      # 资料包的支付宝收款（不配就不显示「用支付宝解锁」，兑换码照常能用）
      # 异步通知发到 ${APP_BASE_URL}/api/pay/alipay/notify，nginx 已经把 /api 转给后端
      ALIPAY_APP_ID=...
      ALIPAY_PRIVATE_KEY=...             # 应用私钥，PKCS8
      ALIPAY_PUBLIC_KEY=...              # 支付宝公钥
      # ALIPAY_GATEWAY=https://openapi-sandbox.dl.alipaydev.com/gateway.do   # 沙箱时才设

      # GitHub 登录（不配就不显示按钮）
      GITHUB_CLIENT_ID=...
      GITHUB_CLIENT_SECRET=...

      # 展示页上「用演示账号看看」登进的共用号，只读。先用 demo/seed.py 把号建好；不配就不显示
      DEMO_USERNAME=demo_n4

- GitHub OAuth App 的 Authorization callback URL 填
  `https://kotoba.work/api/login/oauth2/code/github`，和 `APP_BASE_URL` 必须一致。
- 限流按真实 IP 算，靠 nginx 传的 `X-Forwarded-For`（后端开了
  `server.forward-headers-strategy=native`，只信本机转发）。nginx 配置里那几行
  `proxy_set_header` 别删。
- **上线这版之前**先确认生产库里 `keshi` 已经设过密码：

      docker exec kotoba-db psql -U kotoba -d kotoba -c \
        "SELECT username FROM app_user WHERE password_hash = 'NOT_SET';"

  有结果的话，按根目录 README「登录」一节的办法先设上密码 —— 这版去掉了"同名注册认领"。

## 辞書的词库和翻译

**词库**（JMdict + 中文维基词典 + JLPT 词表）只在导入时写库。本机 `data/dict/` 里的文件传上去，
用发布好的 jar 跑一次，跑完自己退出（约 20 秒，要 3 GB 以内的内存，线上机器紧的话先停后端再跑）：

    rsync -av data/dict/ kotoba:/home/keshi/kotoba/dict-data/
    java -Xmx1500m -jar app.jar --kotoba.dict.import-dir=dict-data --server.port=0

**中译日**（辞書里打一整句中文时的「译成日语」）用的是 AI 拆解配好的那个模型（`ANALYZE_*` 那几个环境变量），
不用另外部署。和拆解共用一份配额；译过的句子在内存里记着，再查不扣配额。
`ANALYZE_THINKING` 要保持 `false`（默认），开了思考模式每句要多等好几秒。

## 排查

    sudo systemctl status kotoba
    journalctl -u kotoba -f
    docker compose ps
    sudo nginx -t

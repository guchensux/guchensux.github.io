# 可选：把令牌放到 Cloudflare Worker（真账号）

做完这一步，浏览器里就再也没有 GitHub token 了——换电脑、换手机，输账号密码就能写。

免费的 Workers 计划每天 10 万次请求，这套代理用不到零头。

## 一、准备

```bash
npm i -g wrangler
wrangler login
```

在 `worker/` 目录里，先改 `wrangler.toml` 的 `SITE_ORIGIN`：

```toml
[vars]
SITE_ORIGIN = "https://yourname.github.io"
```

注意：必须和站点实际来源完全一致，**不要**带 `/test` 这种路径，也不要带结尾斜杠。

## 二、写入四个密钥

```bash
wrangler secret put GH_TOKEN          # classic token，只勾 gist
wrangler secret put USERNAME          # 你的登录名
wrangler secret put PASSWORD          # 你的登录密码
wrangler secret put SESSION_SECRET    # 随便一串 32 位以上随机字符
```

## 三、部署

```bash
wrangler deploy
```

它会给你一个地址，类似 `https://blog-api.yourname.workers.dev`。

## 四、前端打开代理模式

在 `assets/config.js` 里加一行：

```js
window.SITE = {
  /* …原有字段… */
  apiBase: "https://blog-api.yourname.workers.dev"
};
```

刷新页面，登录页会变成「服务端账号（Worker 代理）」，只要用户名 + 密码。
`GH` 的所有请求都会打到 Worker，由它带上 token 转发给 GitHub。

## 它做了什么 / 没做什么

- 只放行 `/gists` 和 `/gists/:id`，其他路径一律 404，避免变成通用 GitHub 代理。
- 校验 `Origin`，只接受 `SITE_ORIGIN` 发来的请求。
- 会话是 HttpOnly + Secure + SameSite=None 的签名 cookie，有效期 7 天；JS 读不到。
- **没有**做登录失败次数限制。想加的话接一个 KV 计数，或用 Cloudflare 的 Rate Limiting 规则挡 `/login`。
- 密码以明文形式存在 Worker 的环境变量里（Cloudflare 的 secret 存储）。要更稳可以改成存 `PASSWORD_HASH`，登录时在 Worker 里算 SHA-256 比对。

## 排错

| 现象 | 原因 |
|---|---|
| 浏览器报 CORS | `SITE_ORIGIN` 和实际来源不一致，带没带端口都要对上 |
| 登录成功但请求全 401 | cookie 没带上：确认请求是 `credentials: 'include'`，且站点是 https |
| `wrangler deploy` 报错 main | `wrangler.toml` 里 `main` 要指向 `worker.js`，且在这个目录执行 |

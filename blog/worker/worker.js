/**
 * blog-api —— Cloudflare Worker
 *
 * 作用：把 GitHub 令牌藏在服务端，前端只认自己的登录接口。
 * 这样浏览器里就再也没有 token 了，换设备输账号密码即可。
 *
 * 路由：
 *   POST /login    {username, password} -> 下发 HttpOnly 会话 cookie
 *   POST /logout   -> 清 cookie
 *   GET  /session  -> {username} / 401
 *   /gists、/gists/:id  -> 转发到 api.github.com（只放行这两类路径）
 */

const COOKIE = 'bs';
const WEEK = 7 * 24 * 3600;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';

    const cors = {
      'Access-Control-Allow-Origin': env.SITE_ORIGIN,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'Access-Control-Max-Age': '86400',
      'Access-Control-Expose-Headers': 'ETag, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset',
      Vary: 'Origin'
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    // 只给自己的站点用，避免变成公开代理
    if (origin && origin !== env.SITE_ORIGIN) {
      return json({ error: 'origin not allowed' }, 403, cors);
    }

    if (url.pathname === '/login' && request.method === 'POST') return login(request, env, cors);
    if (url.pathname === '/logout' && request.method === 'POST') return logout(cors);
    if (url.pathname === '/session' && request.method === 'GET') return session(request, env, cors);

    if (/^\/gists(\/[A-Za-z0-9]+)?$/.test(url.pathname)) return proxy(request, env, url, cors);

    return json({ error: 'not found' }, 404, cors);
  }
};

/* ---------- 会话 ---------- */

function b64url(bytes) {
  let s = '';
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const bin = atob(s + pad);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

const enc = new TextEncoder();

async function hmac(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return b64url(sig);
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function makeValue(env, username) {
  const exp = Math.floor(Date.now() / 1000) + WEEK;
  const payload = b64url(enc.encode(username)) + '.' + exp;
  const sig = await hmac(env.SESSION_SECRET, payload);
  return payload + '.' + sig;
}

async function readValue(env, value) {
  if (!value) return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [userB64, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!exp || exp * 1000 < Date.now()) return null;
  const expect = await hmac(env.SESSION_SECRET, userB64 + '.' + expStr);
  if (!safeEqual(sig, expect)) return null;
  let username = '';
  try {
    username = new TextDecoder().decode(unb64url(userB64));
  } catch (e) {
    return null;
  }
  return { username, exp };
}

function parseCookie(header) {
  if (!header) return '';
  const m = header.match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

async function currentUser(request, env) {
  return readValue(env, parseCookie(request.headers.get('Cookie')));
}

/* ---------- 路由实现 ---------- */

async function login(request, env, cors) {
  let body = {};
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: '请求体不是 JSON' }, 400, cors);
  }

  const user = String(body.username || '');
  const pass = String(body.password || '');
  const okUser = safeEqual(user, String(env.USERNAME || ''));
  const okPass = safeEqual(pass, String(env.PASSWORD || ''));
  if (!okUser || !okPass) {
    return json({ error: '用户名或密码不正确' }, 401, cors);
  }

  const value = await makeValue(env, user);
  const cookie = `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${WEEK}`;
  return json({ username: user }, 200, Object.assign({}, cors, { 'Set-Cookie': cookie }));
}

function logout(cors) {
  const cookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0`;
  return json({ ok: true }, 200, Object.assign({}, cors, { 'Set-Cookie': cookie }));
}

async function session(request, env, cors) {
  const u = await currentUser(request, env);
  if (!u) return json({ error: 'unauthorized' }, 401, cors);
  return json({ username: u.username, exp: u.exp }, 200, cors);
}

async function proxy(request, env, url, cors) {
  const u = await currentUser(request, env);
  if (!u) return json({ error: 'unauthorized' }, 401, cors);

  const target = 'https://api.github.com' + url.pathname + url.search;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: 'Bearer ' + env.GH_TOKEN,
    'User-Agent': 'blog-worker',
    'X-GitHub-Api-Version': '2022-11-28'
  };

  const init = { method: request.method, headers };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.text();
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(target, init);

  const out = Object.assign({}, cors, {
    'Content-Type': res.headers.get('Content-Type') || 'application/json'
  });
  ['etag', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset'].forEach((h) => {
    const v = res.headers.get(h);
    if (v) out[h] = v;
  });

  return new Response(res.body, { status: res.status, headers: out });
}

function json(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers)
  });
}

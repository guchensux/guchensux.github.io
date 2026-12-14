/**
 * gist.js —— GitHub Gist API 封装
 *
 * 只用 api.github.com，不依赖 gist.github.com 和 raw 域名（这两个常被墙）。
 * 一个 gist = 一篇文章，所以 GET /gists/:id 只会拿到这一篇的文件，不会串包。
 *
 * 缓存策略：
 * - 每个 gist 的响应按 ETag 存 localStorage，下次带 If-None-Match；
 * - 命中 304 时直接用本地副本，GitHub 不计入速率限制（官方行为）；
 * - 索引短 TTL、正文长 TTL，都可以用 force=true 强刷。
 */
const GH = (function () {
  const DEFAULT_API = 'https://api.github.com';
  const PREFIX = 'gh.v1.';
  let rate = null;

  /** 直连 api.github.com，或者走自己的 Worker 代理（config.js 里配 apiBase） */
  function base() {
    const s = window.SITE || {};
    return s.apiBase ? String(s.apiBase).replace(/\/+$/, '') : DEFAULT_API;
  }

  function isProxy() {
    return base() !== DEFAULT_API;
  }

  /* ---------- token：只放 sessionStorage，关标签页即失效 ---------- */

  function token() {
    try {
      if (typeof Auth !== 'undefined' && Auth.token()) return Auth.token();
      return sessionStorage.getItem('gh.token') || '';
    } catch (e) {
      return '';
    }
  }

  function setToken(t) {
    try {
      if (t) sessionStorage.setItem('gh.token', String(t).trim());
      else sessionStorage.removeItem('gh.token');
    } catch (e) {}
  }

  function hasToken() {
    if (isProxy()) return !!(typeof Auth !== 'undefined' && Auth.isLoggedIn());
    return !!token();
  }

  /* ---------- 缓存 ---------- */

  function readCache(key) {
    try {
      return JSON.parse(localStorage.getItem(PREFIX + key) || 'null');
    } catch (e) {
      return null;
    }
  }

  function writeCache(key, obj) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(obj));
    } catch (e) {
      // 配额满：清掉全部缓存后重试一次
      try {
        Object.keys(localStorage)
          .filter((k) => k.indexOf(PREFIX) === 0)
          .forEach((k) => localStorage.removeItem(k));
        localStorage.setItem(PREFIX + key, JSON.stringify(obj));
      } catch (e2) {}
    }
  }

  function dropCache(key) {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch (e) {}
  }

  function clearCache() {
    try {
      Object.keys(localStorage)
        .filter((k) => k.indexOf(PREFIX) === 0)
        .forEach((k) => localStorage.removeItem(k));
    } catch (e) {}
  }

  /* ---------- 速率限制 ---------- */

  function parseRate(res) {
    const limit = res.headers.get('x-ratelimit-limit');
    const remaining = res.headers.get('x-ratelimit-remaining');
    if (limit == null || remaining == null) return;
    rate = {
      limit: Number(limit),
      remaining: Number(remaining),
      reset: Number(res.headers.get('x-ratelimit-reset') || 0) * 1000,
      at: Date.now()
    };
  }

  function getRate() {
    return rate;
  }

  /* ---------- 核心请求 ---------- */

  function msgFor(status, data) {
    if (status === 401) return isProxy() ? '登录已过期，请重新登录（401）' : '令牌无效或已过期（401）';
    if (status === 403) {
      if (rate && rate.remaining === 0) {
        const t = new Date(rate.reset).toLocaleTimeString();
        return `已触发 GitHub 速率限制，${t} 后恢复。登录令牌可把额度提高到 5000 次/小时。`;
      }
      return '没有权限（403）';
    }
    if (status === 404) return '目标不存在（404）。若是私密 gist，未登录时读不到。';
    if (status === 422) return '请求内容不合法（422）：' + ((data && data.message) || '');
    return `请求失败（${status}）` + ((data && data.message) ? '：' + data.message : '');
  }

  async function request(path, opts) {
    const o = opts || {};
    const headers = { Accept: 'application/vnd.github+json' };
    if (!isProxy() && hasToken()) headers.Authorization = 'Bearer ' + token();

    const cacheKey = o.cacheKey || null;
    let cached = cacheKey ? readCache(cacheKey) : null;

    if (cached && !o.force && o.ttl && Date.now() - cached.ts < o.ttl) {
      return { data: cached.data, cached: true };
    }
    if (cached && cached.etag) headers['If-None-Match'] = cached.etag;
    if (o.body) headers['Content-Type'] = 'application/json';

    let res;
    try {
      res = await fetch(base() + path, {
        method: o.method || 'GET',
        headers,
        credentials: isProxy() ? 'include' : 'same-origin',
        body: o.body ? JSON.stringify(o.body) : undefined
      });
    } catch (e) {
      throw new Error('网络请求失败：' + e.message + '（api.github.com 不可达？）');
    }

    parseRate(res);

    if (res.status === 304 && cached) {
      return { data: cached.data, cached: true };
    }

    let data = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (e) {}
    }

    if (!res.ok) {
      throw new Error(msgFor(res.status, data));
    }

    if (cacheKey) writeCache(cacheKey, { etag: res.headers.get('etag'), data, ts: Date.now() });
    return { data, cached: false };
  }

  /* ---------- 业务方法 ---------- */

  function assertNoTruncation(gist) {
    const files = gist.files || {};
    for (const name of Object.keys(files)) {
      if (files[name].truncated) {
        throw new Error(
          `文件 ${name} 超过 1MB，接口返回的是截断内容。` +
            `由于 raw 域名不可用，单篇内容必须控制在 1MB 以内（编辑器会自动分片，正常不会触发）。`
        );
      }
    }
  }

  async function getGist(id, opts) {
    const o = opts || {};
    const ttl = o.ttl == null ? 10 * 60 * 1000 : o.ttl;
    const { data, cached } = await request('/gists/' + encodeURIComponent(id), {
      cacheKey: 'gist.' + id,
      ttl,
      force: o.force
    });
    assertNoTruncation(data);
    return { gist: data, cached };
  }

  async function createGist(description, files, isPublic) {
    const { data } = await request('/gists', {
      method: 'POST',
      body: { description, public: isPublic !== false, files }
    });
    dropCache('gist.' + data.id);
    return data;
  }

  async function updateGist(id, description, files) {
    const { data } = await request('/gists/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: { description, files }
    });
    dropCache('gist.' + id);
    return data;
  }

  async function deleteGist(id) {
    await request('/gists/' + encodeURIComponent(id), { method: 'DELETE' });
    dropCache('gist.' + id);
  }

  /** 列出当前账号的 gist（用于迁移/巡检，强制读第一页 100 条） */
  async function listGists(page) {
    const { data } = await request(`/gists?per_page=100&page=${page || 1}`, {});
    return data;
  }

  return {
    base,
    isProxy,
    token,
    setToken,
    hasToken,
    getRate,
    getGist,
    createGist,
    updateGist,
    deleteGist,
    listGists,
    clearCache
  };
})();

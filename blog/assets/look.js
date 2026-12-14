/**
 * look.js —— 外观（背景图 + 毛玻璃分块）
 *
 * 必须放在 <head>、app.css 之前同步执行。
 *
 * 关键点：背景不是「JS 建个 div 再淡入」，而是写进 documentElement 的 CSS 变量，
 * 由 body::before 直接绘制。这样页面第一帧就带着背景（图片命中 HTTP 缓存时是同步的），
 * 翻页不会再出现「先白一下、再淡进来」的闪烁。B 站那种不闪是因为它是 SPA：
 * 背景层在同一个文档里从头到尾没被销毁过；我们是多页面，只能靠「首帧就是最终样式」追平。
 *
 * 数据流（本地优先，云端只在不一致时平滑替换）：
 *   1. 首屏同步读 localStorage["blog.look"]，把 --bg-url / 模糊 / 遮罩写进 :root；
 *   2. 索引 gist 加载完，用 site.lookGist 找到外观 gist；
 *   3. 拉回 look.json，与本机不同才换：新图先盖一层 .bg-swap 淡入，再提交变量。
 */
const Look = (function () {
  const KEY = 'blog.look';
  const FILE = 'look.json';
  const DEF = { url: '', blur: 18, dim: 42, alpha: 78, cardBlur: 14, gistId: '' };

  function read() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null');
      return o && typeof o === 'object' ? o : {};
    } catch (e) {
      return {};
    }
  }

  function clamp(v, min, max, dft) {
    const n = Number(v);
    if (!isFinite(n)) return dft;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function clean(o) {
    const out = {};
    out.url = String((o && o.url) || '').trim();
    out.blur = clamp(o && o.blur, 0, 40, DEF.blur);
    out.dim = clamp(o && o.dim, 0, 85, DEF.dim);
    out.alpha = clamp(o && o.alpha, 30, 100, DEF.alpha);
    out.cardBlur = clamp(o && o.cardBlur, 0, 30, DEF.cardBlur);
    out.gistId = String((o && o.gistId) || '').trim();
    return out;
  }

  function write(o) {
    try {
      localStorage.setItem(KEY, JSON.stringify(o));
    } catch (e) {}
  }

  let cfg = clean(read());
  let currentUrl = '';

  function cssUrl(u) {
    return u ? 'url("' + u.replace(/"/g, '%22') + '")' : 'none';
  }

  /** 让浏览器尽早开始下图，而不是等 CSS 解析到 body::before 才发现有张图 */
  function preload(u) {
    const old = document.getElementById('bg-preload');
    if (old) old.remove();
    if (!u) return;
    const l = document.createElement('link');
    l.id = 'bg-preload';
    l.rel = 'preload';
    l.as = 'image';
    l.href = u;
    (document.head || document.documentElement).appendChild(l);
  }

  /**
   * 换背景。smooth=true 且确实是从 A 换到 B 时才用浮层交叉淡入；
   * 首屏、清空、换到同一张都不做动画——首屏还做动画，就是「闪」的来源。
   */
  function setUrl(url, smooth) {
    const el = document.documentElement;
    if (url === currentUrl) {
      el.style.setProperty('--bg-url', cssUrl(url));
      return;
    }
    if (!smooth || !url || !currentUrl || !document.body) {
      el.style.setProperty('--bg-url', cssUrl(url));
      currentUrl = url;
      return;
    }
    const ov = document.createElement('div');
    ov.className = 'bg-swap';
    ov.style.backgroundImage = cssUrl(url);
    document.body.appendChild(ov);
    requestAnimationFrame(function () {
      ov.style.opacity = '1';
    });
    window.setTimeout(function () {
      el.style.setProperty('--bg-url', cssUrl(url));
      currentUrl = url;
      ov.style.opacity = '0';
      window.setTimeout(function () {
        if (ov.parentNode) ov.parentNode.removeChild(ov);
      }, 700);
    }, 560);
  }

  function apply(smooth) {
    const el = document.documentElement;
    const on = !!cfg.url;
    el.setAttribute('data-look', on ? 'on' : 'off');
    el.style.setProperty('--bg-blur', cfg.blur + 'px');
    el.style.setProperty('--look-alpha', String(cfg.alpha));
    el.style.setProperty('--look-card-blur', cfg.cardBlur + 'px');

    // 遮罩跟着主题走：深色压黑，浅色铺白。否则浅色主题里深色文字压在暗背景上没法读
    const dark = typeof Theme !== 'undefined' && Theme.resolved(Theme.current()) === 'dark';
    const veil = dark ? '8, 10, 14' : '255, 255, 255';
    el.style.setProperty('--bg-veil', 'rgba(' + veil + ', ' + (cfg.dim / 100).toFixed(3) + ')');

    if (on) preload(cfg.url);
    setUrl(cfg.url, !!smooth);
  }

  /* ---------- 读写 ---------- */

  function get() {
    return Object.assign({}, cfg);
  }

  function set(patch) {
    cfg = clean(Object.assign({}, cfg, patch || {}));
    write(cfg);
    apply(true);
    return cfg;
  }

  function reset() {
    cfg = clean({ gistId: cfg.gistId });
    write(cfg);
    apply(true);
    return cfg;
  }

  function payload() {
    return { v: 1, url: cfg.url, blur: cfg.blur, dim: cfg.dim, alpha: cfg.alpha, cardBlur: cfg.cardBlur };
  }

  /* ---------- 云端 ---------- */

  function canWrite() {
    return typeof GH !== 'undefined' && GH.hasToken();
  }

  async function push() {
    if (typeof GH === 'undefined') throw new Error('页面还没加载完，请稍后再试');
    if (!canWrite()) throw new Error('保存到云端需要先登录（令牌只存在当前标签页）');
    const body = { content: JSON.stringify(payload(), null, 2) };
    if (cfg.gistId) {
      await GH.updateGist(cfg.gistId, 'blog:appearance', { [FILE]: body });
    } else {
      const g = await GH.createGist('blog:appearance', { [FILE]: body }, false);
      cfg.gistId = g.id;
      write(cfg);
    }
    try {
      if (typeof Store !== 'undefined' && Store.get()) {
        const idx = Store.get();
        idx.site = idx.site || {};
        if (idx.site.lookGist !== cfg.gistId) {
          idx.site.lookGist = cfg.gistId;
          await Store.saveIndex();
        }
      }
    } catch (e) {
      console.info('[look] 索引里没写上 lookGist（可能只读）：' + e.message);
    }
    return cfg.gistId;
  }

  function payload0(c) {
    return { url: c.url, blur: c.blur, dim: c.dim, alpha: c.alpha, cardBlur: c.cardBlur };
  }

  async function pull(opts) {
    const id = (opts && opts.id) || cfg.gistId;
    if (!id) throw new Error('还没有绑定外观 gist');
    if (typeof GH === 'undefined') throw new Error('页面还没加载完，请稍后再试');
    const { gist } = await GH.getGist(id, { force: !!(opts && opts.force), ttl: 5 * 60 * 1000 });
    const f = gist.files && gist.files[FILE];
    if (!f) throw new Error('这个 gist 里没有 ' + FILE);
    if (f.truncated) throw new Error(FILE + ' 太大了（超过 1MB），无法读取');
    let data;
    try {
      data = JSON.parse(f.content);
    } catch (e) {
      throw new Error(FILE + ' 解析失败：' + e.message);
    }
    const next = clean(Object.assign({}, data, { gistId: id }));
    const same = JSON.stringify(payload0(next)) === JSON.stringify(payload0(cfg));
    cfg = next;
    write(cfg);
    apply(!same);
    return { changed: !same, cfg: get() };
  }

  let started = false;

  /** 索引一加载完就调一次；同一个页面只跑一次 */
  async function sync(idx) {
    if (started) return null;
    started = true;
    const fromIdx = idx && idx.site && idx.site.lookGist;
    const id = cfg.gistId || (fromIdx ? String(fromIdx).trim() : '');
    if (!id) return null;
    if (!cfg.gistId) {
      cfg.gistId = id;
      write(cfg);
    }
    if (typeof GH === 'undefined') return null;
    try {
      return await pull({ id: id });
    } catch (e) {
      console.info('[look] 云端外观未加载：' + e.message);
      return null;
    }
  }

  function status() {
    if (!cfg.gistId) return '还没有云端副本';
    return '已绑定外观 gist ' + cfg.gistId.slice(0, 8) + '…';
  }

  // 切主题时遮罩要在黑/白之间切换，跟着重算一次
  if (typeof Theme !== 'undefined' && Theme.onChange) Theme.onChange(function () { apply(false); });

  // 首屏立即应用：这一步在 head 里跑，第一帧就带着背景
  apply(false);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (cfg.url) apply(false);
    });
  }

  return { get, set, reset, apply, push, pull, sync, status, payload, canWrite, KEY };
})();

if (typeof window !== 'undefined') window.Look = Look;
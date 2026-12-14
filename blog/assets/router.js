/**
 * router.js —— 全站只加载一个文档，之后只换视图
 *
 *   #/            全部文章      #/read?a=xxx        阅读
 *   #/loose       散章          #/group?t=book&id=x 文集 / 合集详情
 *   #/books       文集          #/edit?a=xxx        写文章
 *                               #/bookedit?id=x     文集信息
 *
 * 为什么这么做：多页面每跳一次都是一个新文档，背景层、顶栏、DOM 全部重建，
 * 再快也会有一帧空白 —— 这就是「切换页面背景闪一下」的来源。现在文档从进站到关闭
 * 都没换过，body::before 画的背景一直在，顶栏也不重建，所以不闪。
 *
 * 页面本体在 assets/views/*.js：每个模块给出 html() 和 mount()，路由负责挂载。
 */
const Router = (function () {
  const VIEWS = {
    '/': { file: 'home', sub: 'all' },
    '/all': { file: 'home', sub: 'all' },
    '/loose': { file: 'home', sub: 'loose' },
    '/books': { file: 'home', sub: 'books' },
    '/read': { file: 'read' },
    '/group': { file: 'group' },
    '/edit': { file: 'edit' },
    '/bookedit': { file: 'bookedit' }
  };

  /* 老地址兜底（正常由 404.html 处理，这里只防手写链接） */
  const LEGACY = {
    'index.html': '/', 'read.html': '/read', 'group.html': '/group',
    'edit.html': '/edit', 'bookedit.html': '/bookedit'
  };

  const DEPS = {};           // 已加载的依赖脚本
  let currentFile = null;    // 当前挂着的视图，用来判断「同视图换子页」
  let seq = 0;               // 导航序号：加载期间又跳了一次，旧的那次作废

  function toast(msg) {
    if (typeof UI !== 'undefined' && UI.toast) UI.toast(msg);
    else console.error(msg);
  }

  /* ---------- 地址解析 ---------- */

  function parse() {
    let h = String(location.hash || '').replace(/^#/, '');
    if (!h) h = '/';
    const i = h.indexOf('?');
    let path = i < 0 ? h : h.slice(0, i);
    const query = i < 0 ? '' : h.slice(i + 1);
    path = ('/' + path.replace(/^\/+/, '')).replace(/\/+$/, '');
    return { path: path || '/', query: query };
  }

  function routeOf(path) {
    return VIEWS[path] || VIEWS['/'];
  }

  /** 各种写法统一成 #/xxx?yyy */
  function norm(addr) {
    let h = String(addr == null ? '' : addr).trim();
    if (!h) return '';
    h = h.replace(/^#/, '');
    const qi = h.indexOf('?');
    let path = qi < 0 ? h : h.slice(0, qi);
    let qs = qi < 0 ? '' : h.slice(qi);
    path = path.replace(/^\.?\/?/, '/');
    const file = path.split('/').pop() || '';

    if (file === 'shelf.html') {
      // shelf.html?t=books → #/books（老的视图存根）
      path = /t=books/.test(qs) ? '/books' : /t=loose/.test(qs) ? '/loose' : '/';
      qs = '';
    } else if (LEGACY[file]) {
      path = LEGACY[file];
      // 首页视图换成路由：#/?view=books → #/books
      if (path === '/' && /[?&]view=(loose|books)/.test(qs)) {
        const p = new URLSearchParams(qs);
        const v = p.get('view');
        p.delete('view');
        path = '/' + v;
        const rest = p.toString();
        qs = rest ? '?' + rest : '';
      }
    }
    return '#' + path + qs;
  }

  function hrefOf(path, query) {
    return '#' + path + (query ? '?' + query : '');
  }

  /* ---------- 视图脚本 ---------- */

  const SCRIPTS = {};        // src -> Promise，同一个脚本只加载一次、并发等同一个

  function loadScript(src) {
    if (SCRIPTS[src]) return SCRIPTS[src];   // 注意：等的是「加载完成」，不是「标签已插入」
    SCRIPTS[src] = new Promise(function (resolve, reject) {
      const el = document.createElement('script');
      el.src = src;
      el.setAttribute('data-router-src', src);
      el.onload = function () { resolve(); };
      el.onerror = function () {
        delete SCRIPTS[src];                 // 失败的下次还能重试
        reject(new Error('脚本加载失败：' + src));
      };
      document.head.appendChild(el);
    });
    return SCRIPTS[src];
  }

  async function loadDeps(mod) {
    const deps = mod.deps || [];
    for (let i = 0; i < deps.length; i++) {
      const d = deps[i];
      if (DEPS[d]) continue;
      await loadScript('assets/' + d);
      DEPS[d] = 1;
    }
  }

  async function ensure(mod) {
    if (!(window.Views && window.Views[mod.file])) {
      await loadScript('assets/views/' + mod.file + '.js');
    }
    const view = window.Views && window.Views[mod.file];
    if (!view) throw new Error('视图没注册：' + mod.file);
    await loadDeps(view);
    return view;
  }

  /* ---------- 渲染 ---------- */

  async function render() {
    const r = parse();
    const mod = routeOf(r.path);
    const mine = ++seq;
    let view;
    try {
      view = await ensure(mod);
    } catch (e) {
      console.error('[router] 视图加载失败：', e && e.message);
      toast('页面加载失败：' + (e && e.message));
      return;
    }
    if (mine !== seq) return;          // 期间又跳了一次，这次作废

    // 地址规范化：#/all → #/
    if (r.path === '/all' && location.hash !== '#/') {
      try { history.replaceState(null, '', '#/'); } catch (e) {}
    }

    // 同一个视图里换子页（/ ↔ /loose ↔ /books）不重新挂载，原地换内容
    if (currentFile === mod.file && typeof view.update === 'function') {
      view.update(mod.sub, r.query);
      return;
    }

    const app = document.getElementById('app');
    if (!app) return;
    currentFile = mod.file;
    app.innerHTML = view.html();
    try {
      if (typeof view.mount === 'function') view.mount(mod.sub, r.query);
    } catch (e) {
      console.error('[router] 视图挂载出错：', e);
      toast('页面加载出错：' + e.message);
    }
    window.scrollTo(0, 0);
  }

  function go(addr) {
    const h = norm(addr);
    if (!h) return;
    if (location.hash === h) { render(); return; }
    location.hash = h;
  }

  /* ---------- 拦截站内链接：只认 #/… ---------- */

  function onClick(e) {
    if (e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    if (a.target && a.target !== '_self') return;
    if (a.hasAttribute('download') || a.hasAttribute('data-nospa')) return;
    const href = a.getAttribute('href') || '';
    if (href.slice(0, 2) !== '#/') return;      // 外链、页内锚点、老页面一律放行
    e.preventDefault();
    go(href);
  }

  function boot() {
    // 老式地址 index.html?view=books → #/books（只换地址，不整页跳）
    if (!location.hash && location.search) {
      const q = new URLSearchParams(location.search);
      const v = q.get('view');
      if (v === 'loose' || v === 'books') {
        q.delete('view');
        const qs = q.toString();
        try {
          history.replaceState(null, '', hrefOf('/' + v, qs));
        } catch (e) {}
      }
    }
    render();
  }

  document.addEventListener('click', onClick);
  window.addEventListener('hashchange', render);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  return {
    go: go,
    render: render,
    norm: norm,
    parse: parse,
    routeOf: routeOf,
    hrefOf: hrefOf,
    current: function () { return currentFile; }
  };
})();

if (typeof window !== 'undefined') window.Router = Router;
/* assets/views/group.js —— 文集 / 合集详情
   由 #/ 的哈希路由挂载（#/group），自己不是页面。 */
(function () {
  window.Views = window.Views || {};

  window.Views.group = {
    deps: [],
    html: function () {
      return `<div class="wrap">
  <div class="crumbs-host"><div id="crumbs"></div></div>
  <div id="notice"></div>

  <div class="layout">
    <!-- 左栏：封面、标题、作者、简介、外链、操作（与首页侧栏同宽） -->
    <aside class="tree-col book-side">
      <div class="book-hero" id="hero" style="display:none"><img id="hero-img" alt="" onerror="this.parentNode.style.display='none'"></div>
      <div class="side-kicker" id="kicker">文集</div>
      <h1 class="side-book-title" id="page-title">…</h1>
      <p class="side-sub" id="page-sub"></p>
      <div class="book-byline" id="byline" style="display:none"></div>
      <div class="book-links" id="links" style="display:none"></div>
      <div class="head-actions" id="head-actions"></div>
    </aside>

    <main>
      <section id="body"></section>
      <div class="status-line" id="status"></div>
    </main>
  </div>
</div>`;
    },
    mount: function (sub, query) {
  /* 挂载令牌：路由再次挂载本视图后，这次挂载的异步回调必须停手，
     否则会把上一条数据写进新的 DOM 里（SPA 才会有的竞态）。 */
  var TOKEN = (window.Views.group.token = {});
  function stale() { return window.Views.group.token !== TOKEN; }
  var IDX = null;
  var t = 'book';   // book | coll
  var id = '';

  var elBody = document.getElementById('body');
  var elStatus = document.getElementById('status');
  var elNotice = document.getElementById('notice');
  var elHero = document.getElementById('hero');
  var elHeroImg = document.getElementById('hero-img');
  var elKicker = document.getElementById('kicker');
  var elTitle = document.getElementById('page-title');
  var elSub = document.getElementById('page-sub');
  var elByline = document.getElementById('byline');
  var elLinks = document.getElementById('links');
  var elActions = document.getElementById('head-actions');

  function readParams() {
    t = UI.param('t') === 'coll' ? 'coll' : 'book';
    id = UI.param('id') || '';
  }

  function row(a, n) {
    return '<li class="toc-row">' +
      '<a href="#/read?a=' + encodeURIComponent(a.id) + '">' +
        (n != null ? '<span class="num">' + n + '</span>' : '') +
        '<span class="ti">' + UI.esc(a.title) + '</span>' +
        (a.locked ? '<span class="badge-lock">加密</span>' : '') +
      '</a></li>';
  }

  /* ---------- 文集 ---------- */

  function renderBook() {
    var b = Store.books().find(function (x) { return x.id === id; });
    if (!b) {
      elBody.innerHTML = '<div class="empty">找不到这本文集，可能已经被删掉了。</div>';
      return;
    }

    var vols = Store.volumes(b.id);
    var list = Store.articles({ book: b.id });
    var stats = vols.length + ' 卷 · ' + list.length + ' 篇';

    elKicker.textContent = b.shelf || '文集';
    elTitle.textContent = b.title;
    elSub.textContent = b.desc ? b.desc : stats;
    document.title = b.title;

    // 封面：完整显示，不裁剪
    var cover = UI.safeUrl(b.cover);
    if (cover) {
      elHero.style.display = '';
      elHeroImg.src = cover;
    } else {
      elHero.style.display = 'none';
    }

    // 没有简介时 sub 已经显示了 stats，byline 不再重复一遍
    var by = [];
    if (b.author) by.push('作者：' + UI.esc(b.author));
    if (b.desc) by.push(stats);
    if (list.length) {
      var last = list.map(function (a) { return a.updated || a.date; }).sort().pop();
      if (last) by.push('最近更新 ' + UI.fmtFull(last));
    }
    if (by.length) {
      elByline.innerHTML = by.join('<br>');
      elByline.style.display = '';
    } else {
      elByline.style.display = 'none';
    }

    var links = (b.links || []).filter(function (l) { return l && UI.safeUrl(l.url); });
    if (links.length) {
      elLinks.innerHTML = links.map(function (l) {
        return '<a class="book-link" href="' + UI.esc(UI.safeUrl(l.url)) + '" target="_blank" rel="noopener">' +
          UI.esc(l.label || l.url) + '</a>';
      }).join('');
      elLinks.style.display = '';
    } else {
      elLinks.style.display = 'none';
    }

    elActions.innerHTML = '';
    if (Auth.isLoggedIn()) {
      elActions.innerHTML =
        '<a class="btn btn-sm" href="#/edit?book=' + encodeURIComponent(b.id) + '">＋ 写新章</a>' +
        '<a class="btn btn-sm" href="#/bookedit?id=' + encodeURIComponent(b.id) + '">编辑文集信息</a>';
    }

    if (!list.length) {
      elBody.innerHTML = '<div class="empty">这本文集还没有章节。</div>';
      return;
    }

    var orphan = list.filter(function (a) { return !a.volume; });
    var html = '';

    vols.forEach(function (v) {
      var chs = Store.articles({ book: b.id, volume: v.id });
      html += '<div class="vol">' +
        '<div class="vol-head"><h3>' + UI.esc(v.title) + '</h3>' +
        '<span class="n">' + chs.length + ' 篇</span></div>' +
        (chs.length
          ? '<ol class="toc-list">' + chs.map(function (a, i) { return row(a, i + 1); }).join('') + '</ol>'
          : '<div class="vol-empty">这一卷还是空的。</div>') +
        '</div>';
    });

    if (orphan.length) {
      html += '<div class="vol"><div class="vol-head"><h3>未分卷</h3>' +
        '<span class="n">' + orphan.length + ' 篇</span></div>' +
        '<ol class="toc-list">' + orphan.map(function (a, i) { return row(a, i + 1); }).join('') + '</ol></div>';
    }
    elBody.innerHTML = html;
  }

  /* ---------- 合集：小节是分组，小节下面才是文章 ---------- */

  function renderColl() {
    var c = Store.collection(id);
    if (!c) {
      elBody.innerHTML = '<div class="empty">找不到这个合集。</div>';
      return;
    }

    var list = Store.articles({ collection: c.id });
    var secs = Store.sections(c.id);
    var noSec = list.filter(function (a) { return !a.section || !Store.section(a.section); });
    var stats = secs.length + ' 个小节 · ' + list.length + ' 篇';

    elKicker.textContent = '合集';
    elTitle.textContent = c.title;
    elSub.textContent = c.desc || stats;
    // 有简介时 sub 是简介，署名行补统计；没简介时 sub 就是统计，不再重复
    if (c.desc) {
      elByline.innerHTML = stats;
      elByline.style.display = '';
    } else {
      elByline.style.display = 'none';
    }
    document.title = c.title;
    elHero.style.display = 'none';
    elLinks.style.display = 'none';

    elActions.innerHTML = '';
    if (Auth.isLoggedIn()) {
      elActions.innerHTML =
        '<a class="btn btn-sm" href="#/edit?coll=' + encodeURIComponent(c.id) + '">＋ 写新篇</a>';
    }
    if (list.length) {
      elActions.innerHTML += '<a class="btn btn-sm btn-primary" href="#/read?a=' +
        encodeURIComponent(list[0].id) + '">读第一篇</a>';
    }

    if (!list.length && !secs.length) {
      elBody.innerHTML = '<div class="empty">这个合集还没有小节。</div>';
      return;
    }

    var html = '';
    secs.forEach(function (s) {
      var arts = list.filter(function (a) { return a.section === s.id; });
      html += '<div class="vol">' +
        '<div class="vol-head"><h3>' + UI.esc(s.title) + '</h3>' +
        '<span class="n">' + arts.length + ' 篇</span></div>' +
        (arts.length
          ? '<ol class="toc-list">' + arts.map(function (a, i) { return row(a, i + 1); }).join('') + '</ol>'
          : '<div class="vol-empty">这一节还没有文章。</div>') +
        '</div>';
    });

    if (noSec.length) {
      html += '<div class="vol"><div class="vol-head"><h3>未归入小节</h3>' +
        '<span class="n">' + noSec.length + ' 篇</span></div>' +
        '<ol class="toc-list">' + noSec.map(function (a, i) { return row(a, i + 1); }).join('') + '</ol></div>';
    }
    elBody.innerHTML = html;
  }

  /* ---------- 启动 ---------- */

  function paintCrumbs() {
    if (t === 'coll') {
      var c = Store.collection(id);
      Shell.setCrumbs([
        { t: '全部文章', href: '#/' },
        { t: '散章', href: '#/loose' },
        { t: c ? c.title : '合集' }
      ]);
    } else {
      var b = Store.books().find(function (x) { return x.id === id; });
      var items = [
        { t: '全部文章', href: '#/' },
        { t: '文集', href: '#/books' }
      ];
      if (b && b.shelf) {
        items.push({ t: b.shelf, href: '#/books?shelf=' + encodeURIComponent(b.shelf) });
      }
      items.push({ t: b ? b.title : '文集' });
      Shell.setCrumbs(items);
    }
  }

  async function boot() {
    if (!window.SITE || !SITE.indexGistId) {
      Shell.mount({ current: t === 'coll' ? 'loose' : 'books' });
      elNotice.innerHTML = '<div class="notice">站点还没初始化：先打开 <a href="setup.html">setup.html</a>。</div>';
      return;
    }

    Shell.mount({ current: t === 'coll' ? 'loose' : 'books' });
    Shell.skeletonCrumbs();

    // 上一页的索引快照：封面、标题、章节列表立刻出现，不用等网络
    var snap = Store.peek();
    if (snap) {
      IDX = snap;
      try {
        if (t === 'coll') renderColl(); else renderBook();
        paintCrumbs();
      } catch (e) {}
    }

    Auth.restore().catch(function () { return false; }).then(function () {
      Shell.refreshAuth();
      // 登录态回来了：重画一次，编辑入口才会出现（首屏那次还是未登录）
      if (Auth.isLoggedIn()) {
        try { if (t === 'coll') renderColl(); else renderBook(); paintCrumbs(); } catch (e) {}
      }
    });

    if (!snap) elStatus.textContent = '正在读取索引…';
    try {
      IDX = await Store.load();
      if (stale()) return;
      Shell.setTitle((IDX.site && IDX.site.title) || '我的博客');
      if (t === 'coll') renderColl(); else renderBook();
      paintCrumbs();
      UI.setStatus(elStatus, UI.rateText() || '', '');
    } catch (e) {
      if (stale()) return;
      elBody.innerHTML = '<div class="empty" style="color:var(--danger)">加载失败：' + UI.esc(e.message) + '</div>';
    }
  }

  readParams();
  boot();
    }
  };
})();

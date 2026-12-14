/* assets/views/read.js —— 阅读页
   由 #/ 的哈希路由挂载（#/read），自己不是页面。 */
(function () {
  window.Views = window.Views || {};

  window.Views.read = {
    deps: [],
    html: function () {
      return `<div class="wrap">
  <div class="crumbs-host"><div id="crumbs"></div></div>

  <div class="read-layout">
    <!-- 左栏：操作 + 本页目录，与首页的侧栏同宽同比例 -->
    <aside class="side">
      <div class="side-actions">
        <a class="btn btn-sm" id="btn-back" href="#/">← 返回目录</a>
        <a class="btn btn-sm" id="btn-edit" href="#" style="display:none">编辑本文</a>
        <button class="btn btn-sm" id="btn-print">打印 / 存 PDF</button>
      </div>
      <div id="side-toc" class="toc-block"></div>
    </aside>

    <main>
      <article class="article">
        <header class="article-head">
          <div class="kicker" id="kicker" style="display:none"></div>
          <h1 id="title" class="sk-title" aria-busy="true"></h1>
          <div class="meta" id="meta"></div>
        </header>
        <div class="article-body">
          <div id="body">
            <div class="sk-body" aria-hidden="true">
              <span class="sk-line"></span><span class="sk-line"></span>
              <span class="sk-line short"></span><span class="sk-line"></span>
              <span class="sk-line"></span><span class="sk-line shorter"></span>
            </div>
          </div>
        </div>
      </article>

      <nav class="pager" id="pager"></nav>
      <div class="pager-hint" id="pager-hint">键盘左右方向键可以翻页</div>
      <div class="status-line" id="status"></div>
    </main>
  </div>
</div>`;
    },
    mount: function (sub, query) {
  /* 挂载令牌：路由再次挂载本视图后，这次挂载的异步回调必须停手，
     否则会把上一条数据写进新的 DOM 里（SPA 才会有的竞态）。 */
  var TOKEN = (window.Views.read.token = {});
  function stale() { return window.Views.read.token !== TOKEN; }
  var id = UI.param('a');
  var elBody = document.getElementById('body');
  var elStatus = document.getElementById('status');
  var r = null;
  var tocTimer = null;

  function fail(msg) {
    elBody.innerHTML = '<div class="locked"><p class="err">' + UI.esc(msg) + '</p>' +
      '<p><a class="btn btn-sm" href="#/">返回目录</a></p></div>';
    UI.setStatus(elStatus, '', 'error');
  }

  /* ---------- 加密文章的解锁 ---------- */

  function showLockPanel(err) {
    var hint = (r.meta && r.meta.hint) ? UI.esc(r.meta.hint) : '';
    var isPwd = r.meta.wrap && r.meta.wrap.mode === 'pwd';
    elBody.innerHTML =
      '<div class="locked">' +
        '<div class="lock-icon">🔒</div>' +
        '<p>这篇内容已加密</p>' +
        (hint ? '<p class="hint">提示：' + hint + '</p>' : '') +
        (err ? '<p class="err">' + UI.esc(err) + '</p>' : '') +
        '<p><button class="btn btn-primary" id="btn-reveal">' +
          (isPwd ? '输入本篇密码' : '输入内容密码') + '</button></p>' +
      '</div>';
    document.getElementById('btn-reveal').onclick = function () { reveal(); };
  }

  async function getDEK() {
    var wrap = r.meta.wrap;
    if (!wrap) throw new Error('meta.json 里缺少 wrap 字段，无法解密');
    if (wrap.mode === 'pwd') {
      var pw = await UI.ask('输入本篇密码', { type: 'password', desc: r.meta.hint || '' });
      if (pw == null) return null;
      return Sec.unwrapDEKWithPassword(pw, wrap);
    }
    var sk = Sec.loadSession();
    if (!sk) {
      var p = await UI.ask('输入内容密码', { type: 'password', desc: '与站点密码一致，解锁后本标签页内有效。' });
      if (p == null) return null;
      sk = await Sec.openVault(p);
      Sec.saveSession(sk);
    }
    return Sec.unwrapDEK(sk, wrap);
  }

  async function reveal() {
    elBody.innerHTML = '<p style="color:var(--muted)">正在解密…</p>';
    try {
      var dek = await getDEK();
      if (stale()) return;
      if (!dek) { showLockPanel(); return; }
      var text = await Sec.decryptBody(r.meta.content.iv, Sec.unb64(r.raw), dek);
      if (stale()) return;
      render(text);
    } catch (e) {
      var nm = (e && e.name) || '';
      if (nm === 'OperationError' || /解密/.test(String(e.message))) {
        showLockPanel('密码不正确，请重试');
      } else {
        fail(e.message);
      }
    }
  }

  /* ---------- 正文 ---------- */

  function styleOf() {
    var st = (r.meta && r.meta.style) || (r.entry && r.entry.style) || {};
    return { size: st.size || 'md', font: st.font || 'sans' };
  }

  function render(text) {
    var out = MD.render(text);
    var st = styleOf();
    elBody.innerHTML = '<div class="markdown prose" data-size="' + st.size +
      '" data-font="' + st.font + '">' + out.html + '</div>';
    buildToc(out.toc);
  }

  function buildToc(toc) {
    var host = document.getElementById('side-toc');
    if (!toc || toc.length < 2) { host.innerHTML = ''; return; }

    var html = '<div class="side-title">本页目录</div><div class="toc" id="toc">';
    toc.forEach(function (h) {
      html += '<div class="lv' + h.level + '" data-id="' + h.id + '">' + UI.esc(h.text) + '</div>';
    });
    html += '</div>';
    host.innerHTML = html;

    var links = UI.qsa('#toc div[data-id]');
    links.forEach(function (d) {
      d.onclick = function () {
        var el = document.getElementById(d.dataset.id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
    });

    if (!('IntersectionObserver' in window)) return;
    var byId = {};
    links.forEach(function (d) { byId[d.dataset.id] = d; });

    var heads = UI.qsa('.prose h1, .prose h2, .prose h3, .prose h4, .prose h5, .prose h6');
    var side = host.closest ? host.closest('.side') : null;

    // 目录比一屏长时，让当前小节自己滚进可视区（只滚左栏，不动整页）
    function revealItem(d) {
      if (!side || side.scrollHeight <= side.clientHeight) return;
      var rb = d.getBoundingClientRect(), rs = side.getBoundingClientRect();
      if (rb.top < rs.top + 6) side.scrollTop -= (rs.top + 6 - rb.top);
      else if (rb.bottom > rs.bottom - 6) side.scrollTop += (rb.bottom - rs.bottom + 6);
    }

    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var d = byId[en.target.id];
        if (!d) return;
        links.forEach(function (x) { x.classList.remove('on'); });
        d.classList.add('on');
        revealItem(d);
      });
    }, { rootMargin: '-80px 0px -70% 0px', threshold: 0 });
    heads.forEach(function (h) { obs.observe(h); });
  }

  /* ---------- 归属：文集 / 卷 / 合集 ---------- */

  function ctx() {
    var e = r.entry;
    var o = { book: null, vol: null, coll: null };
    if (e.book) {
      o.book = Store.books().find(function (x) { return x.id === e.book; }) || null;
      if (e.volume) {
        o.vol = Store.volumes(e.book).find(function (x) { return x.id === e.volume; }) || null;
      }
    } else if (e.collection) {
      o.coll = Store.collection(e.collection);
    }
    return o;
  }

  function breadcrumbList() {
    var e = r.entry;
    var c = ctx();
    var items = [{ t: '全部文章', href: '#/' }];

    if (c.book) {
      items.push({ t: '文集', href: '#/books' });
      items.push({ t: c.book.title, href: '#/group?t=book&id=' + encodeURIComponent(c.book.id) });
      if (c.vol) items.push({ t: c.vol.title });
    } else if (c.coll) {
      items.push({ t: '散章', href: '#/loose' });
      items.push({ t: c.coll.title, href: '#/group?t=coll&id=' + encodeURIComponent(c.coll.id) });
      if (e.section) {
        var secCrumb = Store.section(e.section);
        if (secCrumb) items.push({ t: secCrumb.title });
      }
    } else {
      items.push({ t: '散章', href: '#/loose' });
    }

    items.push({ t: e.title || '无题' });
    return items;
  }

  function renderHead() {
    var e = r.entry, m = r.meta || {};
    var c = ctx();
    var title = e.title || m.title || '无题';
    document.getElementById('title').textContent = title;
    document.title = title + ' · ' + Shell.siteTitle();

    var kicker = document.getElementById('kicker');
    var bits = [];
    if (c.book) {
      bits.push(c.book.title);
      if (c.vol) bits.push(c.vol.title);
    } else if (c.coll) {
      bits.push('合集 · ' + c.coll.title);
      if (e.section) {
        var secKick = Store.section(e.section);
        if (secKick) bits.push(secKick.title);
      }
    }
    if (bits.length) { kicker.textContent = bits.join(' · '); kicker.style.display = ''; }

    var meta = ['<span>发布于 ' + UI.fmtDate(e.date) + '</span>'];
    var upd = e.updated || (m && m.updated);
    if (upd) meta.push('<span class="stamp">最后编辑 ' + UI.fmtFull(upd) + '</span>');
    if (m.locked) meta.push('<span class="badge-lock">加密</span>');
    if (e.words) meta.push('<span>' + e.words + ' 字</span>');
    if (m.content && m.content.parts > 1) meta.push('<span>' + m.content.parts + ' 个分片</span>');
    (e.tags || []).forEach(function (t) { meta.push('<span class="tag">' + UI.esc(t) + '</span>'); });
    document.getElementById('meta').innerHTML = meta.join('');

    Shell.setCrumbs(breadcrumbList());

    // 返回按钮回到这篇所属的那一层
    var back = document.getElementById('btn-back');
    var label = '← 返回';
    if (c.book) {
      back.href = '#/group?t=book&id=' + encodeURIComponent(c.book.id);
      label += '文集';
    } else if (c.coll) {
      back.href = '#/group?t=coll&id=' + encodeURIComponent(c.coll.id);
      label += '合集';
    } else {
      back.href = '#/loose';
      label += '散章';
    }
    back.textContent = label;
  }

  /* ---------- 上一篇 / 下一篇 ---------- */

  function pagerList() {
    var e = r.entry;
    if (e.book) {
      // 同一卷内按 order 排；文章没分卷时就按整本文集排
      return e.volume
        ? Store.articles({ book: e.book, volume: e.volume })
        : Store.articles({ book: e.book });
    }
    if (e.collection) return Store.articles({ collection: e.collection });
    // 没进合集的散章按时间走；进了合集的已在上一步按小节排，不会混进来
    return Store.articles({ loose: true, uncollected: true });
  }

  var prevId = '';
  var nextId = '';

  function renderPager() {
    var host = document.getElementById('pager');
    var list = pagerList();

    // 索引条目里没有 id 字段（id 是对象的 key），必须用外层的 id 比对，
    // 之前的实现读 entry.id 恒为 undefined，导致 prev/next 永远为空。
    var i = -1;
    for (var k = 0; k < list.length; k++) {
      if (list[k].id === id) { i = k; break; }
    }

    var prev = i > 0 ? list[i - 1] : null;
    var next = i >= 0 && i < list.length - 1 ? list[i + 1] : null;

    prevId = prev ? prev.id : '';
    nextId = next ? next.id : '';
    var hint = document.getElementById('pager-hint');
    if (hint) hint.style.display = (prev || next) ? '' : 'none';

    if (!prev && !next) { host.innerHTML = ''; return; }

    var html = '';
    html += prev
      ? '<a href="#/read?a=' + encodeURIComponent(prev.id) + '">' +
          '<span class="dir">上一篇</span><span class="t">' + UI.esc(prev.title) + '</span></a>'
      : '<span class="placeholder"></span>';
    html += next
      ? '<a class="next" href="#/read?a=' + encodeURIComponent(next.id) + '">' +
          '<span class="dir">下一篇</span><span class="t">' + UI.esc(next.title) + '</span></a>'
      : '<span class="placeholder"></span>';

    host.innerHTML = html;
  }

  /* ---------- 键盘翻页 ---------- */

  document.addEventListener('keydown', function (ev) {
    if (document.getElementById('body') !== elBody) return;   // 已经切走了，别再抢方向键
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return;
    var t = ev.target || {};
    var tag = String(t.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return;

    if (ev.key === 'ArrowLeft' && prevId) {
      ev.preventDefault();
      UI.go('#/read?a=' + encodeURIComponent(prevId));
    } else if (ev.key === 'ArrowRight' && nextId) {
      ev.preventDefault();
      UI.go('#/read?a=' + encodeURIComponent(nextId));
    }
  });

  /* ---------- 启动 ---------- */

  /** 编辑按钮跟着本地登录标记走，不做「先藏后现」 */
  function syncEditBtn() {
    var btn = document.getElementById('btn-edit');
    if (!btn) return;
    var logged = (typeof Auth !== 'undefined') && (Auth.isLoggedIn() || Auth.peekUser());
    btn.style.display = logged ? '' : 'none';
    btn.href = '#/edit?a=' + encodeURIComponent(id);
  }

  async function boot() {
    if (!id) { UI.go('#/'); return; }
    if (!window.SITE || !SITE.indexGistId) {
      Shell.mount({ current: 'read' });
      fail('站点尚未初始化，请先打开 setup.html');
      return;
    }

    // 结构 + 登录区先出来（同步），面包屑先占位
    Shell.mount({ current: 'read' });
    Shell.skeletonCrumbs();
    syncEditBtn();

    // 上一页留下的索引：标题、归属、返回按钮、面包屑立刻就能画对
    var snap = Store.peek();
    if (snap && snap.articles && snap.articles[id]) {
      r = { entry: snap.articles[id] };
      renderHead();
      document.getElementById('title').className = '';
      document.getElementById('title').removeAttribute('aria-busy');
    }

    Auth.restore().catch(function () { return false; }).then(function () {
      Shell.refreshAuth();
      syncEditBtn();
    });

    try {
      await Store.load();
    } catch (e) {
      if (stale()) return;
      if (!r) { fail('索引读取失败：' + e.message); return; }
    }
    if (stale()) return;

    try {
      r = await Store.readArticle(id);
    } catch (e) {
      if (stale()) return;
      fail(e.message);
      return;
    }
    if (stale()) return;

    document.getElementById('title').className = '';
    document.getElementById('title').removeAttribute('aria-busy');
    renderHead();
    renderPager();
    syncEditBtn();

    document.getElementById('btn-print').onclick = function () { window.print(); };

    if (r.enc) {
      var auto = r.meta.wrap && r.meta.wrap.mode !== 'pwd' && Sec.loadSession();
      if (auto) reveal(); else showLockPanel();
    } else {
      render(r.raw);
    }

    // 「本篇来自本地缓存」只在控制台留痕：这行以前会先出现再消失，看着就是一闪
    if (r.cached && window.console) console.info('[read] served from cache');
    UI.setStatus(elStatus, '');
  }

  boot();
    }
  };
})();

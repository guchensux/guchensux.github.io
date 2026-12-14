/* assets/views/bookedit.js —— 文集信息
   由 #/ 的哈希路由挂载（#/bookedit），自己不是页面。 */
(function () {
  window.Views = window.Views || {};

  window.Views.bookedit = {
    deps: ['editor.js'],
    html: function () {
      return `<div class="wrap">
  <div class="crumbs-host"><div id="crumbs"></div></div>
  <div id="notice"></div>

  <div id="editor" style="display:none">
    <div class="editor-top">
      <h1 class="page-title" style="flex:1">文集信息</h1>
      <button class="btn" id="btn-cancel">取消</button>
      <button class="btn btn-primary" id="btn-save">保存</button>
    </div>

    <div class="edit-layout">
      <!-- 左栏：卡片预览 -->
      <aside class="edit-side">
        <div class="side-sec">
          <div class="side-sec-head">卡片预览</div>
          <div id="preview"></div>
          <p class="side-hint">这是读者在文集列表里看到的卡片，封面按原比例完整显示。</p>
        </div>
      </aside>

      <!-- 右栏：表单 -->
      <div class="edit-main">
        <div class="meta-box">
          <div class="row">
            <div class="field" style="flex:2">
              <label>文集名</label>
              <input type="text" id="f-title" placeholder="例如 长篇小说">
            </div>
            <div class="field" style="flex:1">
              <label>书架分组（可空，空即未分组）</label>
              <input type="text" id="f-shelf" list="shelf-list" placeholder="例如 小说 / 笔记">
              <datalist id="shelf-list"></datalist>
            </div>
          </div>

          <div class="row">
            <div class="field" style="flex:1">
              <label>作者</label>
              <input type="text" id="f-author" placeholder="笔名或真名">
            </div>
            <div class="field" style="flex:2">
              <label>封面图地址（可空）</label>
              <input type="text" id="f-cover" placeholder="https://图床/xxx.jpg">
            </div>
          </div>

          <div class="field">
            <label>简介（显示在卡片和文集页左侧）</label>
            <textarea id="f-desc" rows="3" placeholder="一两句话说清这本文集是什么"></textarea>
          </div>

          <div class="field">
            <label>外链（可空，例如 豆瓣条目 / 连载地址）</label>
            <div id="links"></div>
            <button class="btn btn-sm" id="btn-add-link" type="button" style="margin-top:8px">＋ 再加一条</button>
          </div>

          <p class="hint">
            封面和外链会原样写进索引 gist，也就等于公开（读者能看到）。图片请填图床直链（<b>http(s) 或站内绝对路径</b>）。
            索引里只存地址，不存图片本身。
          </p>
        </div>

        <div class="status-line" id="status"></div>
      </div>
    </div>
  </div>
</div>`;
    },
    mount: function (sub, query) {
  /* 挂载令牌：路由再次挂载本视图后，这次挂载的异步回调必须停手，
     否则会把上一条数据写进新的 DOM 里（SPA 才会有的竞态）。 */
  var TOKEN = (window.Views.bookedit.token = {});
  function stale() { return window.Views.bookedit.token !== TOKEN; }
  var bookId = UI.param('id') || '';
  var book = null;
  var IDX = null;

  var $ = function (id) { return document.getElementById(id); };
  var editorBox = $('editor');

  function linksOf(b) {
    return (b && b.links) || [];
  }

  /* ---------- 登录 ---------- */

  async function gateCheck() {
    await Auth.restore().catch(function () { return false; });
    if (stale()) return;
    if (Auth.isLoggedIn()) { editorBox.style.display = ''; return true; }
    location.replace('login.html?next=' + encodeURIComponent(UI.here()));
    return false;
  }

  /* ---------- 外链行 ---------- */

  function addLinkRow(label, url) {
    var row = document.createElement('div');
    row.className = 'link-row';
    row.innerHTML =
      '<input type="text" class="lk-label" placeholder="名称，例如 豆瓣" value="' +
        UI.esc(label || '') + '">' +
      '<input type="text" class="lk-url" placeholder="https://…" value="' + UI.esc(url || '') + '">' +
      '<button class="btn btn-sm lk-del" type="button" title="删除这条">×</button>';
    row.querySelector('.lk-del').onclick = function () { row.remove(); renderPreview(); };
    row.querySelectorAll('input').forEach(function (i) { i.addEventListener('input', renderPreview); });
    $('links').appendChild(row);
    return row;
  }

  function renderLinks(list) {
    $('links').innerHTML = '';
    var n = Math.max(2, list.length);
    for (var i = 0; i < n; i++) {
      var l = list[i] || {};
      addLinkRow(l.label, l.url);
    }
  }

  function collectLinks() {
    return UI.qsa('.link-row', $('links')).map(function (r) {
      return {
        label: r.querySelector('.lk-label').value.trim(),
        url: r.querySelector('.lk-url').value.trim()
      };
    }).filter(function (l) { return l.url; });
  }

  /* ---------- 预览 ---------- */

  function renderPreview() {
    var b = {
      id: book ? book.id : 'preview',
      title: $('f-title').value.trim() || '未命名文集',
      shelf: $('f-shelf').value.trim(),
      author: $('f-author').value.trim(),
      desc: $('f-desc').value.trim(),
      cover: $('f-cover').value.trim()
    };
    var cover = UI.safeUrl(b.cover)
      ? '<div class="book-cover"><img src="' + UI.esc(UI.safeUrl(b.cover)) + '" alt="" loading="lazy" ' +
        'onerror="this.parentNode.style.display=\'none\'"></div>'
      : '';
    var vols = book ? Store.volumes(book.id).length : 0;
    var n = book ? Store.articles({ book: book.id }).length : 0;
    $('preview').innerHTML =
      '<a class="book-card' + (cover ? ' has-cover' : '') + '" href="javascript:void(0)">' + cover +
        '<div class="book-body">' +
          '<div class="book-kicker">' + (b.shelf ? UI.esc(b.shelf) : '文集') + '</div>' +
          '<div class="book-title">' + UI.esc(b.title) + '</div>' +
          (b.author ? '<div class="book-author">' + UI.esc(b.author) + '</div>' : '') +
          '<div class="book-meta">' + vols + ' 卷 · ' + n + ' 篇</div>' +
          (b.desc ? '<div class="book-desc">' + UI.esc(b.desc) + '</div>' : '') +
          '<div class="book-open">查看目录 →</div>' +
        '</div></a>';
  }

  /* ---------- 保存 ---------- */

  async function save() {
    var title = $('f-title').value.trim();
    if (!title) { UI.toast('文集名不能为空', 'error'); $('f-title').focus(); return; }

    var links = collectLinks();
    for (var i = 0; i < links.length; i++) {
      if (!UI.safeUrl(links[i].url)) {
        UI.toast('外链只能填 http(s) 地址：' + links[i].url, 'error');
        return;
      }
    }

    $('btn-save').disabled = true;
    $('status').textContent = '保存中…';
    try {
      Store.updateBook(bookId, {
        title: title,
        shelf: $('f-shelf').value.trim(),
        author: $('f-author').value.trim(),
        desc: $('f-desc').value.trim(),
        cover: $('f-cover').value.trim(),
        links: links
      });
      await Store.saveIndex();
      UI.toast('已保存');
      UI.go('#/group?t=book&id=' + encodeURIComponent(bookId));
    } catch (e) {
      $('status').textContent = '保存失败：' + e.message;
      UI.toast('保存失败', 'error');
    } finally {
      $('btn-save').disabled = false;
    }
  }

  /* ---------- 启动 ---------- */

  async function boot() {
    if (!(await gateCheck())) return;

    if (!window.SITE || !SITE.indexGistId || !bookId) {
      Shell.mount({ current: 'books' });
      $('notice').innerHTML = '<div class="notice">缺少文集 id，或站点还没初始化（先跑 setup.html）。</div>';
      return;
    }

    Shell.mount({ current: 'books' });
    try {
      IDX = await Store.load();
      if (stale()) return;
    } catch (e) {
      $('notice').innerHTML = '<div class="notice">索引读取失败：' + UI.esc(e.message) + '</div>';
      return;
    }

    book = Store.books().find(function (x) { return x.id === bookId; });
    if (!book) {
      $('notice').innerHTML = '<div class="notice">找不到这本文集。</div>';
      return;
    }

    Shell.setCrumbs([
      { t: '全部文章', href: '#/' },
      { t: '文集', href: '#/books' },
      { t: book.title, href: '#/group?t=book&id=' + encodeURIComponent(book.id) },
      { t: '编辑信息' }
    ]);

    $('f-title').value = book.title || '';
    $('f-shelf').value = book.shelf || '';
    $('f-author').value = book.author || '';
    $('f-desc').value = book.desc || '';
    $('f-cover').value = book.cover || '';
    renderLinks(linksOf(book));

    // 已有分组做成候选
    var names = Store.shelves().map(function (s) { return s.name; }).filter(Boolean);
    $('shelf-list').innerHTML = names.map(function (n) {
      return '<option value="' + UI.esc(n) + '">';
    }).join('');

    ['f-title', 'f-shelf', 'f-author', 'f-desc', 'f-cover'].forEach(function (id) {
      $(id).addEventListener('input', renderPreview);
    });
    $('btn-add-link').onclick = function () { addLinkRow('', ''); };
    $('btn-save').onclick = save;
    $('btn-cancel').onclick = function () {
      UI.go('#/group?t=book&id=' + encodeURIComponent(bookId));
    };

    renderPreview();
    UI.setStatus($('status'), '文集信息存在索引 gist 里，保存后对读者立即可见', '');
  }

  boot();
    }
  };
})();

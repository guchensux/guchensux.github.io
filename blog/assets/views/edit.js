/* assets/views/edit.js —— 写文章
   由 #/ 的哈希路由挂载（#/edit），自己不是页面。 */
(function () {
  window.Views = window.Views || {};

  window.Views.edit = {
    deps: ['editor.js'],
    html: function () {
      return `<div class="wrap">
  <div class="crumbs-host"><div id="crumbs"></div></div>
  <div id="notice"></div>

  <div id="editor" style="display:none">
    <div class="edit-layout">
      <!-- 左栏：文章信息，常驻，自己滚 -->
      <aside class="edit-side">
        <div class="side-sec">
          <div class="side-sec-head">文章信息</div>
          <div class="side-hint" id="meta-summary"></div>

          <div class="field">
            <label>放在<span class="req">必选</span></label>
            <div class="seg" role="radiogroup" aria-label="放在">
              <label><input type="radio" name="kind" value="loose" id="k-loose"><span>散章</span></label>
              <label><input type="radio" name="kind" value="book" id="k-book"><span>文集</span></label>
            </div>
          </div>

          <div class="field" id="row-book" style="display:none">
            <label>文集</label>
            <select id="f-book"></select>
          </div>

          <div class="field" id="row-vol" style="display:none">
            <label>卷</label>
            <select id="f-volume"></select>
          </div>

          <div class="field" id="row-coll" style="display:none">
            <label>合集（可选，下面选小节）</label>
            <select id="f-coll"></select>
          </div>

          <div class="field" id="row-section" style="display:none">
            <label>小节</label>
            <select id="f-section"></select>
          </div>

          <div class="field" id="row-order" style="display:none">
            <label id="lbl-order">序号</label>
            <input type="number" id="f-order" placeholder="可空" min="1">
          </div>

          <div class="field">
            <label>标签（逗号分隔）</label>
            <textarea id="f-tags" rows="1" placeholder="小说, 随笔"></textarea>
          </div>

          <div class="field">
            <label>摘要（列表里显示）</label>
            <textarea id="f-summary" rows="1" placeholder="一句话概括"></textarea>
          </div>
        </div>

        <div class="side-sec">
          <div class="side-sec-head">可见性<span class="req">必选</span></div>
          <div class="field">
            <div class="seg" role="radiogroup" aria-label="可见性">
              <label><input type="radio" name="vis" value="public" id="v-public"><span>公开</span></label>
              <label><input type="radio" name="vis" value="locked" id="v-locked"><span>加密</span></label>
            </div>
          </div>

          <div class="field" id="pwd-wrap" style="display:none">
            <label>本篇独立密码（留空用站点密码）</label>
            <input type="password" id="f-password" placeholder="可留空" autocomplete="new-password">
          </div>

          <div class="field" id="hint-wrap" style="display:none">
            <label>密码提示（可选）</label>
            <input type="text" id="f-hint" placeholder="给读者的提示">
          </div>
        </div>
      </aside>

      <!-- 右栏：标题 + 工具栏常驻，正文直接铺在页面里 -->
      <div class="edit-main">
        <div class="editor-shell">
          <div class="edit-head" id="edit-head">
            <div class="title-row">
              <input class="title-input" id="f-title" placeholder="无标题文章" autocomplete="off">
              <button class="btn" id="btn-cancel">取消</button>
              <button class="btn btn-primary" id="btn-save">保存</button>
            </div>

            <div class="toolbar">
              <select class="tb-select" id="tb-block" title="段落格式">
                <option value="0">正文</option>
                <option value="1">标题 1</option>
                <option value="2">标题 2</option>
                <option value="3">标题 3</option>
                <option value="4">标题 4</option>
                <option value="5">标题 5</option>
                <option value="6">标题 6</option>
              </select>

              <span class="tb-sep"></span>

              <div class="tb-group">
                <button class="tb-btn" data-cmd="bold" title="粗体（Ctrl+B）"><b>B</b></button>
                <button class="tb-btn" data-cmd="italic" title="斜体（Ctrl+I）"><i>I</i></button>
                <button class="tb-btn" data-cmd="strike" title="删除线"><s>S</s></button>
                <button class="tb-btn" data-cmd="code" title="行内代码">&lt;/&gt;</button>
              </div>

              <span class="tb-sep"></span>

              <div class="tb-group">
                <button class="tb-btn" data-cmd="quote" title="引用">引用</button>
                <button class="tb-btn" data-cmd="ul" title="无序列表">• 列表</button>
                <button class="tb-btn" data-cmd="ol" title="有序列表">1. 列表</button>
              </div>

              <span class="tb-sep"></span>

              <div class="tb-group">
                <button class="tb-btn" data-cmd="link" title="链接（Ctrl+K）">链接</button>
                <button class="tb-btn" data-cmd="image" title="图片">图片</button>
                <button class="tb-btn" data-cmd="table" title="表格">表格</button>
                <button class="tb-btn" data-cmd="hr" title="分割线">分隔线</button>
              </div>

              <span class="tb-spacer"></span>

              <select class="tb-select" id="tb-size" title="正文字号">
                <option value="sm">小字</option>
                <option value="md" selected>标准</option>
                <option value="lg">大字</option>
                <option value="xl">特大</option>
              </select>
              <select class="tb-select" id="tb-font" title="正文字体">
                <option value="sans" selected>系统黑体</option>
                <option value="serif">宋体</option>
                <option value="mono">等宽</option>
              </select>

              <div class="modes">
                <button data-mode="edit" class="on">编辑</button>
                <button data-mode="split">分屏</button>
                <button data-mode="preview" id="btn-preview">预览</button>
              </div>
            </div>
          </div>

          <div class="panes m-edit" id="panes">
            <div class="pane pane-edit">
              <textarea class="editor" id="f-text" spellcheck="false" placeholder="用 Markdown 写。工具栏可以插入标题、列表、链接、图片。"></textarea>
            </div>
            <div class="pane pane-view">
              <div class="markdown prose" id="preview-body" data-size="md" data-font="sans"></div>
            </div>
          </div>

          <div class="editor-foot">
            <span id="word-count">0 字</span>
            <span id="save-state"></span>
            <span class="hint" style="font-size:12px">Ctrl/⌘ + S 保存 · Tab 缩进 · 列表回车自动续行</span>
            <span class="grow"></span>
            <a class="btn btn-sm" id="btn-read" href="#" style="display:none">阅读</a>
            <button class="btn btn-sm btn-danger" id="btn-delete" style="display:none">删除</button>
          </div>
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
  var elTitleBox = document.getElementById('f-title');
  var TOKEN = (window.Views.edit.token = {});
  function stale() { return window.Views.edit.token !== TOKEN; }
  var editingId = UI.param('a');
  if (editingId === 'new') editingId = null;
  var presetBook = UI.param('book') || '';
  var presetColl = UI.param('coll') || '';
  var presetSection = UI.param('section') || '';

  var IDX = null;
  var origin = null;
  var curBook = '';
  var curVolume = '';
  var curColl = '';
  var curSection = '';
  var kind = 'loose'; // loose | book
  var ed = null;

  var $ = function (id) { return document.getElementById(id); };
  var editorBox = $('editor');

  /* ---------- 输入框随内容长高 ---------- */

  function grow(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = (el.scrollHeight + 2) + 'px';
  }

  function bindGrow(el) {
    if (!el) return;
    el.addEventListener('input', function () { grow(el); });
    el.addEventListener('focus', function () { grow(el); });
    grow(el);
  }

  /* ---------- 登录 ---------- */

  async function gateCheck() {
    // 本地有登录标记就先显示编辑器（restore 之后仍然有 token），避免空白一下再出现
    if (Auth.peekUser()) editorBox.style.display = '';
    await Auth.restore().catch(function () { return false; });
    if (stale()) return false;
    if (Auth.isLoggedIn()) {
      editorBox.style.display = '';
      return true;
    }
    location.replace('login.html?next=' + encodeURIComponent(UI.here()));
    return false;
  }

  /* ---------- 归属：散章 / 文集 ---------- */

  function applyKind(k) {
    kind = k === 'book' ? 'book' : 'loose';
    $('k-book').checked = kind === 'book';
    $('k-loose').checked = kind === 'loose';
    $('row-book').style.display = kind === 'book' ? '' : 'none';
    $('row-vol').style.display = kind === 'book' ? '' : 'none';
    $('row-coll').style.display = kind === 'book' ? 'none' : '';
    $('row-section').style.display = (kind === 'loose' && curColl) ? '' : 'none';
    $('row-order').style.display = kind === 'book' ? '' : (curColl ? '' : 'none');

    $('lbl-order').textContent = kind === 'book'
      ? '章序号'
      : (curColl ? '这节里的第几篇' : '序号');
  }

  function fillColls() {
    var sel = $('f-coll');
    var colls = Store.collections();
    var html = '<option value="">（不归入合集）</option>';
    colls.forEach(function (c) {
      html += '<option value="' + c.id + '">' + UI.esc(c.title) + '</option>';
    });
    html += '<option value="__new">＋ 新建合集…</option>';
    sel.innerHTML = html;
    sel.value = curColl || '';
  }

  function fillSections() {
    var sel = $('f-section');
    var html = '<option value="">（未归入小节）</option>';
    if (curColl) {
      Store.sections(curColl).forEach(function (s) {
        html += '<option value="' + s.id + '">' + UI.esc(s.title) + '</option>';
      });
      html += '<option value="__new">＋ 新建小节…</option>';
    }
    sel.innerHTML = html;
    sel.value = curSection || '';
  }

  function fillBooks() {
    var sel = $('f-book');
    var books = Store.books();
    var html = '<option value="">（选择文集）</option>';
    books.forEach(function (b) {
      html += '<option value="' + b.id + '">' + UI.esc(b.title) + '</option>';
    });
    html += '<option value="__new">＋ 新建文集…</option>';
    sel.innerHTML = html;
    sel.value = curBook || '';
  }

  function fillVolumes() {
    var sel = $('f-volume');
    var vols = curBook ? Store.volumes(curBook) : [];
    var html = '<option value="">（不分卷）</option>';
    vols.forEach(function (v) {
      html += '<option value="' + v.id + '">' + UI.esc(v.title) + '</option>';
    });
    if (curBook) html += '<option value="__new">＋ 新建卷…</option>';
    sel.innerHTML = html;
    sel.disabled = !curBook;
    sel.value = curVolume || '';
  }

  /** 换小节后，如果序号是空的，就默认给它这一节的下一个位置 */
  function suggestOrderFromSection() {
    if (!$('f-order').value && curColl) {
      var list = Store.articles({ collection: curColl });
      var n = curSection ? list.filter(function (a) { return a.section === curSection; }).length : list.length;
      $('f-order').value = n + 1;
    }
  }

  $('k-loose').onchange = function () { applyKind('loose'); updateSummary(); };
  $('k-book').onchange = function () { applyKind('book'); updateSummary(); };

  $('f-coll').onchange = async function () {
    var v = this.value;
    if (v === '__new') {
      var name = await UI.ask('新建合集', { placeholder: '合集名称，例如 旅行记' });
      if (!name) { fillColls(); return; }
      var c = Store.ensureCollection(name, '');
      await Store.saveIndex();
      curColl = c.id;
      curSection = '';
      fillColls();
      fillSections();
      applyKind('loose');
      $('f-order').value = '';
      suggestOrderFromSection();
      updateSummary();
      return;
    }
    curColl = v;
    curSection = '';
    fillSections();
    applyKind('loose');
    $('f-order').value = '';
    suggestOrderFromSection();
    updateSummary();
  };

  $('f-section').onchange = async function () {
    var v = this.value;
    if (v === '__new') {
      var name = await UI.ask('新建小节', { placeholder: '小节名，例如 第一天' });
      if (!name) { fillSections(); return; }
      var s = Store.ensureSection(curColl, name);
      await Store.saveIndex();
      curSection = s.id;
      fillSections();
      applyKind('loose');
      $('f-order').value = '';
      suggestOrderFromSection();
      updateSummary();
      return;
    }
    curSection = v;
    $('f-order').value = '';
    suggestOrderFromSection();
    updateSummary();
  };

  $('f-book').onchange = async function () {
    var v = this.value;
    if (v === '__new') {
      var name = await UI.ask('新建文集', { placeholder: '文集名称' });
      if (!name) { fillBooks(); return; }
      var b = Store.ensureBook(name);
      await Store.saveIndex();
      curBook = b.id;
      curVolume = '';
      fillBooks();
      fillVolumes();
      updateSummary();
      return;
    }
    curBook = v;
    curVolume = '';
    fillVolumes();
    if (v && !$('f-order').value) $('f-order').value = Store.articles({ book: v }).length + 1;
    updateSummary();
  };

  $('f-volume').onchange = async function () {
    var v = this.value;
    if (v === '__new') {
      var name = await UI.ask('新建卷', { placeholder: '卷名，例如 第一卷' });
      if (!name) { fillVolumes(); return; }
      var vol = Store.ensureVolume(curBook, name);
      await Store.saveIndex();
      curVolume = vol.id;
      fillVolumes();
      updateSummary();
      return;
    }
    curVolume = v;
    updateSummary();
  };

  /* ---------- 可见性 ---------- */

  function visValue() {
    var el = document.querySelector('input[name="vis"]:checked');
    return el ? el.value : '';
  }

  function setVis(v) {
    if (!v) {
      $('v-public').checked = false;
      $('v-locked').checked = false;
    } else {
      $('v-public').checked = v === 'public';
      $('v-locked').checked = v === 'locked';
    }
    togglePwd();
  }

  function togglePwd() {
    var on = visValue() === 'locked';
    $('pwd-wrap').style.display = on ? '' : 'none';
    $('hint-wrap').style.display = on ? '' : 'none';
  }

  $('v-public').onchange = function () { togglePwd(); updateSummary(); };
  $('v-locked').onchange = function () { togglePwd(); updateSummary(); };

  /* ---------- 解密原文 ---------- */

  async function decryptOrigin(r) {
    var wrap = r.meta.wrap;
    if (!wrap) throw new Error('缺少解密参数，无法编辑');
    var dek;
    if (wrap.mode === 'pwd') {
      var pw = await UI.ask('这篇设置了独立密码', { type: 'password', desc: r.meta.hint || '' });
      if (pw == null) throw new Error('CANCEL');
      dek = await Sec.unwrapDEKWithPassword(pw, wrap);
    } else {
      var sk = Sec.loadSession();
      if (!sk) {
        var p = await UI.ask('输入内容密码', { type: 'password', desc: '编辑加密文章需要先解锁。' });
        if (p == null) throw new Error('CANCEL');
        sk = await Sec.openVault(p);
        Sec.saveSession(sk);
      }
      dek = await Sec.unwrapDEK(sk, wrap);
    }
    return Sec.decryptBody(r.meta.content.iv, Sec.unb64(r.raw), dek);
  }

  /* ---------- 摘要行 ---------- */

  function updateSummary() {
    var bits = [];
    bits.push(kind === 'book' ? '文集章节' : '散章');
    if (kind === 'book' && curBook) {
      var b = Store.books().find(function (x) { return x.id === curBook; });
      if (b) bits.push(b.title);
      var v = Store.volumes(curBook).find(function (x) { return x.id === curVolume; });
      if (v) bits.push(v.title);
    }
    if (kind === 'loose' && curColl) {
      var c = Store.collection(curColl);
      if (c) bits.push('合集 ' + c.title);
      var sec = curSection ? Store.section(curSection) : null;
      if (sec) bits.push(sec.title);
    }
    var vis = visValue();
    bits.push(vis === 'locked' ? '加密' : (vis === 'public' ? '公开' : '未选可见性'));
    $('meta-summary').textContent = bits.join(' · ');
  }

  /* ---------- 启动 ---------- */

  async function boot() {
    Shell.mount({ current: 'edit' });
    Shell.skeletonCrumbs();
    if (!(await gateCheck())) return;
    Shell.refreshAuth();

    if (!window.SITE || !SITE.indexGistId) {
      $('notice').innerHTML = '<div class="notice">站点还没初始化，先打开 <a href="setup.html">setup.html</a>。</div>';
      return;
    }

    try {
      IDX = await Store.load();
    } catch (e) {
      if (stale()) return;
      $('notice').innerHTML = '<div class="notice">索引读取失败：' + UI.esc(e.message) + '</div>';
      return;
    }
    if (stale()) return;

    if (editingId) {
      $('btn-delete').style.display = '';
      $('btn-read').style.display = '';
      $('btn-read').href = '#/read?a=' + encodeURIComponent(editingId);

      UI.setStatus($('status'), '正在读取原文…');
      try {
        origin = await Store.readArticle(editingId);
      } catch (e) {
        if (stale()) return;
        UI.setStatus($('status'), '读取失败：' + e.message, 'error');
        return;
      }
      if (stale()) return;

      var e2 = origin.entry;
      var text = origin.raw;
      if (origin.enc) {
        try {
          text = await decryptOrigin(origin);
        } catch (e) {
          if (e.message === 'CANCEL') { UI.go('#/read?a=' + encodeURIComponent(editingId)); return; }
          UI.setStatus($('status'), '解密失败：' + e.message, 'error');
          return;
        }
      }

      $('f-title').value = e2.title || '';
      $('f-text').value = text;
      $('f-tags').value = (e2.tags || []).join(', ');
      $('f-summary').value = e2.summary || '';
      $('f-order').value = e2.order == null ? '' : e2.order;
      $('f-hint').value = e2.hint || '';
      $('f-password').value = '';

      curBook = e2.book || '';
      curVolume = e2.volume || '';
      curColl = e2.collection || '';
      curSection = e2.section || '';

      setVis(e2.locked ? 'locked' : 'public');
      applyKind(e2.book ? 'book' : 'loose');

      UI.setStatus($('status'), '已载入' + (origin.cached ? '（缓存）' : ''));
      Shell.setCrumbs([
        { t: '全部文章', href: '#/' },
        { t: e2.title || '文章', href: '#/read?a=' + encodeURIComponent(editingId) },
        { t: '编辑' }
      ]);
    } else {
      // 新建：从文集页进来就默认写成该文集的一章；从合集页进来默认写该合集里的一篇
      if (presetBook) { curBook = presetBook; applyKind('book'); }
      else { curColl = presetColl; curSection = presetSection; applyKind('loose'); }
      setVis('');  // 可见性留空，逼着人选一次
      Shell.setCrumbs([
        { t: '全部文章', href: '#/' },
        { t: '写新文章' }
      ]);
    }

    fillColls();
    fillSections();
    fillBooks();
    fillVolumes();
    updateSummary();

    var st = (origin && origin.meta && origin.meta.style) || { size: 'md', font: 'sans' };
    ed = Editor.init({
      textarea: $('f-text'),
      preview: $('preview-body'),
      panes: $('panes'),
      mode: 'edit',
      onChange: function (v) {
        $('word-count').textContent = v.length + ' 字';
        $('save-state').textContent = '';
        grow($('f-text'));
      }
    });
    ed.setStyle(st);
    $('word-count').textContent = $('f-text').value.length + ' 字';
    if (!editingId) $('f-title').focus();

    bindGrow($('f-text'));
    bindGrow($('f-tags'));
    bindGrow($('f-summary'));
  }

  /* ---------- 保存 ---------- */

  async function save() {
    var title = $('f-title').value.trim();
    if (!title) { UI.toast('先写个标题', 'error'); $('f-title').focus(); return; }
    if (!$('f-text').value.trim()) { UI.toast('正文是空的', 'error'); $('f-text').focus(); return; }

    var vis = visValue();
    if (!vis) {
      UI.toast('请先选「公开」或「加密」', 'error');
      $('v-public').focus();
      return;
    }

    if (kind === 'book' && !curBook) {
      UI.toast('选了「文集」但要指定是哪一本', 'error');
      $('f-book').focus();
      return;
    }

    var locked = vis === 'locked';
    var pwd = $('f-password').value;
    var orderVal = $('f-order').value === '' ? null : Number($('f-order').value);

    $('btn-save').disabled = true;
    $('save-state').textContent = locked ? '加密并上传…' : '上传中…';

    try {
      var res = await Store.saveArticle({
        id: editingId,
        title: title,
        bookId: kind === 'book' ? curBook : '',
        volumeId: kind === 'book' ? curVolume : '',
        collectionId: kind === 'loose' ? curColl : '',
        sectionId: (kind === 'loose' && curColl) ? curSection : '',
        order: orderVal,
        tags: $('f-tags').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
        summary: $('f-summary').value.trim(),
        text: $('f-text').value,
        locked: locked,
        password: locked ? pwd : '',
        hint: $('f-hint').value.trim(),
        style: { size: ed ? ed.size() : 'md', font: ed ? ed.font() : 'sans' }
      });
      UI.toast('已保存');
      UI.go('#/read?a=' + encodeURIComponent(res.id));
    } catch (e) {
      $('save-state').textContent = '';
      UI.setStatus($('status'), '保存失败：' + e.message, 'error');
      UI.toast('保存失败', 'error');
    } finally {
      $('btn-save').disabled = false;
    }
  }

  $('btn-save').onclick = save;

  $('btn-cancel').onclick = function () {
    if (editingId) UI.go('#/read?a=' + encodeURIComponent(editingId));
    else UI.go('#/');
  };

  $('btn-delete').onclick = async function () {
    if (!editingId) return;
    var ok = await UI.confirmBox('删除后 gist 会被一并删除，无法恢复。确定吗？');
    if (!ok) return;
    try {
      await Store.removeArticle(editingId);
      UI.toast('已删除');
      UI.go('#/');
    } catch (e) {
      UI.toast('删除失败：' + e.message, 'error');
    }
  };

  document.addEventListener('keydown', function (e) {
    if (document.getElementById('f-title') !== elTitleBox) return;   // 已经切走了，别再抢 Ctrl+S
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      save();
    }
  });

  $('f-title').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); $('f-text').focus(); }
  });

  boot();
    }
  };
})();

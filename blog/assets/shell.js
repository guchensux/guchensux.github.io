/**
 * shell.js —— 全站统一的顶栏、侧栏目录、面包屑
 *
 * 三条硬规矩，都是为了「不闪」：
 *   1. 顶栏/侧栏/面包屑的结构在索引回来之前就画出来（数量写「—」）。
 *   2. 登录态第一帧用 Auth.peekUser() 猜，restore 之后再校正，避免按钮跳变。
 *   3. 面包屑高度是常量 --crumbs-h，不再测量：一测量，下面的吸顶栏就会位移。
 */
const Shell = (function () {
  const $ = (id) => document.getElementById(id);

  /* 面包屑一行定高；所有吸顶栏按这个常量算 top，全站一致 */
  const CRUMB_H = 34;
  const BAR_H = 53;   // 顶栏 52px 内容高 + 1px 下边框，量的是外框高度

  function siteTitle() {
    const s = window.SITE || {};
    return (s.site && s.site.title) || s.title || '我的博客';
  }

  function nextParam() {
    var here = location.hash ? location.pathname + location.hash
                             : location.pathname + location.search;
    return encodeURIComponent(here);
  }

  /* ---------- 顶栏 ---------- */

  function gearIcon() {
    return '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/>' +
      '<path d="M8 1.4v1.6M8 13v1.6M1.4 8h1.6M13 8h1.6M3.3 3.3l1.1 1.1M11.6 11.6l1.1 1.1' +
      'M12.7 3.3l-1.1 1.1M4.4 11.6l-1.1 1.1" stroke="currentColor" stroke-width="1.3" ' +
      'stroke-linecap="round"/></svg>';
  }

  function renderAuth(el) {
    if (!el) return;
    if (typeof Auth === 'undefined') { el.innerHTML = ''; return; }

    // 第一帧以本地标记为准（restore 还没跑完），之后以真实状态为准
    const logged = Auth.isLoggedIn() || !!Auth.peekUser();
    const name = Auth.user() || Auth.peekUser() || '已登录';

    if (logged) {
      el.innerHTML =
        '<span class="userchip"><span class="u">' + UI.esc(name) + '</span>' +
        '<button class="x" id="btn-logout" title="退出登录">退出</button></span>';
      const b = $('btn-logout');
      if (b) b.onclick = async function () {
        await Auth.logout();
        location.reload();
      };
    } else {
      el.innerHTML = '<a class="btn btn-sm" href="login.html?next=' + nextParam() + '">登录</a>';
    }
  }

  function mount(opt) {
    const o = opt || {};
    const host = $('shell');
    if (!host) return;

    const nav = [
      { key: 'all', t: '全部文章', href: '#/' },
      { key: 'loose', t: '散章', href: '#/loose' },
      { key: 'books', t: '文集', href: '#/books' }
    ];
    const cur = o.current === 'index' ? 'all' : o.current;

    let html = '<div class="shell-inner">';
    html +=
      '<a class="brand" href="#/" title="' + UI.esc(siteTitle()) + '">' +
      '<span class="brand-dot"></span><span id="brand-name">' + UI.esc(siteTitle()) + '</span></a>';
    html += '<nav class="nav">';
    nav.forEach(function (it) {
      html += '<a class="navlink' + (cur === it.key ? ' on' : '') + '" href="' + it.href + '"' +
        ' data-nav="' + it.key + '">' + it.t + '</a>';
    });
    // 「写文章」只在登录后出现；用本地标记判断，避免先出现再消失
    if (typeof Auth !== 'undefined' && (Auth.isLoggedIn() || Auth.peekUser())) {
      html += '<a class="navlink' + (cur === 'edit' ? ' on' : '') + '" href="#/edit">写文章</a>';
    }
    html += '</nav>';
    html += '<span class="grow"></span>';

    if (o.search) {
      html += '<input class="search" id="q" type="search" placeholder="' +
        UI.esc(typeof o.search === 'string' ? o.search : '搜索标题 / 标签 / 摘要') + '">';
    }
    if (o.actions) html += o.actions;

    html += '<button class="btn btn-sm btn-ghost icon-btn" id="btn-prefs" type="button" ' +
      'title="设置" aria-label="设置">' + gearIcon() + '</button>';
    html += '<button class="btn btn-sm btn-ghost theme-btn icon-btn" id="btn-theme" type="button"></button>';
    html += '<span id="auth-area"></span>';
    html += '</div>';

    host.innerHTML = html;

    renderAuth($('auth-area'));
    if (typeof Theme !== 'undefined') Theme.attach($('btn-theme'));

    const pf = $('btn-prefs');
    if (pf && typeof Prefs !== 'undefined') pf.onclick = function () { Prefs.open(); };

    if (o.search && $('q') && o.onSearch) {
      const input = $('q');
      input.addEventListener('input', function () { o.onSearch(input.value); });
      if (o.query) input.value = o.query;
    }

    if (typeof o.crumbs !== 'undefined') setCrumbs(o.crumbs);
  }

  /** restore 完成后校正顶栏：只改登录区和「写文章」，不重建整个顶栏 */
  function refreshAuth() {
    renderAuth($('auth-area'));
    const nav = document.querySelector('.shell .nav');
    if (!nav || typeof Auth === 'undefined') return;
    const logged = Auth.isLoggedIn() || !!Auth.peekUser();
    const link = nav.querySelector('a[href="#/edit"]');
    if (logged && !link) {
      const a = document.createElement('a');
      a.className = 'navlink';
      a.href = '#/edit';
      a.textContent = '写文章';
      nav.appendChild(a);
    } else if (!logged && link) {
      link.remove();
    }
  }

  function setTitle(t) {
    if (!t) return;
    const b = $('brand-name');
    if (b) b.textContent = t;
    const a = document.querySelector('.shell .brand');
    if (a) a.title = t;
  }

  /* ---------- 侧栏目录 ---------- */

  function treeHTML(active) {
    const on = (k) => (active === k ? ' active' : '');
    const allNode = '<a class="node' + (active === 'all' ? ' active' : '') + '" href="#/" ' +
      'data-nav="all"><span>全部文章</span><span class="count" data-count="all">—</span></a>';

    return '<ul class="tree-root">' +
        '<li>' + allNode + '</li>' +
        '<li>' +
          '<a class="node' + on('loose') + '" href="#/loose" data-nav="loose">' +
            '<span>散章</span><span class="count" data-count="loose">—</span></a>' +
          '<ul class="tree-sub" data-sub="loose"></ul>' +
        '</li>' +
        '<li>' +
          '<a class="node' + on('books') + '" href="#/books" data-nav="books">' +
            '<span>文集</span><span class="count" data-count="books">—</span></a>' +
          '<ul class="tree-sub" data-sub="books"></ul>' +
        '</li>' +
      '</ul>';
  }

  /**
   * 先画出结构，数量写成「—」。已经画过就不再重建 —— 重建会让整棵树的高度
   * 抖一下，切换分类时尤其明显。
   */
  function tree(host, active) {
    if (!host) return;
    if (host.querySelector('.tree-root') && host.dataset.built === '1') {
      setTreeActive(active);
      return;
    }
    host.innerHTML = treeHTML(active);
    host.dataset.built = '1';
  }

  /** 顶栏导航高亮（同页切换时用，不重画顶栏） */
  function setNavActive(key) {
    const nav = document.querySelector('.shell .nav');
    if (!nav) return;
    nav.querySelectorAll('a[data-nav]').forEach(function (a) {
      a.classList.toggle('on', a.dataset.nav === key);
    });
  }

  /** 只换高亮，不动 DOM 结构 */
  function setTreeActive(active) {
    const root = document.querySelector('.tree');
    if (!root) return;
    root.querySelectorAll('.tree-root > li > .node').forEach(function (n) {
      const href = n.getAttribute('href') || '';
      const key = href === '#/' ? 'all'
        : /^#\/loose/.test(href) ? 'loose'
        : /^#\/books/.test(href) ? 'books' : '';
      n.classList.toggle('active', key === active);
    });
  }

  /** 数据到位后填数字；传 null 的项保持「—」 */
  function treeCounts(c) {
    const v = c || {};
    ['all', 'loose', 'books'].forEach(function (k) {
      const el = document.querySelector('[data-count="' + k + '"]');
      if (!el) return;
      el.textContent = v[k] == null ? '—' : String(v[k]);
    });
  }

  function subKey(list) {
    return list.map(function (x) { return x.id + '\u0001' + x.label; }).join('\u0002');
  }

  /** 二级列表：结构没变就只换高亮，不重排 DOM */
  function fillSub(host, list, curId) {
    if (!host) return;
    const key = subKey(list);
    const same = host.dataset.key === key;
    if (!same) {
      host.innerHTML = list.map(function (x) {
        return '<li><a class="node sub" href="' + x.href + '" data-sub-id="' +
          UI.esc(x.id) + '"><span>' + UI.esc(x.label) + '</span>' +
          '<span class="count">' + (x.count == null ? '' : x.count) + '</span></a></li>';
      }).join('');
      host.dataset.key = key;
    }
    // curId === undefined 表示「当前不在这个二级里」，一个都不高亮
    const want = curId === undefined ? null : (curId == null ? '' : String(curId));
    host.querySelectorAll('.node.sub').forEach(function (a) {
      a.classList.toggle('active', want !== null && a.dataset.subId === want);
    });
  }

  /**
   * 二级分类：散章下列合集，文集下列书架分组。
   * @param {{collections?:Array, shelves?:Array}} data
   * @param {{coll?:string, shelf?:string}} cur 当前所在的二级（用于高亮）
   */
  function treeSubs(data, cur) {
    const d = data || {};
    const c = cur || {};

    const looseHost = document.querySelector('[data-sub="loose"]');
    if (looseHost) {
      fillSub(looseHost, (d.collections || []).map(function (x) {
        return {
          id: x.id, label: x.title, count: x.count,
          href: '#/group?t=coll&id=' + encodeURIComponent(x.id)
        };
      }), c.coll);
    }

    const booksHost = document.querySelector('[data-sub="books"]');
    if (booksHost) {
      fillSub(booksHost, (d.shelves || []).map(function (s) {
        return {
          id: s.name || '', label: s.name || '未分组', count: s.count,
          href: '#/books?shelf=' + encodeURIComponent(s.name || '')
        };
      }), c.shelf === undefined ? undefined : (c.shelf == null ? undefined : c.shelf));
    }
  }

  /* ---------- 文集卡片（列表页统一用这一个，封面三处一致） ---------- */

  function bookCard(b) {
    if (typeof Store === 'undefined') return '';
    const list = Store.articles({ book: b.id });
    const vols = Store.volumes(b.id);
    const lockN = list.filter((a) => a.locked).length;
    const src = b.cover ? UI.safeUrl(b.cover) : '';
    const cover = src
      ? '<div class="book-cover"><img src="' + UI.esc(src) + '" alt="" loading="lazy" ' +
        'onerror="this.parentNode.style.display=\'none\'"></div>'
      : '';

    return '<a class="book-card' + (cover ? ' has-cover' : '') + '" href="#/group?t=book&id=' +
      encodeURIComponent(b.id) + '">' + cover +
      '<div class="book-body">' +
        '<div class="book-kicker">' + (b.shelf ? UI.esc(b.shelf) : '文集') + '</div>' +
        '<div class="book-title">' + UI.esc(b.title) + '</div>' +
        (b.author ? '<div class="book-author">' + UI.esc(b.author) + '</div>' : '') +
        '<div class="book-meta">' + vols.length + ' 卷 · ' + list.length + ' 篇' +
          (lockN ? ' · ' + lockN + ' 加密' : '') + '</div>' +
        (b.desc ? '<div class="book-desc">' + UI.esc(b.desc) + '</div>' : '') +
      '</div></a>';
  }

  /* ---------- 面包屑 ---------- */

  function crumbs(items) {
    if (!items || !items.length) return '';
    let html = '<nav class="crumbs" aria-label="面包屑">';
    items.forEach(function (it, i) {
      if (i) html += '<span class="sep">/</span>';
      html += it.href
        ? '<a href="' + it.href + '">' + UI.esc(it.t) + '</a>'
        : '<span class="now" title="' + UI.esc(it.t) + '">' + UI.esc(it.t) + '</span>';
    });
    html += '</nav>';
    return html;
  }

  /** 面包屑高度固定（--crumbs-h 是常量），下面所有吸顶栏按它算 top */
  function syncSticky() {
    document.documentElement.style.setProperty('--crumbs-h', CRUMB_H + 'px');
    document.documentElement.style.setProperty('--bar-h', BAR_H + 'px');
  }

  function setCrumbs(items) {
    const el = $('crumbs');
    if (el) el.innerHTML = items ? crumbs(items) : '';
  }

  /** 首屏占位：结构在但内容未定，占住高度避免下面整体跳动 */
  function skeletonCrumbs() {
    const el = $('crumbs');
    if (!el || el.querySelector('.crumbs')) return;
    el.innerHTML = '<nav class="crumbs is-skeleton" aria-hidden="true">' +
      '<span class="sk-line" style="width:180px"></span></nav>';
  }

  syncSticky();

  return {
    mount, refreshAuth, setTitle, crumbs, setCrumbs, skeletonCrumbs,
    siteTitle, tree, setNavActive, setTreeActive, treeCounts, treeSubs, bookCard, syncSticky,
    CRUMB_H, BAR_H
  };
})();
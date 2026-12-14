/**
 * store.js —— 索引与文章读写
 *
 * 数据布局：
 *   索引 gist        → index.json             （文集、卷、每篇的元信息）
 *   文章 gist（每篇） → meta.json + content.*   （元信息 + 正文/密文）
 *
 * 为什么要单独的 meta.json：gist 没有目录，标题、日期、加密参数只能放文件里，
 * 索引只留轻量字段用于渲染目录树，打开文章时再取那一篇的 gist。
 */
const Store = (function () {
  const CHUNK = 400000; // 单文件字符上限，留足 1MB 余量（base64 后仍在安全区）
  let idx = null;

  /* ---------- 基础 ---------- */

  function emptyIndex() {
    return {
      v: 1,
      site: { title: '我的个人博客', updated: new Date().toISOString() },
      books: [],        // 文集：可分卷，卷下按 order 排章；可挂书架分组
      shelfOrder: [],   // 书架分组的排列顺序
      collections: [],  // 合集：散章的轻量分组，里面是小节
      sections: [],     // 小节：属于某个合集，自身是个分组，下面才挂文章
      articles: {}
    };
  }

  function newId(prefix) {
    const r = Math.random().toString(36).slice(2, 6);
    return (prefix || 'a') + '_' + Date.now().toString(36) + r;
  }

  function requireInit() {
    if (!window.SITE || !SITE.indexGistId) {
      throw new Error('NO_INIT');
    }
  }

  /* ---------- 首屏快照 ----------
   * 页面之间跳转时，新页面要等 fetch 回来才有数据，目录/标题会先空一下再出现，
   * 看起来就是闪。这里每次 load 成功后把索引写进 sessionStorage，下一个页面
   * 同步读出来先画一版，网络回来再校正（内容没变就什么都不做）。
   */

  const SNAP = 'blog.idx';

  function normalize(o) {
    const d = o || {};
    d.books = d.books || [];
    d.shelfOrder = d.shelfOrder || [];
    d.collections = d.collections || [];
    d.sections = d.sections || [];
    d.articles = d.articles || {};
    d.site = d.site || {};
    return d;
  }

  function writeSnap() {
    try {
      sessionStorage.setItem(SNAP, JSON.stringify({
        gist: (window.SITE || {}).indexGistId || '',
        at: Date.now(),
        data: idx
      }));
    } catch (e) {}
  }

  /** 同步拿上次的索引（可能为 null）。命中时同时把它设成当前 idx。 */
  function peek() {
    if (idx) return idx;
    try {
      const raw = sessionStorage.getItem(SNAP);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (!o || !o.data) return null;
      if (o.gist !== ((window.SITE || {}).indexGistId || '')) return null;
      idx = normalize(o.data);
      return idx;
    } catch (e) {
      return null;
    }
  }

  /** 手动塞一份索引（测试 / 迁移用） */
  function setIndex(o) {
    idx = normalize(o);
    writeSnap();
    return idx;
  }

  async function load(opts) {
    requireInit();
    const { gist } = await GH.getGist(SITE.indexGistId, {
      force: opts && opts.force,
      ttl: 3 * 60 * 1000
    });
    const f = gist.files && gist.files['index.json'];
    if (!f) throw new Error('索引 gist 里没有 index.json');
    let parsed;
    try {
      parsed = JSON.parse(f.content);
    } catch (e) {
      throw new Error('index.json 解析失败：' + e.message);
    }
    idx = normalize(parsed);
    if (migrateLegacy()) {
      try { await saveIndex(); } catch (e) { /* 只读访客没有写权限，忽略即可 */ }
    }
    writeSnap();
    // 索引里有 site.lookGist 时，顺手把云端外观配置拉回来（本地已先行应用）
    if (typeof Look !== 'undefined' && Look.sync) {
      try { Look.sync(idx); } catch (e) {}
    }
    return idx;
  }

  /**
   * 旧数据（v1）里「一篇文章就是合集的一节」：collection + part 数字。
   * v2 起一节是分组，可以装多篇。迁移时把每篇旧文章各自升成一个同名小节。
   */
  function migrateLegacy() {
    if ((idx.v || 1) >= 2) return false;
    idx.sections = idx.sections || [];
    Object.keys(idx.articles || {}).forEach((id) => {
      const a = idx.articles[id];
      if (!a.collection || a.part == null || a.section) return;
      const p = Number(a.part);
      let s = idx.sections.find((x) => x.collection === a.collection && Number(x.order) === p);
      if (!s) {
        s = { id: newId('s'), collection: a.collection, title: a.title || ('第 ' + p + ' 节'), order: p };
        idx.sections.push(s);
      }
      a.section = s.id;
      a.order = 1;
      delete a.part;
    });
    idx.v = 2;
    return true;
  }

  function get() {
    return idx;
  }

  async function saveIndex() {
    requireInit();
    idx.site = idx.site || {};
    idx.site.updated = new Date().toISOString();
    await GH.updateGist(SITE.indexGistId, 'blog:index', {
      'index.json': { content: JSON.stringify(idx, null, 2) }
    });
    writeSnap();
  }

  /* ---------- 文集 / 卷 ---------- */

  function ensureBook(title) {
    const name = String(title || '').trim();
    if (!name) return null;
    let b = idx.books.find((x) => x.title === name);
    if (!b) {
      b = { id: newId('b'), title: name, order: idx.books.length + 1, volumes: [] };
      idx.books.push(b);
    }
    return b;
  }

  function ensureVolume(bookId, title) {
    const name = String(title || '').trim();
    if (!bookId || !name) return null;
    const b = idx.books.find((x) => x.id === bookId);
    if (!b) return null;
    b.volumes = b.volumes || [];
    let v = b.volumes.find((x) => x.title === name);
    if (!v) {
      v = { id: newId('v'), title: name, order: b.volumes.length + 1 };
      b.volumes.push(v);
    }
    return v;
  }

  function books() {
    return (idx.books || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  /** 书架分组：返回 [{ name, count }]，name 为空串表示未分组；未分组永远排最后 */
  function shelves() {
    const list = [];
    const seen = {};
    books().forEach((b) => {
      const g = String(b.shelf || '').trim();
      if (!Object.prototype.hasOwnProperty.call(seen, g)) {
        seen[g] = { name: g, count: 0 };
        list.push(g);
      }
      seen[g].count += 1;
    });

    // 有 shelfOrder 记录的按记录顺序，其余按出现顺序
    const ord = shelfNames();
    list.sort((a, b) => {
      if (!a) return 1;
      if (!b) return -1;
      const ia = ord.indexOf(a);
      const ib = ord.indexOf(b);
      if (ia < 0 && ib < 0) return 0;
      if (ia < 0) return 1;
      if (ib < 0) return -1;
      return ia - ib;
    });

    return list.map((g) => seen[g]);
  }

  /** 按书架分组捞出这组文集 */
  function booksInShelf(name) {
    const g = String(name || '').trim();
    return books().filter((b) => String(b.shelf || '').trim() === g);
  }

  /** 书架分组名，文档顺序（写回索引时保持一致） */
  function shelfNames() {
    return (idx.shelfOrder || []).slice();
  }

  function rememberShelf(name) {
    const n = String(name || '').trim();
    if (!n) return;
    idx.shelfOrder = idx.shelfOrder || [];
    if (idx.shelfOrder.indexOf(n) < 0) idx.shelfOrder.push(n);
  }

  /** 改文集信息（标题、分组、作者、封面、简介、外链），不改卷和章 */
  function updateBook(id, patch) {
    const b = (idx.books || []).find((x) => x.id === id);
    if (!b) return null;
    Object.keys(patch || {}).forEach((k) => {
      if (k === 'id' || k === 'volumes') return;
      b[k] = patch[k];
    });
    if (b.shelf) rememberShelf(b.shelf);
    return b;
  }

  function volumes(bookId) {
    const b = (idx.books || []).find((x) => x.id === bookId);
    return b ? (b.volumes || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)) : [];
  }

  /* ---------- 合集（散章的小节分组） ---------- */

  function collections() {
    return (idx.collections || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function ensureCollection(title, desc) {
    const name = String(title || '').trim();
    if (!name) return null;
    let c = (idx.collections || []).find((x) => x.title === name);
    if (!c) {
      idx.collections = idx.collections || [];
      c = { id: newId('c'), title: name, desc: String(desc || '').trim(), order: idx.collections.length + 1 };
      idx.collections.push(c);
    }
    return c;
  }

  function collection(id) {
    return (idx.collections || []).find((x) => x.id === id) || null;
  }

  /* ---------- 小节（合集里的分组） ---------- */

  function sections(collId) {
    const all = (idx.sections || []);
    const list = collId ? all.filter((s) => s.collection === collId) : all.slice();
    return list.sort((a, b) => {
      const oa = a.order == null ? 1e9 : Number(a.order);
      const ob = b.order == null ? 1e9 : Number(b.order);
      if (oa !== ob) return oa - ob;
      return String(a.title).localeCompare(String(b.title));
    });
  }

  function section(id) {
    return (idx.sections || []).find((x) => x.id === id) || null;
  }

  function ensureSection(collId, title) {
    const name = String(title || '').trim();
    if (!collId || !name) return null;
    idx.sections = idx.sections || [];
    const same = idx.sections.find((s) => s.collection === collId && s.title === name);
    if (same) return same;
    const list = sections(collId);
    const s = {
      id: newId('s'), collection: collId, title: name,
      order: list.length ? (Number(list[list.length - 1].order) || 0) + 1 : 1
    };
    idx.sections.push(s);
    return s;
  }

  function nextSectionOrder(collId) {
    const list = sections(collId);
    if (!list.length) return 1;
    return (Number(list[list.length - 1].order) || 0) + 1;
  }

  /** 合集内排序：先按小节序号，再按小节内的篇序 */
  function sortBySection(list) {
    const map = {};
    (idx.sections || []).forEach((s) => { map[s.id] = s.order == null ? 1e9 : Number(s.order); });
    return list.sort((a, b) => {
      const sa = a.section ? map[a.section] : 1e9;
      const sb = b.section ? map[b.section] : 1e9;
      const va = Number.isFinite(sa) ? sa : 1e9;
      const vb = Number.isFinite(sb) ? sb : 1e9;
      if (va !== vb) return va - vb;
      const oa = a.order == null ? 1e9 : Number(a.order);
      const ob = b.order == null ? 1e9 : Number(b.order);
      if (oa !== ob) return oa - ob;
      return String(a.date).localeCompare(String(b.date));
    });
  }

  function sortArticles(list, byDate) {
    if (byDate) return list.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return list.sort((a, b) => {
      const oa = a.order == null ? 1e9 : a.order;
      const ob = b.order == null ? 1e9 : b.order;
      if (oa !== ob) return oa - ob;
      return String(a.date).localeCompare(String(b.date));
    });
  }

  /** 取文章条目；book/volume 为空表示不过滤 */
  function articles(filter) {
    const f = filter || {};
    let list = Object.entries(idx.articles).map(([id, a]) => Object.assign({ id }, a));
    if (f.book) list = list.filter((a) => a.book === f.book);
    if (f.volume) list = list.filter((a) => a.volume === f.volume);
    if (f.loose) list = list.filter((a) => !a.book);
    if (f.tag) list = list.filter((a) => (a.tags || []).indexOf(f.tag) >= 0);
    if (f.collection) list = list.filter((a) => a.collection === f.collection);
    if (f.uncollected) list = list.filter((a) => !a.collection);
    if (f.q) {
      const q = String(f.q).toLowerCase();
      list = list.filter((a) => {
        const hay = [a.title, a.summary, (a.tags || []).join(' ')].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
      });
    }
    if (f.collection) return sortBySection(list);
    return sortArticles(list, !f.book);
  }

  /* ---------- 正文分片 ---------- */

  function splitChunks(str) {
    const out = [];
    for (let i = 0; i < str.length || (i === 0 && str.length === 0); i += CHUNK) {
      out.push(str.slice(i, i + CHUNK));
    }
    return out.length ? out : [''];
  }

  function chunkName(enc, i) {
    const base = enc ? 'content.b64' : 'content.md';
    return i === 0 ? base : base + '.' + (i + 1);
  }

  function joinChunks(files, meta) {
    const enc = !!(meta.content && meta.content.enc);
    const parts = (meta.content && meta.content.parts) || 1;
    let s = '';
    for (let i = 0; i < parts; i++) {
      const name = chunkName(enc, i);
      const f = files[name];
      if (!f) throw new Error('缺少正文分片：' + name);
      s += f.content;
    }
    return s;
  }

  /* ---------- 读文章 ---------- */

  /**
   * @returns {{entry:object, meta:object, raw:string, enc:boolean, cached:boolean}}
   *   raw 在未加密时是 markdown 明文，加密时是 base64 密文
   */
  async function readArticle(id, opts) {
    const entry = idx.articles[id];
    if (!entry) throw new Error('文章不在索引里：' + id);
    const { gist, cached } = await GH.getGist(entry.gist, {
      force: opts && opts.force,
      ttl: 10 * 60 * 1000
    });
    const files = gist.files || {};
    let meta = {};
    if (files['meta.json']) {
      try {
        meta = JSON.parse(files['meta.json'].content);
      } catch (e) {}
    }
    const raw = joinChunks(files, meta);
    return { entry, meta, raw, enc: !!(meta.content && meta.content.enc), cached, gist };
  }

  /* ---------- 写文章 ---------- */

  /**
   * @param {object} input
   *   id?       已有文章 id（编辑时传）
   *   title, bookId, volumeId, order, tags, summary, text
   *   locked    是否加密
   *   password  加密时使用（只用于生成 DEK，不会上传）
   *   hint      密码提示
   */
  async function saveArticle(input) {
    requireInit();
    const text = String(input.text || '');
    const id = input.id || newId('a');
    const gistId = input.gistId || (idx.articles[id] && idx.articles[id].gist) || null;

    // 1. 准备正文
    let payload = text;
    let contentMeta;
    let wrap = null;

    if (input.locked) {
      const dek = Sec.newDEK();
      const enc = await Sec.encryptBody(text, dek);
      payload = Sec.b64(enc.ct);
      if (input.password) {
        // 这篇文章有自己的密码，和站点密码无关
        wrap = await Sec.wrapDEKWithPassword(input.password, dek);
      } else {
        if (!SITE.kem || !SITE.kem.publicKey) throw new Error('站点没有初始化加密公钥，无法用站点密码加密');
        wrap = await Sec.wrapDEK(SITE.kem.publicKey, dek);
      }
      contentMeta = { enc: true, alg: 'AES-256-GCM', iv: enc.iv, parts: 0 };
    } else {
      contentMeta = { enc: false, alg: 'plain', parts: 0 };
    }

    const chunks = splitChunks(payload);
    contentMeta.parts = chunks.length;

    // 2. 检查单文件体积（API 单文件 > 1MB 会截断）
    for (const c of chunks) {
      if (c.length > 900000) throw new Error('正文过长，单个分片仍超过 900KB，请拆分文章');
    }

    const meta = {
      v: 1,
      id,
      title: input.title || '无题',
      date: input.date || (idx.articles[id] && idx.articles[id].date) || new Date().toISOString(),
      updated: new Date().toISOString(),
      format: 'markdown',
      locked: !!input.locked,
      hint: input.hint || '',
      content: contentMeta
    };
    if (wrap) meta.wrap = wrap;
    // 排版偏好（字号/字体），阅读页据此渲染
    if (input.style) {
      meta.style = {
        size: input.style.size || 'md',
        font: input.style.font || 'sans'
      };
    }

    const files = {};
    chunks.forEach((c, i) => {
      files[chunkName(!!input.locked, i)] = { content: c };
    });
    files['meta.json'] = { content: JSON.stringify(meta, null, 2) };

    // 3. 更新时把旧格式/多余分片删掉
    let result;
    const desc = `blog:${id}`;
    if (gistId) {
      const old = await GH.getGist(gistId, { force: true });
      const oldNames = Object.keys(old.gist.files || {});
      oldNames.forEach((n) => {
        if (!files[n]) files[n] = null;
      });
      result = await GH.updateGist(gistId, desc, files);
    } else {
      result = await GH.createGist(desc, files, true);
    }

    // 4. 更新索引
    idx.articles[id] = {
      gist: result.id,
      title: meta.title,
      date: meta.date,
      updated: meta.updated,
      book: input.bookId || '',
      volume: input.bookId ? (input.volumeId || '') : '',
      order: input.order === '' || input.order == null ? null : Number(input.order),
      collection: !input.bookId && input.collectionId ? input.collectionId : '',
      section: !input.bookId && input.collectionId ? (input.sectionId || '') : '',
      tags: (input.tags || []).filter(Boolean),
      summary: input.summary || '',
      locked: !!input.locked,
      hint: input.hint || '',
      words: text.length,
      parts: chunks.length
    };
    if (meta.style) idx.articles[id].style = meta.style;
    await saveIndex();

    return { id, gistId: result.id };
  }

  async function removeArticle(id) {
    const entry = idx.articles[id];
    if (!entry) throw new Error('文章不存在');
    await GH.deleteGist(entry.gist);
    delete idx.articles[id];
    await saveIndex();
  }

  return {
    emptyIndex,
    newId,
    load,
    peek,
    setIndex,
    get,
    saveIndex,
    books,
    shelves,
    booksInShelf,
    shelfNames,
    rememberShelf,
    updateBook,
    volumes,
    ensureBook,
    ensureVolume,
    collections,
    collection,
    ensureCollection,
    sections,
    section,
    ensureSection,
    nextSectionOrder,
    articles,
    readArticle,
    saveArticle,
    removeArticle
  };
})();

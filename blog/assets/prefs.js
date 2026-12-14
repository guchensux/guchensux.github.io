/**
 * prefs.js —— 站点偏好：主题三态 + 顶栏/正文自定义底色
 *
 * 这个文件必须放在 <head>、app.css 之前同步执行：自定义底色要在首屏绘制前
 * 就写进 :root 的 CSS 变量，否则会先看到默认色再跳成自定义色（闪一下）。
 *
 * 存储：localStorage["blog.prefs"] = { light:{shell,content}, dark:{shell,content} }
 * 按主题分开存，是因为同一个颜色在浅色/深色下往往需要不同的值。
 */
const Prefs = (function () {
  const KEY = 'blog.prefs';

  function all() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch (e) {
      return {};
    }
  }

  function save(o) {
    try {
      localStorage.setItem(KEY, JSON.stringify(o));
    } catch (e) {}
  }

  function themeMode() {
    if (typeof Theme === 'undefined') return 'auto';
    return Theme.current();
  }

  function resolvedTheme() {
    if (typeof Theme === 'undefined') return 'light';
    return Theme.resolved(Theme.current());
  }

  function get(themeKey, slot) {
    const g = all()[themeKey] || {};
    return g[slot] || '';
  }

  function set(themeKey, slot, hex) {
    const o = all();
    o[themeKey] = o[themeKey] || {};
    if (hex) o[themeKey][slot] = hex;
    else delete o[themeKey][slot];
    save(o);
    apply();
  }

  function reset(themeKey) {
    const o = all();
    delete o[themeKey];
    save(o);
    apply();
  }

  function apply() {
    const el = document.documentElement;
    const t = resolvedTheme();
    const shell = get(t, 'shell');
    const content = get(t, 'content');
    if (shell) el.style.setProperty('--shell-bg', shell);
    else el.style.removeProperty('--shell-bg');
    if (content) el.style.setProperty('--content-bg', content);
    else el.style.removeProperty('--content-bg');
  }

  /* ---------- 配色工具 ---------- */

  /** getComputedStyle 拿到的是 rgb()/rgba()，转成 <input type=color> 认的 #rrggbb */
  function toHex(v) {
    const s = String(v || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
    }
    const m = s.match(/rgba?\(([^)]+)\)/i);
    if (!m) return '#ffffff';
    const p = m[1].split(',').map((x) => parseFloat(x));
    const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return '#' + h(p[0]) + h(p[1]) + h(p[2]);
  }

  function computed(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v && v.trim() ? v.trim() : fallback;
  }

  /* ---------- 设置面板 ---------- */

  let mask = null;

  function close() {
    if (mask) {
      mask.remove();
      mask = null;
      document.removeEventListener('keydown', escClose);
    }
  }

  function open() {
    close();
    const t = resolvedTheme();
    const logged = typeof Auth !== 'undefined' && Auth.peekUser();

    mask = document.createElement('div');
    mask.className = 'ui-mask';
    mask.innerHTML =
      '<div class="ui-dialog prefs" role="dialog" aria-label="设置">' +
        '<h3>设置</h3>' +

        '<div class="prefs-sec">' +
          '<div class="prefs-label">主题</div>' +
          '<div class="seg seg-theme" role="radiogroup" aria-label="主题">' +
            segItem('theme', 'auto', '跟随系统', themeMode() === 'auto') +
            segItem('theme', 'light', '亮色', themeMode() === 'light') +
            segItem('theme', 'dark', '暗色', themeMode() === 'dark') +
          '</div>' +
        '</div>' +

        '<div class="prefs-sec">' +
          '<div class="prefs-label">自定义配色' +
            '<span class="prefs-tip">' + (logged ? '只影响这台设备' : '登录后可改') + '</span>' +
          '</div>' +
          '<div class="prefs-row' + (logged ? '' : ' disabled') + '">' +
            '<span class="prefs-name">顶栏底色</span>' +
            '<input type="color" class="pf-color" data-slot="shell" value="' +
              toHex(get(t, 'shell') || computed('--shell-bg', '#ffffff')) + '"' +
              (logged ? '' : ' disabled') + '>' +
            '<span class="pf-hex" data-hex="shell">' +
              toHex(get(t, 'shell') || computed('--shell-bg', '#ffffff')) + '</span>' +
            '<button class="btn btn-sm" data-clear="shell"' + (logged ? '' : ' disabled') + '>默认</button>' +
          '</div>' +
          '<div class="prefs-row' + (logged ? '' : ' disabled') + '">' +
            '<span class="prefs-name">正文底色</span>' +
            '<input type="color" class="pf-color" data-slot="content" value="' +
              toHex(get(t, 'content') || computed('--card', '#ffffff')) + '"' +
              (logged ? '' : ' disabled') + '>' +
            '<span class="pf-hex" data-hex="content">' +
              toHex(get(t, 'content') || computed('--card', '#ffffff')) + '</span>' +
            '<button class="btn btn-sm" data-clear="content"' + (logged ? '' : ' disabled') + '>默认</button>' +
          '</div>' +
          '<p class="prefs-hint">当前是' + (t === 'dark' ? '深色' : '浅色') +
            '模式，改的是这个模式下的颜色；换主题后再调一次即可。</p>' +
        '</div>' +

        lookSection() +

        '<div class="ui-actions"><button class="btn" data-act="close">关闭</button></div>' +
      '</div>';

    document.body.appendChild(mask);

    mask.addEventListener('click', function (e) {
      if (e.target === mask) close();
      const c = e.target.closest('[data-clear]');
      if (c && !c.disabled) {
        set(t, c.getAttribute('data-clear'), '');
        refreshInputs(t);
      }
    });

    mask.querySelector('[data-act="close"]').onclick = close;

    mask.querySelectorAll('input[name="pf-theme"]').forEach(function (r) {
      r.onchange = function () {
        if (!r.checked) return;
        if (typeof Theme === 'undefined') return;
        Theme.set(r.value);
        // 主题变了 → 另一个模式的颜色要重新读
        const nt = resolvedTheme();
        const box = mask.querySelector('.prefs-row input[data-slot="shell"]');
        if (box) refreshInputs(nt, true);
      };
    });

    mask.querySelectorAll('.pf-color').forEach(function (inp) {
      inp.oninput = function () {
        const slot = inp.getAttribute('data-slot');
        set(t, slot, inp.value);
        const hex = mask.querySelector('.pf-hex[data-hex="' + slot + '"]');
        if (hex) hex.textContent = inp.value;
      };
    });

    bindLook();

    document.addEventListener('keydown', escClose);
  }

  /* ---------- 外观：背景图 + 模糊度 + 卡片透明度 ---------- */

  function lookSection() {
    if (typeof Look === 'undefined') return '';
    const c = Look.get();
    const row = function (id, name, val, min, max) {
      return '<div class="prefs-row">' +
        '<span class="prefs-name">' + name + '</span>' +
        '<input type="range" class="pf-range" id="' + id + '" min="' + min + '" max="' + max +
          '" step="1" value="' + val + '">' +
        '<span class="pf-num" data-num="' + id + '">' + val + '</span>' +
      '</div>';
    };
    return '<div class="prefs-sec">' +
      '<div class="prefs-label">背景与分块' +
        '<span class="prefs-tip">先存本机，再同步云端</span></div>' +
      '<div class="prefs-col">' +
        '<input class="pf-text" id="lk-url" type="url" spellcheck="false" ' +
          'placeholder="背景图直链 https://…（留空即关闭）" value="' + escAttr(c.url) + '">' +
        row('lk-blur', '模糊', c.blur, 0, 40) +
        row('lk-dim', '暗度', c.dim, 0, 85) +
        row('lk-alpha', '卡片', c.alpha, 30, 100) +
        '<div class="prefs-acts">' +
          '<button class="btn btn-sm" id="lk-pull">从云端读取</button>' +
          '<button class="btn btn-sm" id="lk-push">存到云端</button>' +
          '<button class="btn btn-sm" id="lk-clear">关闭背景</button>' +
        '</div>' +
        '<p class="prefs-hint" id="lk-status">' + escHtml(lookStatus()) + '</p>' +
      '</div>' +
    '</div>';
  }

  function lookStatus() {
    if (typeof Look === 'undefined') return '';
    let t = Look.status();
    if (!Look.canWrite()) t += '；未登录，改动只存在这台设备';
    return t;
  }

  function escAttr(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function bindLook() {
    if (!mask || typeof Look === 'undefined') return;
    const url = mask.querySelector('#lk-url');
    const status = mask.querySelector('#lk-status');

    const say = function (t) {
      if (status) status.textContent = t;
    };

    if (url) {
      const commit = function () {
        Look.set({ url: url.value.trim() });
        say(lookStatus());
      };
      url.addEventListener('change', commit);
      url.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        }
      });
    }

    ['lk-blur', 'lk-dim', 'lk-alpha'].forEach(function (id) {
      const inp = mask.querySelector('#' + id);
      if (!inp) return;
      inp.addEventListener('input', function () {
        const k = id === 'lk-blur' ? 'blur' : id === 'lk-dim' ? 'dim' : 'alpha';
        const patch = {};
        patch[k] = Number(inp.value);
        Look.set(patch);
        const num = mask.querySelector('[data-num="' + id + '"]');
        if (num) num.textContent = inp.value;
      });
    });

    const pullBtn = mask.querySelector('#lk-pull');
    if (pullBtn) {
      pullBtn.onclick = async function () {
        pullBtn.disabled = true;
        say('正在读取云端配置…');
        try {
          const r = await Look.pull({ force: true });
          const c = Look.get();
          if (url) url.value = c.url;
          ['lk-blur:blur', 'lk-dim:dim', 'lk-alpha:alpha'].forEach(function (pair) {
            const [id, k] = pair.split(':');
            const inp = mask.querySelector('#' + id);
            if (inp) inp.value = c[k];
            const num = mask.querySelector('[data-num="' + id + '"]');
            if (num) num.textContent = c[k];
          });
          say(r && r.changed ? '已换成云端配置' : '云端与本地一致，没有改动');
        } catch (e) {
          say('读取失败：' + e.message);
        }
        pullBtn.disabled = false;
      };
    }

    const pushBtn = mask.querySelector('#lk-push');
    if (pushBtn) {
      pushBtn.onclick = async function () {
        pushBtn.disabled = true;
        say('正在写入云端…');
        try {
          const id = await Look.push();
          say('已保存到云端（' + String(id).slice(0, 8) + '…）');
        } catch (e) {
          say('保存失败：' + e.message);
        }
        pushBtn.disabled = false;
      };
    }

    const clearBtn = mask.querySelector('#lk-clear');
    if (clearBtn) {
      clearBtn.onclick = function () {
        Look.set({ url: '' });
        if (url) url.value = '';
        say('已关闭背景（云端副本还在）');
      };
    }
  }

  function refreshInputs(t, keepThemeText) {
    if (!mask) return;
    const shell = mask.querySelector('.pf-color[data-slot="shell"]');
    const content = mask.querySelector('.pf-color[data-slot="content"]');
    if (shell) shell.value = toHex(get(t, 'shell') || computed('--shell-bg', '#ffffff'));
    if (content) content.value = toHex(get(t, 'content') || computed('--card', '#ffffff'));
    mask.querySelectorAll('.pf-hex').forEach(function (h) {
      const inp = mask.querySelector('.pf-color[data-slot="' + h.getAttribute('data-hex') + '"]');
      if (inp) h.textContent = inp.value;
    });
    if (!keepThemeText) return;
    const hint = mask.querySelector('.prefs-hint');
    if (hint) {
      hint.textContent = '当前是' + (t === 'dark' ? '深色' : '浅色') +
        '模式，改的是这个模式下的颜色；换主题后再调一次即可。';
    }
    mask.querySelectorAll('input[name="pf-theme"]').forEach(function (r) {
      r.checked = r.value === themeMode();
    });
  }

  function escClose(e) {
    if (e.key === 'Escape' && mask) close();
  }

  function segItem(name, value, label, on) {
    return '<label><input type="radio" name="pf-' + name + '" value="' + value + '"' +
      (on ? ' checked' : '') + '><span>' + label + '</span></label>';
  }

  // 首屏立即应用，避免刷新时颜色跳变
  apply();
  if (typeof Theme !== 'undefined' && Theme.onChange) Theme.onChange(apply);

  return { open, close, apply, get, set, reset, all, toHex };
})();

if (typeof window !== 'undefined') window.Prefs = Prefs;
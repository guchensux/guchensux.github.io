/**
 * theme.js —— 深色 / 浅色 / 跟随系统
 *
 * 必须放在 <head> 里、CSS 之前同步执行，避免刷新时先白后黑的闪烁。
 * 优先级：手动切换存 localStorage > 系统偏好。
 */
const Theme = (function () {
  const KEY = 'blog.theme'; // 'auto' | 'light' | 'dark'
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function stored() {
    try {
      const v = localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' ? v : 'auto';
    } catch (e) {
      return 'auto';
    }
  }

  function resolved(t) {
    if (t === 'light' || t === 'dark') return t;
    return mq && mq.matches ? 'dark' : 'light';
  }

  function paint(t) {
    const el = document.documentElement;
    if (t === 'auto') el.removeAttribute('data-theme');
    else el.setAttribute('data-theme', t);
    el.setAttribute('data-theme-mode', t);
  }

  function current() {
    return stored();
  }

  function set(t) {
    const v = t === 'light' || t === 'dark' ? t : 'auto';
    try {
      if (v === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, v);
    } catch (e) {}
    paint(v);
    notify();
  }

  const listeners = [];
  function notify() {
    listeners.forEach(function (fn) {
      try { fn(current(), resolved(current())); } catch (e) {}
    });
  }

  function onChange(fn) {
    listeners.push(fn);
    return function () {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  /** 三个图标：太阳 / 月亮 / 半明半暗（跟随系统） */
  const ICONS = {
    light: '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<circle cx="8" cy="8" r="3" fill="currentColor"/>' +
      '<g stroke="currentColor" stroke-width="1.3" stroke-linecap="round">' +
      '<line x1="8" y1="0.9" x2="8" y2="2.6"/><line x1="8" y1="13.4" x2="8" y2="15.1"/>' +
      '<line x1="0.9" y1="8" x2="2.6" y2="8"/><line x1="13.4" y1="8" x2="15.1" y2="8"/>' +
      '<line x1="3" y1="3" x2="4.2" y2="4.2"/><line x1="11.8" y1="11.8" x2="13" y2="13"/>' +
      '<line x1="3" y1="13" x2="4.2" y2="11.8"/><line x1="11.8" y1="4.2" x2="13" y2="3"/>' +
      '</g></svg>',
    dark: '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<path d="M14 10.6A6.6 6.6 0 1 1 5.4 2a5.3 5.3 0 0 0 8.6 8.6z" fill="none" ' +
      'stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
    auto: '<svg viewBox="0 0 16 16" aria-hidden="true">' +
      '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.3"/>' +
      '<path d="M8 2a6 6 0 0 0 0 12 6 6 0 0 0 0-12z" fill="currentColor"/></svg>'
  };

  /** 顶栏按钮：浅色 → 深色 → 跟随系统 三态循环 */
  function attach(btn) {
    if (!btn) return;
    const tips = { light: '当前浅色，点击切深色', dark: '当前深色，点击切跟随系统', auto: '当前跟随系统，点击切浅色' };

    function sync() {
      const t = current();
      btn.innerHTML = ICONS[t];
      btn.title = tips[t];
      btn.setAttribute('aria-label', tips[t]);
      btn.setAttribute('data-mode', t);
    }

    btn.onclick = function () {
      const next = { light: 'dark', dark: 'auto', auto: 'light' }[current()];
      set(next);
      sync();
    };

    sync();
    onChange(sync);
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', function () {
        if (current() === 'auto') notify();
      });
    }
  }

  // 立即应用，避免闪烁
  paint(stored());

  return { current, set, attach, resolved, onChange };
})();

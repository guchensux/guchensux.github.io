/**
 * auth.js —— 账号与登录态
 *
 * 两种模式：
 *
 * 1) local（默认，纯静态）
 *    账号和令牌都只存在这台设备的 IndexedDB 里：
 *      账号记录 = PBKDF2(密码) 加密后的 token
 *      记住设备 = 用「不可导出」的 AES 设备密钥再包一层，页面刷新/重启浏览器免密
 *    代价：换设备要重新输一次 token（token 本身绕不过去，GitHub 只认它）。
 *
 * 2) worker（可选，真账号）
 *    config.js 里配了 SITE.apiBase 就切到这个模式：
 *    登录走后端接口，token 存在 Worker 的环境变量里，浏览器永远拿不到。
 *
 * 无论哪种模式，解密出来的 token 都只在内存里，不写 cookie、不写 localStorage。
 */
const Auth = (function () {
  const DB_NAME = 'blog-auth';
  const STORE = 'kv';
  const te = new TextEncoder();
  const td = new TextDecoder();

  let dbPromise = null;
  let state = { user: '', token: null, mode: 'local' };

  /* ---------- 模式判断 ---------- */

  function apiBase() {
    var s = window.SITE || {};
    return s.apiBase ? String(s.apiBase).replace(/\/+$/, '') : '';
  }

  function isWorker() {
    return !!apiBase();
  }

  /** config.js 里写了加密过的 token，密码登录模式 */
  function configAuth() {
    var s = window.SITE || {};
    return s.auth && s.auth.mode === 'config' ? s.auth : null;
  }

  function isConfig() {
    return !!configAuth();
  }

  function api(path) {
    return apiBase() + path;
  }

  /* ---------- IndexedDB ---------- */

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore(STORE);
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        reject(req.error);
      };
    });
    return dbPromise;
  }

  function idb(mode, fn) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, mode);
        var req = fn(tx.objectStore(STORE));
        req.onsuccess = function () {
          resolve(req.result);
        };
        req.onerror = function () {
          reject(req.error);
        };
      });
    });
  }

  function get(k) {
    return idb('readonly', function (s) { return s.get(k); });
  }
  function set(k, v) {
    return idb('readwrite', function (s) { return s.put(v, k); });
  }
  function del(k) {
    return idb('readwrite', function (s) { return s.delete(k); });
  }

  /* ---------- 设备密钥（不可导出，用来记住登录） ---------- */

  async function deviceKey() {
    var k = await get('deviceKey');
    if (k) return k;
    k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await set('deviceKey', k);
    return k;
  }

  async function remember(token, user) {
    var key = await deviceKey();
    var e = await Sec.encryptBytes(key, te.encode(token));
    await set('remembered', { iv: e.iv, ct: Sec.b64(e.ct), user: user, at: Date.now() });
  }

  async function forget() {
    await del('remembered');
  }

  /* ---------- local 模式 ---------- */

  async function hasAccount() {
    if (isWorker()) return true;
    if (configAuth()) return true;
    return !!(await get('account'));
  }

  async function register(user, password, token, opts) {
    var name = String(user || '').trim();
    if (!name) throw new Error('用户名不能为空');
    if (!password || password.length < 8) throw new Error('密码至少 8 位');
    if (!token || !token.trim()) throw new Error('令牌不能为空');

    var salt = Sec.b64(Sec.rand(16));
    var kek = await Sec.deriveKEK(password, salt, Sec.DEFAULT_ITER);
    var enc = await Sec.encryptBytes(kek, te.encode(token.trim()));

    await set('account', {
      v: 1,
      user: name,
      salt: salt,
      iter: Sec.DEFAULT_ITER,
      iv: enc.iv,
      ct: Sec.b64(enc.ct),
      at: Date.now()
    });

    state.user = name;
    state.token = token.trim();
    state.mode = 'local';
    markUser(name);
    if (!opts || opts.remember !== false) await remember(state.token, name);
    return name;
  }

  async function login(password, opts) {
    // 密码登录模式：token 密文写在 config.js，任何设备只要密码
    var ca = configAuth();
    if (ca) {
      var kekC = await Sec.deriveKeyBySpec(password, ca.kdf);
      var bufC = await Sec.decryptBytes(kekC, ca.token.iv, Sec.unb64(ca.token.ct));
      var tokC = td.decode(bufC);

      state.user = ca.user || 'admin';
      state.token = tokC;
      state.mode = 'config';
      markUser(state.user);
      if (!opts || opts.remember !== false) await remember(tokC, state.user);
      return state.user;
    }

    var a = await get('account');
    if (!a) throw new Error('这台设备还没有账号，请先创建');
    var kek = await Sec.deriveKEK(password, a.salt, a.iter);
    var buf = await Sec.decryptBytes(kek, a.iv, Sec.unb64(a.ct)); // 密码错会抛 OperationError
    var token = td.decode(buf);

    state.user = a.user;
    state.token = token;
    state.mode = 'local';
    markUser(state.user);
    if (!opts || opts.remember !== false) await remember(token, a.user);
    return a.user;
  }

  /** 清除本机账号（忘记密码时用，之后要重新贴一次 token） */
  async function reset() {
    await del('account');
    await forget();
    state.user = '';
    state.token = null;
    markUser('');
  }

  /* ---------- worker 模式 ---------- */

  async function wLogin(user, password) {
    var res = await fetch(api('/login'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: user, password: password })
    });
    var data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error((data && data.error) || '登录失败（' + res.status + '）');
    state.user = (data && data.username) || user;
    state.mode = 'worker';
    state.token = null;
    return state.user;
  }

  /* ---------- 首屏登录标记 ----------
   * restore() 要走 IndexedDB + WebCrypto，是异步的，首屏顶栏会先画成「登录」
   * 再跳成「用户名」，看起来就是闪一下。这里在 localStorage 里留一个**只有
   * 用户名、不含任何凭据**的标记，让顶栏第一帧就画对；restore 完成后校正。
   * 它不能当权限用：真正的 token 仍然只在内存里。
   */

  const MARK = 'blog.uid';

  function markUser(name) {
    try {
      if (name) localStorage.setItem(MARK, String(name));
      else localStorage.removeItem(MARK);
    } catch (e) {}
  }

  function peekUser() {
    try {
      return localStorage.getItem(MARK) || '';
    } catch (e) {
      return '';
    }
  }

  /* ---------- 公共接口 ---------- */

  /** 页面加载时调用：有记住的设备就直接恢复登录态 */
  async function restore() {
    if (isWorker()) {
      try {
        var res = await fetch(api('/session'), { credentials: 'include' });
        if (!res.ok) return false;
        var data = await res.json();
        if (!data || !data.username) return false;
        state.user = data.username;
        state.mode = 'worker';
        markUser(state.user);
        return true;
      } catch (e) {
        return false;
      }
    }

    var r = await get('remembered').catch(function () { return null; });
    if (!r) { markUser(''); return false; }
    try {
      var key = await deviceKey();
      state.token = td.decode(await Sec.decryptBytes(key, r.iv, Sec.unb64(r.ct)));
      state.user = r.user || '';
      state.mode = configAuth() ? 'config' : 'local';
      markUser(state.user);
      return true;
    } catch (e) {
      await forget();
      markUser('');
      return false;
    }
  }

  async function logout() {
    if (isWorker()) {
      try {
        await fetch(api('/logout'), { method: 'POST', credentials: 'include' });
      } catch (e) {}
    } else {
      await forget();
    }
    state.user = '';
    state.token = null;
    markUser('');
  }

  async function changePassword(oldPw, newPw) {
    if (isWorker()) throw new Error('Worker 模式下请直接在服务端改密码');
    if (configAuth()) throw new Error('密码写在 config.js 里，请用 setup.html 的「更换密码」重新生成配置');
    var a = await get('account');
    if (!a) throw new Error('本机没有账号');
    var oldKek = await Sec.deriveKEK(oldPw, a.salt, a.iter);
    var token = td.decode(await Sec.decryptBytes(oldKek, a.iv, Sec.unb64(a.ct)));

    var salt = Sec.b64(Sec.rand(16));
    var kek = await Sec.deriveKEK(newPw, salt, Sec.DEFAULT_ITER);
    var enc = await Sec.encryptBytes(kek, te.encode(token));
    await set('account', {
      v: 1,
      user: a.user,
      salt: salt,
      iter: Sec.DEFAULT_ITER,
      iv: enc.iv,
      ct: Sec.b64(enc.ct),
      at: Date.now()
    });
    await remember(token, a.user);
  }

  return {
    isWorker: isWorker,
    isConfig: isConfig,
    apiBase: apiBase,
    hasAccount: hasAccount,
    register: register,
    login: login,
    wLogin: wLogin,
    restore: restore,
    logout: logout,
    reset: reset,
    changePassword: changePassword,
    user: function () { return state.user; },
    peekUser: peekUser,
    markUser: markUser,
    token: function () { return state.token; },
    mode: function () { return state.mode; },
    isLoggedIn: function () { return !!(state.token || (isWorker() && state.user)); }
  };
})();

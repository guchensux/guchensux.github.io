/**
 * crypto.js —— 内容加密层
 *
 * 密钥结构（混合加密，KEM + DEM）：
 *   密码 --PBKDF2-SHA256(600k)--> KEK --AES-256-GCM--> ML-KEM 私钥 sk
 *   每篇文章：随机 32 字节 DEK --AES-256-GCM--> 正文
 *            DEK --ML-KEM-768 封装--> 共享密钥 --HKDF-SHA256--> 包裹密钥
 *
 * 说明：
 * - ml-kem 保护的是「密钥封装」这一段，抗未来量子计算对密钥交换的攻击；
 * - 真正决定强度的是密码熵与 PBKDF2 迭代数，密码太弱一样会被离线爆破；
 * - 换密码只需要重新包裹 sk，所有已加密文章不用动。
 */
const Sec = (function () {
  const te = new TextEncoder();
  const td = new TextDecoder();
  const DEFAULT_ITER = 600000;
  const HKDF_INFO = 'blog/dek/v1';

  /* ---------- 编码 ---------- */

  function b64(u8) {
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    }
    return btoa(s);
  }

  function unb64(s) {
    const bin = atob(String(s).replace(/\s+/g, ''));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  function rand(n) {
    return crypto.getRandomValues(new Uint8Array(n));
  }

  /* ---------- 对称 ---------- */

  async function aesKey(raw) {
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  async function deriveKEK(password, saltB64, iterations) {
    const base = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: unb64(saltB64), iterations: iterations || DEFAULT_ITER, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * 按配置里的 KDF 描述派生密钥
   *   { name:'scrypt', N, r, p, salt }       内存硬，抗 GPU/ASIC 更好
   *   { name:'PBKDF2-SHA256', iterations, salt }
   */
  async function deriveKeyBySpec(password, kdf) {
    if (!kdf || !kdf.name) throw new Error('缺少 KDF 参数');
    if (kdf.name === 'scrypt') {
      if (!window.KDF || !KDF.scryptAsync) throw new Error('缺少 scrypt 实现');
      const raw = await KDF.scryptAsync(te.encode(password), unb64(kdf.salt), {
        N: kdf.N, r: kdf.r, p: kdf.p, dkLen: 32
      });
      return aesKey(raw);
    }
    if (kdf.name === 'PBKDF2-SHA256') {
      return deriveKEK(password, kdf.salt, kdf.iterations);
    }
    throw new Error('不支持的 KDF：' + kdf.name);
  }

  async function encryptBytes(key, bytes) {
    const iv = rand(12);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    return { iv: b64(iv), ct };
  }

  async function decryptBytes(key, ivB64, ctBytes) {
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(ivB64) }, key, ctBytes)
    );
  }

  async function hkdf(sharedSecret) {
    const k = await crypto.subtle.importKey('raw', sharedSecret, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: te.encode(HKDF_INFO) },
      k,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /* ---------- 密钥封装 ---------- */

  /** 生成 ML-KEM-768 密钥对 */
  function keygen() {
    const kp = PQ.ml_kem768.keygen();
    return { publicKey: b64(kp.publicKey), secretKey: kp.secretKey };
  }

  /** 用公钥把 DEK 包起来 */
  async function wrapDEK(publicKeyB64, dek) {
    const { cipherText, sharedSecret } = PQ.ml_kem768.encapsulate(unb64(publicKeyB64));
    const kek = await hkdf(sharedSecret);
    const w = await encryptBytes(kek, dek);
    return {
      mode: 'site',
      alg: 'ML-KEM-768',
      kdf: 'HKDF-SHA256',
      kem: b64(cipherText),
      iv: w.iv,
      wrapped: b64(w.ct)
    };
  }

  /** 用私钥解开 DEK */
  async function unwrapDEK(secretKey, wrap) {
    const ss = PQ.ml_kem768.decapsulate(unb64(wrap.kem), secretKey);
    const kek = await hkdf(ss);
    return decryptBytes(kek, wrap.iv, unb64(wrap.wrapped));
  }

  /** 用这篇自己的密码包住 DEK（不依赖站点密钥对） */
  async function wrapDEKWithPassword(password, dek) {
    const salt = b64(rand(16));
    const kek = await deriveKEK(password, salt, DEFAULT_ITER);
    const w = await encryptBytes(kek, dek);
    return {
      mode: 'pwd',
      alg: 'PBKDF2-AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iter: DEFAULT_ITER,
      salt,
      iv: w.iv,
      wrapped: b64(w.ct)
    };
  }

  async function unwrapDEKWithPassword(password, wrap) {
    const kek = await deriveKEK(password, wrap.salt, wrap.iter || DEFAULT_ITER);
    return decryptBytes(kek, wrap.iv, unb64(wrap.wrapped));
  }

  /* ---------- 保险箱：用密码包住 ML-KEM 私钥 ---------- */

  async function makeVault(password, secretKeyBytes, saltB64) {
    const kek = await deriveKEK(password, saltB64, DEFAULT_ITER);
    const v = await encryptBytes(kek, secretKeyBytes);
    return { alg: 'ML-KEM-768', iv: v.iv, ct: b64(v.ct) };
  }

  async function openVault(password, site) {
    const s = site || window.SITE;
    if (!s || !s.kdf || !s.vault) throw new Error('站点尚未初始化');
    const kek = await deriveKEK(password, s.kdf.salt, s.kdf.iterations);
    return decryptBytes(kek, s.vault.iv, unb64(s.vault.ct)); // 密码错误时 GCM 校验失败会抛错
  }

  /* ---------- 会话（只存 ML-KEM 私钥，不存密码、不存 token） ---------- */

  function saveSession(skBytes) {
    try {
      sessionStorage.setItem('vault.sk', b64(skBytes));
    } catch (e) {}
  }

  function loadSession() {
    try {
      const s = sessionStorage.getItem('vault.sk');
      return s ? unb64(s) : null;
    } catch (e) {
      return null;
    }
  }

  function clearSession() {
    try {
      sessionStorage.removeItem('vault.sk');
    } catch (e) {}
  }

  /* ---------- 正文 ---------- */

  function newDEK() {
    return rand(32);
  }

  async function encryptBody(text, dekBytes) {
    const key = await aesKey(dekBytes);
    return encryptBytes(key, te.encode(text));
  }

  async function decryptBody(ivB64, ctBytes, dekBytes) {
    const key = await aesKey(dekBytes);
    return td.decode(await decryptBytes(key, ivB64, ctBytes));
  }

  return {
    b64,
    unb64,
    rand,
    deriveKEK,
    deriveKeyBySpec,
    encryptBytes,
    decryptBytes,
    keygen,
    wrapDEK,
    unwrapDEK,
    wrapDEKWithPassword,
    unwrapDEKWithPassword,
    makeVault,
    openVault,
    saveSession,
    loadSession,
    clearSession,
    newDEK,
    encryptBody,
    decryptBody,
    DEFAULT_ITER
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Sec;

/**
 * config.js —— 站点配置
 *
 * 这个文件由 setup.html 生成，请不要手写 kem / vault / kdf 三个字段。
 * 里面全部是「可以公开」的东西：
 *   - kem.publicKey  公钥：只能用来加密，不能解密
 *   - vault          ML-KEM 私钥被密码派生密钥包裹后的密文
 *   - kdf.salt       PBKDF2 的盐
 *
 * 关于 token：
 *   默认（本机账号）这个文件里没有任何令牌，编辑用的 token 只在你自己的浏览器里。
 *   若你选了「密码登录」，会多一段 auth: { mode:'config', kdf, token }，
 *   其中 token 是 scrypt(你的密码) 加密后的密文 —— 可以公开，但安全强度完全取决于密码。
 *   无论哪种模式，都不要在这里写明文 token。
 */
window.SITE = {
  version: 1,
  site: { title: '我的个人博客' },
  indexGistId: '',
  kdf: null,
  vault: null,
  kem: null
};

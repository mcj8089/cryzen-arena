/**
 * 域名授权配置（本地 + pipygames.com 限定）。
 *
 * 其它域名：资源加载完成后等待 redirectDelayMs，然后跳转到 redirectUrl。
 * 本文件是 SDK 不可用时的本地兜底；src/sdk/sdk.config.js 内是同一份值。
 */
export const DOMAIN_CONFIG = {
  allowedHosts: [
    "localhost",
    "127.0.0.1",
    "::1",
    "pipygames.com",
    "www.pipygames.com"
  ],
  redirectUrl: "https://pipygames.com",
  redirectDelayMs: 3000,
  allowFileProtocol: true,
  allowIframe: true,
  debug: true
};

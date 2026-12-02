'use strict';

/**
 * 小程序服务端地址配置
 * ------------------------------------------------------------------
 * 开发调试：微信开发者工具勾选「不校验合法域名」，填本机地址 http://localhost:3000
 *           或局域网地址 http://192.168.x.x:3000
 * 正式发布：必须是已备案的 HTTPS 域名，并在小程序后台
 *           「开发管理 → 开发设置 → 服务器域名 → request 合法域名」中加入该域名。
 *
 * 也支持在「我的 → 服务地址」里临时修改，修改结果保存在本机缓存。
 */
const DEFAULT_API_BASE = 'http://localhost:3000';
const KEY_API_BASE = 'rr_api_base';

function getApiBase() {
  let saved = '';
  try {
    saved = wx.getStorageSync(KEY_API_BASE) || '';
  } catch (_) {
    saved = '';
  }
  return (saved || DEFAULT_API_BASE).replace(/\/+$/, '');
}

function setApiBase(url) {
  wx.setStorageSync(KEY_API_BASE, String(url || '').trim().replace(/\/+$/, ''));
}

module.exports = {
  DEFAULT_API_BASE,
  getApiBase,
  setApiBase,
  APP_TITLE: '录播教室预约',
};

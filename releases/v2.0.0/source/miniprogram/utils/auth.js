'use strict';

const K_USER_TOKEN = 'rr_user_token';
const K_ADMIN_TOKEN = 'rr_admin_token';
const K_USER_INFO = 'rr_user_info';
const K_ADMIN_INFO = 'rr_admin_info';
const K_DEV_ID = 'rr_dev_openid';

function get(key) {
  try {
    return wx.getStorageSync(key) || '';
  } catch (_) {
    return '';
  }
}
function set(key, value) {
  try {
    if (value) wx.setStorageSync(key, value);
    else wx.removeStorageSync(key);
  } catch (_) {
    /* ignore storage failure */
  }
}

const getUserToken = () => get(K_USER_TOKEN);
const setUserToken = (v) => set(K_USER_TOKEN, v);
const getAdminToken = () => get(K_ADMIN_TOKEN);
const setAdminToken = (v) => set(K_ADMIN_TOKEN, v);

function getUserInfo() {
  const raw = get(K_USER_INFO);
  if (!raw) return null;
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (_) {
    return null;
  }
}
function setUserInfo(v) {
  set(K_USER_INFO, v ? JSON.stringify(v) : '');
}
function getAdminInfo() {
  const raw = get(K_ADMIN_INFO);
  if (!raw) return null;
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (_) {
    return null;
  }
}
function setAdminInfo(v) {
  set(K_ADMIN_INFO, v ? JSON.stringify(v) : '');
}

function clearUser() {
  setUserToken('');
  setUserInfo('');
}
function clearAdmin() {
  setAdminToken('');
  setAdminInfo('');
}

/** 演示身份：仅在服务端未配置微信凭证时使用，持久化保证同一台设备始终是同一用户 */
function getDevId() {
  let id = get(K_DEV_ID);
  if (!id) {
    id = 'dev_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
    set(K_DEV_ID, id);
  }
  return id;
}

/** 微信登录 code（真实模式使用） */
function wxCode() {
  return new Promise((resolve) => {
    if (!wx.login) return resolve('');
    wx.login({
      success: (res) => resolve(res && res.code ? res.code : ''),
      fail: () => resolve(''),
    });
  });
}

module.exports = {
  getUserToken,
  setUserToken,
  getAdminToken,
  setAdminToken,
  getUserInfo,
  setUserInfo,
  getAdminInfo,
  setAdminInfo,
  clearUser,
  clearAdmin,
  getDevId,
  wxCode,
};

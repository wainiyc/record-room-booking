'use strict';

const config = require('./config');
const auth = require('./auth');

/** 后端接口表：[HTTP 方法, 路径] */
const ROUTES = {
  health: ['GET', '/api/health'],
  wxLogin: ['POST', '/api/auth/wx-login'],
  adminLogin: ['POST', '/api/auth/admin-login'],
  logout: ['POST', '/api/auth/logout'],
  me: ['GET', '/api/auth/me'],
  profile: ['POST', '/api/auth/profile'],

  calendar: ['GET', '/api/reservations/calendar'],
  mine: ['GET', '/api/reservations/mine'],
  detail: ['GET', '/api/reservations/detail'],
  save: ['POST', '/api/reservations'],
  cancel: ['POST', '/api/reservations/cancel'],

  stats: ['GET', '/api/admin/stats'],
  resList: ['GET', '/api/admin/reservations'],
  resUpdate: ['POST', '/api/admin/reservations/update'],
  resCancel: ['POST', '/api/admin/reservations/cancel'],
  resDelete: ['POST', '/api/admin/reservations/delete'],
  userList: ['GET', '/api/admin/users'],
  userUpdate: ['POST', '/api/admin/users/update'],
  userStatus: ['POST', '/api/admin/users/status'],
  userDelete: ['POST', '/api/admin/users/delete'],
  announcement: ['POST', '/api/admin/announcement'],
  maintList: ['GET', '/api/admin/maintenance'],
  maintAdd: ['POST', '/api/admin/maintenance'],
  maintDelete: ['POST', '/api/admin/maintenance/delete'],
  password: ['POST', '/api/admin/password'],
  exportCsv: ['GET', '/api/admin/export'],
};

/** 需要管理员 token 的接口 */
const ADMIN_KEYS = {
  stats: true, resList: true, resUpdate: true, resCancel: true, resDelete: true,
  userList: true, userUpdate: true, userStatus: true, userDelete: true,
  announcement: true, maintList: true, maintAdd: true, maintDelete: true,
  password: true, exportCsv: true,
};

function makeErr(msg, code, data) {
  const err = new Error(msg);
  err.code = code;
  err.data = data;
  return err;
}

/**
 * 统一请求。成功 resolve(data)；失败 reject(Error)，并带 code / data。
 * code=409 时 data.conflict 为冲突日程，页面据此展示冲突卡片。
 */
function call(key, params, options) {
  params = params || {};
  options = options || {};
  const route = ROUTES[key];
  if (!route) return Promise.reject(makeErr('未知接口：' + key, -1, null));

  const method = route[0];
  const path = route[1];
  const isAdmin = ADMIN_KEYS[key] === true;
  const token = isAdmin ? auth.getAdminToken() : auth.getUserToken();
  const header = { 'Content-Type': 'application/json' };
  if (token) header.Authorization = 'Bearer ' + token;

  return new Promise((resolve, reject) => {
    wx.request({
      url: config.getApiBase() + path,
      method,
      data: params,
      header,
      timeout: options.timeout || 15000,
      dataType: options.raw ? 'text' : 'json',
      success(res) {
        if (options.raw) {
          resolve(res.data);
          return;
        }
        const body = res.data;
        if (!body || typeof body !== 'object') {
          reject(makeErr('服务器返回异常（HTTP ' + res.statusCode + '），请检查服务地址', -1, null));
          return;
        }
        if (body.code === 0) {
          resolve(body.data || {});
          return;
        }
        if (body.code === 401) {
          if (isAdmin) auth.clearAdmin();
          else auth.clearUser();
        }
        reject(makeErr(body.msg || '请求失败', body.code, body.data));
      },
      fail() {
        reject(makeErr('无法连接服务器，请检查网络，或到「我的 → 服务地址」修改后端地址', -1, null));
      },
    });
  });
}

/** 微信一键登录：正式模式用 wx.login 的 code，演示模式用本地设备标识 */
async function wxLogin() {
  const code = await auth.wxCode();
  return call('wxLogin', { code, devOpenId: auth.getDevId() });
}

function errMsg(err) {
  return (err && err.message) || '操作失败，请稍后重试';
}

function toast(err) {
  wx.showToast({ title: errMsg(err), icon: 'none', duration: 2600 });
}

module.exports = {
  ROUTES,
  call,
  wxLogin,
  errMsg,
  toast,
};

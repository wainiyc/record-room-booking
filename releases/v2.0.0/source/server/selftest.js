'use strict';

/**
 * 端到端冒烟测试：直接对本地启动的 API 发请求，走真实 MySQL。
 * 使用 dev_selftest_ 前缀的演示身份，测试结束会删除该测试用户及其预约。
 * 运行：npm run selftest
 */

const app = require('./app');
const db = require('./db');

let PORT = 0;
let userToken = '';
let adminToken = '';
let userId = 0;
let reservationId = 0;
const devId = 'dev_selftest_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function request(path, method, body, token) {
  return fetch('http://127.0.0.1:' + PORT + path, {
    method: method || 'GET',
    headers: Object.assign(
      { 'Content-Type': 'application/json' },
      token ? { Authorization: 'Bearer ' + token } : {}
    ),
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, body: await r.json() }));
}

function assert(condition, label, extra) {
  if (!condition) throw new Error('FAIL: ' + label + (extra ? ' | ' + JSON.stringify(extra) : ''));
  console.log('  PASS ' + label);
}

function future(hoursFromNow) {
  return new Date(Date.now() + 8 * 3600 * 1000 + hoursFromNow * 3600 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
}

async function cleanup() {
  if (userId) {
    await db.query('DELETE FROM `reservations` WHERE `user_id` = ?', [userId]);
    await db.query('DELETE FROM `users` WHERE `id` = ?', [userId]);
    console.log('  测试数据已清理（用户 ' + userId + '）');
  }
}

async function run() {
  console.log('--- 1. 健康检查 ---');
  let r = await request('/api/health');
  assert(r.status === 200 && r.body.code === 0 && r.body.data.status === 'ok', 'health', r.body);
  console.log('  MySQL ' + r.body.data.mysql + '，微信登录凭证配置: ' + r.body.data.wx_login_ready);

  console.log('--- 2. 未登录读取公共信息 ---');
  r = await request('/api/auth/me');
  assert(r.body.code === 0 && r.body.data.user === null, 'me 未登录返回 user=null', r.body);

  console.log('--- 3. 微信登录（首次，应要求完善资料）---');
  r = await request('/api/auth/wx-login', 'POST', { code: '', devOpenId: devId });
  assert(r.body.code === 0 && r.body.data.need_profile === true, '首次登录 need_profile=true', r.body);
  userToken = r.body.data.token;
  userId = r.body.data.user.id;
  const devMode = r.body.data.dev_mode;
  console.log('  登录模式: ' + (devMode ? '演示模式' : '正式微信登录'));

  console.log('--- 4. 未完善资料时禁止预约 ---');
  r = await request('/api/reservations', 'POST', {
    start_time: future(2), end_time: future(3), purpose: '录课',
  }, userToken);
  assert(r.body.code === 428, '未完善资料返回 428', r.body);

  console.log('--- 5. 填写姓名与手机号 ---');
  const phone = '139' + String(Date.now()).slice(-8);
  r = await request('/api/auth/profile', 'POST', { name: '自测用户', phone }, userToken);
  assert(r.body.code === 0 && r.body.data.user.name === '自测用户', '资料保存成功', r.body);

  r = await request('/api/auth/me', 'GET', null, userToken);
  assert(r.body.data.user && r.body.data.user.need_profile === false, 'me 返回完整身份', r.body);

  console.log('--- 6. 提交预约 ---');
  const start = future(2);
  const end = future(3);
  r = await request('/api/reservations', 'POST', {
    start_time: start, end_time: end, purpose: '录课', purpose_extra: '',
  }, userToken);
  assert(r.body.code === 0 && r.body.data.id > 0, '预约成功', r.body);
  reservationId = r.body.data.id;

  console.log('--- 7. 同时段重复预约必须被拒绝 ---');
  r = await request('/api/reservations', 'POST', {
    start_time: future(2.5), end_time: future(3.5), purpose: '开会',
  }, userToken);
  assert(r.status === 409 && r.body.code === 409 && r.body.data.conflict.type === 'reservation',
    '冲突拦截返回 409 + 冲突日程', r.body);

  console.log('--- 8. 修改自己的预约 ---');
  r = await request('/api/reservations', 'POST', {
    id: reservationId, start_time: start, end_time: end,
    purpose: '教研', purpose_extra: '公开课',
  }, userToken);
  assert(r.body.code === 0 && r.body.data.is_update === true, '修改预约成功', r.body);

  console.log('--- 9. 我的预约 / 详情 / 日历 ---');
  r = await request('/api/reservations/mine', 'GET', null, userToken);
  assert(r.body.code === 0 && r.body.data.total === 1, '我的预约 1 条', r.body);
  r = await request('/api/reservations/detail?id=' + reservationId, 'GET', null, userToken);
  assert(r.body.data.reservation.purpose === '教研', '详情内容正确', r.body);
  r = await request('/api/reservations/calendar?from=' + encodeURIComponent(start.slice(0, 10) + ' 00:00:00') +
    '&to=' + encodeURIComponent(start.slice(0, 10) + ' 23:59:59'), 'GET', null, userToken);
  assert(r.body.data.events.length === 1, '日历事件 1 条', r.body);

  console.log('--- 10. 取消预约 ---');
  r = await request('/api/reservations/cancel', 'POST', { id: reservationId, reason: '自测取消' }, userToken);
  assert(r.body.code === 0, '取消成功', r.body);
  r = await request('/api/reservations/detail?id=' + reservationId, 'GET', null, userToken);
  assert(r.body.data.reservation.status === 0, '状态变为已取消', r.body);

  console.log('--- 11. 管理员登录与统计 ---');
  r = await request('/api/auth/admin-login', 'POST', { username: 'admin', password: 'admin123' });
  assert(r.body.code === 0, '管理员登录成功', r.body);
  adminToken = r.body.data.token;
  r = await request('/api/admin/stats', 'GET', null, adminToken);
  assert(r.body.code === 0 && typeof r.body.data.total_reservations === 'number', '统计接口', r.body);
  r = await request('/api/admin/users', 'GET', null, adminToken);
  assert(r.body.code === 0 && r.body.data.total >= 1, '用户列表', r.body);
  r = await request('/api/admin/reservations', 'GET', null, adminToken);
  assert(r.body.code === 0 && r.body.data.total >= 1, '预约列表', r.body);

  console.log('--- 12. 维护时段 ---');
  const ms = future(24);
  const me = future(26);
  r = await request('/api/admin/maintenance', 'POST', {
    title: '自测维护', start_time: ms, end_time: me, remark: 'selftest',
  }, adminToken);
  assert(r.body.code === 0, '新增维护时段', r.body);
  const maintId = r.body.data.id;
  r = await request('/api/admin/maintenance/delete', 'POST', { id: maintId }, adminToken);
  assert(r.body.code === 0, '删除维护时段', r.body);

  console.log('\n全部接口自测通过。');
}

const server = app.listen(0, async () => {
  PORT = server.address().port;
  console.log('自测服务已启动，端口 ' + PORT + '\n');
  try {
    await run();
    await cleanup();
    server.close(() => process.exit(0));
  } catch (err) {
    console.error(err.message);
    try { await cleanup(); } catch (_) { /* ignore */ }
    server.close(() => process.exit(1));
  }
});

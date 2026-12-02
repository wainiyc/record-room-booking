'use strict';

/**
 * 录播教室预约管理系统 · 微信小程序后端 API
 * 与旧版 PHP 网页版共用同一个 MySQL 库（users / admins / reservations / maintenance / settings），
 * 因此网页版与小程序看到的预约数据完全一致。
 *
 * 统一响应：{ code, msg, data }，code=0 成功；401 未登录 / 403 禁用 / 409 冲突。
 */

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const cfg = require('./config');
const db = require('./db');
const auth = require('./auth');
const {
  BizError,
  nowCN,
  normalizeDt,
  stripTags,
  limit,
  isPhone,
  displayName,
  csvCell,
} = require('./utils');

const app = express();
app.use(cors());
app.use(express.json({ limit: '64kb' }));
app.use(express.urlencoded({ extended: false }));

const ok = (res, data = {}, msg = 'ok') => res.json({ code: 0, msg, data });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function param(req, key, fallback) {
  if (req.body && Object.prototype.hasOwnProperty.call(req.body, key)) return req.body[key];
  if (Object.prototype.hasOwnProperty.call(req.query, key)) return req.query[key];
  return fallback;
}
const str = (req, key, fallback = '') => String(param(req, key, fallback) ?? '').trim();
const int = (req, key, fallback = 0) => parseInt(param(req, key, fallback), 10) || 0;

function optionalPayload(req) {
  const h = req.headers.authorization || '';
  return auth.verify(h.indexOf('Bearer ') === 0 ? h.slice(7).trim() : '');
}

function biz(msg, code = 1, data = null, http = 200) {
  throw new BizError(msg, code, data, http);
}

async function setting(key, fallback = '') {
  const row = await db.one('SELECT `svalue` FROM `settings` WHERE `skey` = ? LIMIT 1', [key]);
  return row && row.svalue !== null ? row.svalue : fallback;
}

async function writeSetting(key, value) {
  await db.query(
    'INSERT INTO `settings` (`skey`,`svalue`,`updated_at`) VALUES (?,?,?) ' +
      'ON DUPLICATE KEY UPDATE `svalue` = VALUES(`svalue`), `updated_at` = VALUES(`updated_at`)',
    [key, value, nowCN()]
  );
}

const PURPOSES = ['录课', '开会', '教研', '其他'];

function reservationDto(row, now, mine) {
  return {
    id: Number(row.id),
    purpose: row.purpose,
    purpose_extra: row.purpose_extra,
    purpose_text: row.purpose + (row.purpose_extra ? '（' + row.purpose_extra + '）' : ''),
    start_time: row.start_time,
    end_time: row.end_time,
    status: Number(row.status),
    status_text: Number(row.status) === 1 ? '已预约' : '已取消',
    cancel_reason: row.cancel_reason,
    created_at: row.created_at,
    cancelled_at: row.cancelled_at,
    can_cancel: Number(row.status) === 1 && row.end_time > now,
    can_edit: Number(row.status) === 1 && row.start_time > now,
    admin_modified: Number(row.admin_modified || 0),
    admin_modified_at: row.admin_modified_at || null,
    admin_modified_by: row.admin_modified_by || '',
    admin_note: row.admin_note || '',
    mine: !!mine,
  };
}

/* ============================================================
 * 基础 / 身份
 * ========================================================== */

app.get('/api/health', wrap(async (req, res) => {
  const version = await db.ping();
  ok(res, {
    status: 'ok',
    mysql: version,
    server_time: nowCN(),
    wx_login_ready: !!(cfg.wx.appId && cfg.wx.appSecret),
    site_name: cfg.siteName,
  });
}));

/**
 * 微信登录：wx.login() 拿到的 code 换 openid。
 * 已配置 AppID/AppSecret → 调用微信 jscode2session（正式身份）。
 * 未配置 → 仅接受小程序端显式传入的 devOpenId 演示身份，并在响应里标注 dev_mode，
 *          便于开发预览；生产环境务必配置真实凭证。
 */
app.post('/api/auth/wx-login', wrap(async (req, res) => {
  const code = str(req, 'code');
  let openid;
  let devMode = false;

  if (cfg.wx.appId && cfg.wx.appSecret) {
    if (!code) biz('缺少微信登录凭证 code');
    const url =
      'https://api.weixin.qq.com/sns/jscode2session?appid=' +
      encodeURIComponent(cfg.wx.appId) +
      '&secret=' + encodeURIComponent(cfg.wx.appSecret) +
      '&js_code=' + encodeURIComponent(code) +
      '&grant_type=authorization_code';
    let payload;
    try {
      const r = await fetch(url);
      payload = await r.json();
    } catch (_) {
      biz('微信登录服务暂不可用，请稍后重试');
    }
    if (!payload || !payload.openid) {
      biz('微信登录失败：' + ((payload && (payload.errmsg || payload.errcode)) || '未获取到 openid'));
    }
    openid = 'wx_' + payload.openid;
  } else {
    devMode = true;
    const devId = str(req, 'devOpenId');
    if (!/^dev_[A-Za-z0-9_-]{8,80}$/.test(devId)) {
      biz('服务端尚未配置小程序 AppID / AppSecret，无法完成正式微信登录');
    }
    openid = devId;
  }

  let user = await db.one('SELECT * FROM `users` WHERE `openid` = ? LIMIT 1', [openid]);
  const isNew = !user;

  if (!user) {
    const now = nowCN();
    const r = await db.query(
      'INSERT INTO `users` (`openid`,`name`,`status`,`created_at`,`last_login_at`) VALUES (?,?,1,?,?)',
      [openid, '', now, now]
    );
    user = await db.one('SELECT * FROM `users` WHERE `id` = ? LIMIT 1', [r.insertId]);
  } else {
    if (Number(user.status) !== 1) {
      biz('该账号已被管理员禁用，请联系管理员', 403, null, 403);
    }
    await db.query('UPDATE `users` SET `last_login_at` = ? WHERE `id` = ?', [nowCN(), user.id]);
  }

  const needProfile = !user.name || !user.phone;
  ok(res, {
    token: auth.sign({ role: 'user', id: user.id }),
    user: {
      id: Number(user.id),
      name: user.name || '',
      phone: user.phone || '',
      need_profile: needProfile,
    },
    is_new: isNew,
    need_profile: needProfile,
    dev_mode: devMode,
    site_name: cfg.siteName,
  }, isNew ? '注册并登录成功' : '登录成功');
}));

/** 完善 / 修改个人资料（微信登录后填写姓名和手机号） */
app.post('/api/auth/profile', auth.requireUser, wrap(async (req, res) => {
  const user = await auth.loadUser(req);
  const name = limit(stripTags(str(req, 'name')), 20);
  const phone = str(req, 'phone');

  if (!name) biz('请填写姓名');
  if (!isPhone(phone)) biz('请输入正确的 11 位手机号');

  const dup = await db.one('SELECT `id` FROM `users` WHERE `phone` = ? AND `id` <> ? LIMIT 1', [phone, user.id]);
  if (dup) biz('该手机号已被其他账号使用，请联系管理员', 409, null, 409);

  await db.withTransaction(async (conn) => {
    await conn.query('UPDATE `users` SET `name` = ?, `phone` = ? WHERE `id` = ?', [name, phone, user.id]);
    await conn.query('UPDATE `reservations` SET `user_name` = ?, `phone` = ? WHERE `user_id` = ?', [
      name, phone, user.id,
    ]);
  });

  ok(res, {
    user: { id: Number(user.id), name, phone, need_profile: false },
  }, '资料已保存');
}));

/** 当前登录身份（可选鉴权） */
app.get('/api/auth/me', wrap(async (req, res) => {
  const payload = optionalPayload(req);
  let user = null;
  let admin = null;
  if (payload && payload.role === 'user') {
    const row = await db.one('SELECT * FROM `users` WHERE `id` = ? LIMIT 1', [payload.id]);
    if (row && Number(row.status) === 1) {
      user = {
        id: Number(row.id),
        name: row.name || '',
        phone: row.phone || '',
        need_profile: !row.name || !row.phone,
      };
    }
  } else if (payload && payload.role === 'admin') {
    const row = await db.one('SELECT `id`,`username` FROM `admins` WHERE `id` = ? LIMIT 1', [payload.id]);
    if (row) admin = { id: Number(row.id), username: row.username };
  }
  ok(res, {
    site_name: await setting('site_name', cfg.siteName),
    announcement: await setting('announcement', ''),
    user,
    admin,
    server_time: nowCN(),
    dev_mode: !(cfg.wx.appId && cfg.wx.appSecret),
  });
}));

/** 管理员登录（沿用网页版账号密码，bcrypt 校验） */
app.post('/api/auth/admin-login', wrap(async (req, res) => {
  const username = str(req, 'username');
  const password = String(param(req, 'password', ''));
  if (!username || !password) biz('请输入管理员账号和密码');

  const row = await db.one('SELECT * FROM `admins` WHERE `username` = ? LIMIT 1', [username]);
  if (!row || !bcrypt.compareSync(password, row.password)) biz('账号或密码错误');

  await db.query('UPDATE `admins` SET `last_login_at` = ? WHERE `id` = ?', [nowCN(), row.id]);
  ok(res, {
    token: auth.sign({ role: 'admin', id: row.id }),
    admin: { id: Number(row.id), username: row.username },
  }, '登录成功');
}));

app.post('/api/auth/logout', (req, res) => ok(res, {}, '已退出登录'));

/* ============================================================
 * 用户端 · 预约
 * ========================================================== */

/** 日历 / 排期事件 */
app.get('/api/reservations/calendar', auth.requireUser, wrap(async (req, res) => {
  const user = await auth.loadUser(req);
  const today = nowCN().slice(0, 10);
  let from = normalizeDt(str(req, 'from', today + ' 00:00:00')) || today + ' 00:00:00';
  let to = normalizeDt(str(req, 'to', ''));
  if (!to) {
    const d = new Date(from.replace(' ', 'T') + 'Z');
    d.setUTCDate(d.getUTCDate() + 14);
    to = d.toISOString().slice(0, 19).replace('T', ' ');
  }
  if (to <= from) {
    const d = new Date(from.replace(' ', 'T') + 'Z');
    d.setUTCDate(d.getUTCDate() + 14);
    to = d.toISOString().slice(0, 19).replace('T', ' ');
  }

  const now = nowCN();
  const rows = await db.query(
    'SELECT * FROM `reservations` WHERE `status` = 1 AND `start_time` < ? AND `end_time` > ? ORDER BY `start_time` ASC',
    [to, from]
  );
  const events = rows.map((row) => {
    const mine = Number(row.user_id) === Number(user.id);
    const name = displayName(row);
    const color = mine ? '#2563eb' : '#64748b';
    return {
      id: 'r' + row.id,
      title: name,
      start: row.start_time,
      end: row.end_time,
      backgroundColor: color,
      borderColor: color,
      textColor: '#ffffff',
      extendedProps: {
        type: 'reservation',
        rid: Number(row.id),
        mine,
        name,
        phone: row.phone,
        purpose: row.purpose,
        extra: row.purpose_extra,
        status: Number(row.status),
        created: row.created_at,
        closed: row.end_time <= now,
        cancelable: mine && row.end_time > now,
      },
    };
  });

  const maints = await db.query(
    'SELECT * FROM `maintenance` WHERE `start_time` < ? AND `end_time` > ? ORDER BY `start_time` ASC',
    [to, from]
  );
  maints.forEach((m) => {
    events.push({
      id: 'm' + m.id,
      title: '维护：' + m.title,
      start: m.start_time,
      end: m.end_time,
      backgroundColor: '#ef4444',
      borderColor: '#ef4444',
      extendedProps: {
        type: 'maintenance',
        mid: Number(m.id),
        remark: m.remark,
      },
    });
  });

  ok(res, { events, from, to, server_time: now });
}));

/** 我的预约 */
app.get('/api/reservations/mine', auth.requireUser, wrap(async (req, res) => {
  const user = await auth.loadUser(req);
  const now = nowCN();
  const rows = await db.query(
    'SELECT * FROM `reservations` WHERE `user_id` = ? ORDER BY `start_time` DESC LIMIT 200',
    [user.id]
  );
  ok(res, { list: rows.map((r) => reservationDto(r, now, true)), total: rows.length });
}));

/** 预约详情（登录用户可查看他人完整信息，便于协调场地） */
app.get('/api/reservations/detail', auth.requireUser, wrap(async (req, res) => {
  const user = await auth.loadUser(req);
  const id = int(req, 'id');
  if (id <= 0) biz('参数不正确');
  const row = await db.one('SELECT * FROM `reservations` WHERE `id` = ? LIMIT 1', [id]);
  if (!row) biz('预约记录不存在', 404, null, 404);

  const mine = Number(row.user_id) === Number(user.id);
  const dto = reservationDto(row, nowCN(), mine);
  dto.user_name = displayName(row);
  dto.phone = row.phone;
  dto.can_cancel = mine && dto.can_cancel;
  dto.can_edit = mine && dto.can_edit;
  ok(res, { reservation: dto });
}));

/** 新增 / 修改预约（事务 + 行锁，严格防冲突） */
app.post('/api/reservations', auth.requireUser, wrap(async (req, res) => {
  const user = await auth.loadUser(req);
  if (!user.name || !user.phone) {
    biz('请先完善姓名和手机号后再预约', 428, { need_profile: true }, 200);
  }

  const start = normalizeDt(str(req, 'start_time'));
  const end = normalizeDt(str(req, 'end_time'));
  const purpose = str(req, 'purpose');
  const extra = limit(stripTags(str(req, 'purpose_extra')), 200);
  const editId = int(req, 'id');

  if (!start || !end) biz('开始时间和结束时间格式不正确');
  if (start >= end) biz('结束时间必须晚于开始时间');
  if (PURPOSES.indexOf(purpose) === -1) biz('请选择正确的预约用途');
  if (purpose === '其他' && !extra) biz('用途选择「其他」时，必须填写补充说明');

  const now = nowCN();
  const startTs = Date.parse(start.replace(' ', 'T') + 'Z');
  const endTs = Date.parse(end.replace(' ', 'T') + 'Z');
  const nowTs = Date.parse(now.replace(' ', 'T') + 'Z');
  if (startTs < nowTs - 2 * 60 * 1000) biz('开始时间不能早于当前时间');
  const duration = (endTs - startTs) / 1000;
  if (duration < 600) biz('单次预约时长不能少于 10 分钟');
  if (duration > 31 * 86400) biz('单次预约时长不能超过 31 天');

  const saved = await db.withTransaction(async (conn) => {
    if (editId > 0) {
      const [olds] = await conn.query(
        'SELECT * FROM `reservations` WHERE `id` = ? LIMIT 1 FOR UPDATE', [editId]
      );
      const old = olds[0];
      if (!old) biz('预约记录不存在', 404, null, 404);
      if (Number(old.user_id) !== Number(user.id)) biz('只能修改自己的预约', 403, null, 403);
      if (Number(old.status) !== 1) biz('该预约已取消，无法修改');
      if (old.start_time <= now) biz('该预约已开始或已结束，无法修改（如需调整请联系管理员）');
    }

    const [conflicts] = await conn.query(
      'SELECT `id`,`user_id`,`user_name`,`phone`,`purpose`,`purpose_extra`,`start_time`,`end_time` ' +
        'FROM `reservations` WHERE `status` = 1 AND `start_time` < ? AND `end_time` > ? AND `id` <> ? ' +
        'ORDER BY `start_time` ASC LIMIT 1 FOR UPDATE',
      [end, start, editId]
    );
    if (conflicts.length) {
      const c = conflicts[0];
      biz(
        '该时间段已被占用：' + c.start_time + ' ~ ' + c.end_time + '，请选择其他时间',
        409,
        {
          conflict: {
            type: 'reservation',
            id: Number(c.id),
            user_name: displayName(c),
            phone: c.phone,
            purpose: c.purpose,
            purpose_extra: c.purpose_extra,
            start_time: c.start_time,
            end_time: c.end_time,
            mine: Number(c.user_id) === Number(user.id),
            can_cancel: Number(c.user_id) === Number(user.id) && c.end_time > now,
          },
        },
        409
      );
    }

    const [maints] = await conn.query(
      'SELECT `title`,`remark`,`start_time`,`end_time` FROM `maintenance` ' +
        'WHERE `start_time` < ? AND `end_time` > ? ORDER BY `start_time` ASC LIMIT 1 FOR UPDATE',
      [end, start]
    );
    if (maints.length) {
      const m = maints[0];
      biz(
        '所选时间处于维护时段（' + m.start_time + ' ~ ' + m.end_time + '，' + m.title + '），暂不可预约',
        409,
        {
          conflict: {
            type: 'maintenance',
            id: 0,
            title: m.title,
            remark: m.remark,
            start_time: m.start_time,
            end_time: m.end_time,
          },
        },
        409
      );
    }

    let id = editId;
    if (editId > 0) {
      await conn.query(
        'UPDATE `reservations` SET `purpose` = ?, `purpose_extra` = ?, `start_time` = ?, `end_time` = ? WHERE `id` = ? AND `status` = 1',
        [purpose, extra, start, end, editId]
      );
    } else {
      const [r] = await conn.query(
        'INSERT INTO `reservations` (`user_id`,`user_name`,`phone`,`purpose`,`purpose_extra`,`start_time`,`end_time`,`status`,`created_at`) ' +
          'VALUES (?,?,?,?,?,?,?,1,?)',
        [user.id, user.name, user.phone, purpose, extra, start, end, now]
      );
      id = r.insertId;
    }
    return id;
  });

  ok(res, {
    id: Number(saved),
    start_time: start,
    end_time: end,
    purpose,
    purpose_extra: extra,
    user_name: user.name,
    phone: user.phone,
    is_update: editId > 0,
  }, editId > 0 ? '预约已修改' : '预约成功');
}));

/** 取消预约 */
app.post('/api/reservations/cancel', auth.requireUser, wrap(async (req, res) => {
  const user = await auth.loadUser(req);
  const id = int(req, 'id');
  const reason = limit(stripTags(str(req, 'reason')), 200);
  if (id <= 0) biz('参数不正确');

  const row = await db.one('SELECT * FROM `reservations` WHERE `id` = ? LIMIT 1', [id]);
  if (!row) biz('预约记录不存在', 404, null, 404);
  if (Number(row.user_id) !== Number(user.id)) biz('只能取消自己的预约', 403, null, 403);
  if (Number(row.status) !== 1) biz('该预约已取消，无需重复操作');
  if (row.end_time <= nowCN()) biz('该预约已结束，无法取消');

  const r = await db.query(
    'UPDATE `reservations` SET `status` = 0, `cancelled_at` = ?, `cancel_reason` = ? WHERE `id` = ? AND `status` = 1',
    [nowCN(), reason || '用户自行取消', id]
  );
  if (r.affectedRows < 1) biz('取消失败，该预约状态可能已变更，请刷新后重试');
  ok(res, { id }, '预约已取消');
}));

/* ============================================================
 * 管理员端
 * ========================================================== */

function dateFilter(req, key) {
  const v = str(req, key);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
}
function statusFilter(req) {
  const v = param(req, 'status', '');
  if (v === '' || v === null || v === undefined) return '';
  const n = parseInt(v, 10);
  return n === 0 || n === 1 ? String(n) : '';
}
function buildResFilters(req) {
  const where = ['1=1'];
  const args = [];
  const from = dateFilter(req, 'date_from');
  const to = dateFilter(req, 'date_to');
  const phone = str(req, 'phone');
  const status = statusFilter(req);
  if (from) { where.push('`start_time` >= ?'); args.push(from + ' 00:00:00'); }
  if (to) { where.push('`start_time` <= ?'); args.push(to + ' 23:59:59'); }
  if (phone) { where.push('`phone` LIKE ?'); args.push('%' + phone + '%'); }
  if (status !== '') { where.push('`status` = ?'); args.push(Number(status)); }
  return { where: where.join(' AND '), args };
}

app.get('/api/admin/stats', auth.requireAdmin, wrap(async (req, res) => {
  const admin = await auth.loadAdmin(req);
  const now = nowCN();
  const today = now.slice(0, 10);
  const d = new Date(today + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  const tomorrow = d.toISOString().slice(0, 10);

  const total = await db.one('SELECT COUNT(*) AS c FROM `reservations`');
  const active = await db.one('SELECT COUNT(*) AS c FROM `reservations` WHERE `status` = 1');
  const todayRow = await db.one(
    'SELECT COUNT(*) AS c FROM `reservations` WHERE `status` = 1 AND `start_time` >= ? AND `start_time` < ?',
    [today + ' 00:00:00', tomorrow + ' 00:00:00']
  );
  const users = await db.one('SELECT COUNT(*) AS c FROM `users`');
  const disabled = await db.one('SELECT COUNT(*) AS c FROM `users` WHERE `status` = 0');
  ok(res, {
    total_reservations: Number(total.c),
    active_reservations: Number(active.c),
    today_reservations: Number(todayRow.c),
    users_total: Number(users.c),
    users_disabled: Number(disabled.c),
    admin: { username: admin.username },
    announcement: await setting('announcement', ''),
  });
}));

app.get('/api/admin/reservations', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const f = buildResFilters(req);
  const page = Math.max(1, int(req, 'page', 1));
  const size = Math.min(100, Math.max(1, int(req, 'page_size', 20)));
  const offset = (page - 1) * size;

  const count = await db.one('SELECT COUNT(*) AS c FROM `reservations` WHERE ' + f.where, f.args);
  const rows = await db.query(
    'SELECT * FROM `reservations` WHERE ' + f.where +
      ' ORDER BY `start_time` DESC LIMIT ' + size + ' OFFSET ' + offset,
    f.args
  );
  const now = nowCN();
  ok(res, {
    list: rows.map((r) => {
      const dto = reservationDto(r, now, false);
      return Object.assign(dto, {
        user_id: Number(r.user_id),
        user_name: displayName(r),
        phone: r.phone,
        can_cancel: Number(r.status) === 1,
      });
    }),
    total: Number(count.c),
    page,
    page_size: size,
    pages: Math.max(1, Math.ceil(Number(count.c) / size)),
  });
}));

app.post('/api/admin/reservations/update', auth.requireAdmin, wrap(async (req, res) => {
  const admin = await auth.loadAdmin(req);
  const id = int(req, 'id');
  const start = normalizeDt(str(req, 'start_time'));
  const end = normalizeDt(str(req, 'end_time'));
  const purpose = str(req, 'purpose');
  const extra = limit(stripTags(str(req, 'purpose_extra')), 200);
  const note = limit(stripTags(str(req, 'note')), 200);

  if (id <= 0) biz('参数不正确');
  if (!start || !end) biz('时间格式不正确');
  if (start >= end) biz('结束时间必须晚于开始时间');
  if (PURPOSES.indexOf(purpose) === -1) biz('请选择正确的预约用途');
  if (purpose === '其他' && !extra) biz('用途选择「其他」时，必须填写补充说明');
  const duration = (Date.parse(end.replace(' ', 'T') + 'Z') - Date.parse(start.replace(' ', 'T') + 'Z')) / 1000;
  if (duration < 600) biz('单次预约时长不能少于 10 分钟');
  if (duration > 31 * 86400) biz('单次预约时长不能超过 31 天');

  await db.withTransaction(async (conn) => {
    const [olds] = await conn.query('SELECT * FROM `reservations` WHERE `id` = ? LIMIT 1 FOR UPDATE', [id]);
    if (!olds.length) biz('预约记录不存在', 404, null, 404);
    if (Number(olds[0].status) !== 1) biz('已取消的预约不能修改');

    const [cs] = await conn.query(
      'SELECT `id`,`user_name`,`start_time`,`end_time` FROM `reservations` ' +
        'WHERE `status` = 1 AND `start_time` < ? AND `end_time` > ? AND `id` <> ? LIMIT 1 FOR UPDATE',
      [end, start, id]
    );
    if (cs.length) {
      biz('该时间段与另一条预约冲突：' + cs[0].start_time + ' ~ ' + cs[0].end_time + '（' + displayName(cs[0]) + '），请调整时间', 409, null, 409);
    }
    const [ms] = await conn.query(
      'SELECT `title` FROM `maintenance` WHERE `start_time` < ? AND `end_time` > ? LIMIT 1 FOR UPDATE',
      [end, start]
    );
    if (ms.length) biz('该时间段处于维护时段（' + ms[0].title + '），请调整时间', 409, null, 409);

    await conn.query(
      'UPDATE `reservations` SET `purpose` = ?, `purpose_extra` = ?, `start_time` = ?, `end_time` = ?, ' +
        '`admin_modified` = 1, `admin_modified_at` = ?, `admin_modified_by` = ?, `admin_note` = ? WHERE `id` = ?',
      [purpose, extra, start, end, nowCN(), admin.username, note, id]
    );
  });
  ok(res, { id }, '预约已修改，用户端会显示「管理员已修改」标记');
}));

app.post('/api/admin/reservations/cancel', auth.requireAdmin, wrap(async (req, res) => {
  const admin = await auth.loadAdmin(req);
  const id = int(req, 'id');
  const reason = limit(stripTags(str(req, 'reason')), 200) || ('管理员取消（' + admin.username + '）');
  if (id <= 0) biz('参数不正确');
  const row = await db.one('SELECT `id`,`status` FROM `reservations` WHERE `id` = ? LIMIT 1', [id]);
  if (!row) biz('预约记录不存在', 404, null, 404);
  if (Number(row.status) !== 1) biz('该预约已处于取消状态');
  await db.query(
    'UPDATE `reservations` SET `status` = 0, `cancelled_at` = ?, `cancel_reason` = ? WHERE `id` = ?',
    [nowCN(), reason, id]
  );
  ok(res, { id }, '已强制取消该预约');
}));

app.post('/api/admin/reservations/delete', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const id = int(req, 'id');
  if (id <= 0) biz('参数不正确');
  const r = await db.query('DELETE FROM `reservations` WHERE `id` = ?', [id]);
  if (r.affectedRows < 1) biz('预约记录不存在或已被删除', 404, null, 404);
  ok(res, { id }, '预约记录已删除');
}));

app.get('/api/admin/users', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const q = str(req, 'q');
  const status = statusFilter(req);
  const page = Math.max(1, int(req, 'page', 1));
  const size = Math.min(100, Math.max(1, int(req, 'page_size', 20)));
  const where = ['1=1'];
  const args = [];
  if (q) {
    where.push('(`phone` LIKE ? OR `name` LIKE ?)');
    args.push('%' + q + '%', '%' + q + '%');
  }
  if (status !== '') { where.push('`status` = ?'); args.push(Number(status)); }
  const whereSql = where.join(' AND ');

  const count = await db.one('SELECT COUNT(*) AS c FROM `users` WHERE ' + whereSql, args);
  const rows = await db.query(
    'SELECT u.*, (SELECT COUNT(*) FROM `reservations` r WHERE r.user_id = u.id) AS res_total, ' +
      '(SELECT COUNT(*) FROM `reservations` r WHERE r.user_id = u.id AND r.status = 1) AS res_active ' +
      'FROM `users` u WHERE ' + whereSql + ' ORDER BY u.id DESC LIMIT ' + size + ' OFFSET ' + (page - 1) * size,
    args
  );
  ok(res, {
    list: rows.map((r) => ({
      id: Number(r.id),
      phone: r.phone || '',
      name: r.name || '',
      openid: r.openid || '',
      wechat: !!r.openid,
      status: Number(r.status),
      status_text: Number(r.status) === 1 ? '正常' : '已禁用',
      res_total: Number(r.res_total),
      res_active: Number(r.res_active),
      created_at: r.created_at,
      last_login_at: r.last_login_at,
    })),
    total: Number(count.c),
    page,
    page_size: size,
    pages: Math.max(1, Math.ceil(Number(count.c) / size)),
  });
}));

app.post('/api/admin/users/update', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const id = int(req, 'id');
  const name = limit(stripTags(str(req, 'name')), 20);
  const phone = str(req, 'phone');
  if (id <= 0) biz('参数不正确');
  if (!name) biz('姓名不能为空');
  if (!isPhone(phone)) biz('请输入正确的 11 位手机号');

  const statusRaw = param(req, 'status', '');
  let status = null;
  if (statusRaw !== '' && statusRaw !== null && statusRaw !== undefined) {
    const n = parseInt(statusRaw, 10);
    if (n !== 0 && n !== 1) biz('状态值不正确');
    status = n;
  }
  const createdAt = normalizeDt(str(req, 'created_at'));

  const row = await db.one('SELECT * FROM `users` WHERE `id` = ? LIMIT 1', [id]);
  if (!row) biz('用户不存在', 404, null, 404);
  const dup = await db.one('SELECT `id` FROM `users` WHERE `phone` = ? AND `id` <> ? LIMIT 1', [phone, id]);
  if (dup) biz('该手机号已被其他用户使用，请核对后再试', 409, null, 409);

  await db.withTransaction(async (conn) => {
    const sets = ['`name` = ?', '`phone` = ?'];
    const args = [name, phone];
    if (status !== null) { sets.push('`status` = ?'); args.push(status); }
    if (createdAt) { sets.push('`created_at` = ?'); args.push(createdAt); }
    args.push(id);
    await conn.query('UPDATE `users` SET ' + sets.join(', ') + ' WHERE `id` = ?', args);
    await conn.query('UPDATE `reservations` SET `user_name` = ?, `phone` = ? WHERE `user_id` = ?', [name, phone, id]);
  });
  ok(res, { id, name, phone }, '用户信息已更新');
}));

app.post('/api/admin/users/status', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const id = int(req, 'id');
  const status = int(req, 'status', -1);
  if (id <= 0) biz('参数不正确');
  if (status !== 0 && status !== 1) biz('状态值不正确');
  const r = await db.query('UPDATE `users` SET `status` = ? WHERE `id` = ?', [status, id]);
  if (r.affectedRows < 1) biz('用户不存在或状态未变化', 404, null, 404);
  ok(res, { id, status }, status === 1 ? '用户已启用' : '用户已禁用');
}));

app.post('/api/admin/users/delete', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const id = int(req, 'id');
  if (id <= 0) biz('参数不正确');
  await db.withTransaction(async (conn) => {
    await conn.query('DELETE FROM `reservations` WHERE `user_id` = ?', [id]);
    const [r] = await conn.query('DELETE FROM `users` WHERE `id` = ?', [id]);
    if (r.affectedRows < 1) biz('用户不存在或已被删除', 404, null, 404);
  });
  ok(res, { id }, '用户及其预约记录已删除');
}));

app.post('/api/admin/announcement', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const content = limit(stripTags(String(param(req, 'content', ''))), 500).trim();
  await writeSetting('announcement', content);
  ok(res, { announcement: content }, '公告已保存');
}));

app.get('/api/admin/maintenance', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const now = nowCN();
  const rows = await db.query('SELECT * FROM `maintenance` ORDER BY `start_time` DESC LIMIT 200');
  ok(res, {
    list: rows.map((r) => ({
      id: Number(r.id),
      title: r.title,
      start_time: r.start_time,
      end_time: r.end_time,
      remark: r.remark,
      created_at: r.created_at,
      expired: r.end_time <= now,
    })),
  });
}));

app.post('/api/admin/maintenance', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const title = limit(stripTags(str(req, 'title', '系统维护')), 100) || '系统维护';
  const start = normalizeDt(str(req, 'start_time'));
  const end = normalizeDt(str(req, 'end_time'));
  const remark = limit(stripTags(str(req, 'remark')), 200);
  if (!start || !end) biz('维护开始 / 结束时间格式不正确');
  if (start >= end) biz('维护结束时间必须晚于开始时间');
  if (end <= nowCN()) biz('维护结束时间不能早于当前时间');

  const overlap = await db.one(
    'SELECT `id`,`title`,`start_time`,`end_time` FROM `maintenance` WHERE `start_time` < ? AND `end_time` > ? LIMIT 1',
    [end, start]
  );
  if (overlap) {
    biz('与已有维护时段重叠：' + overlap.start_time + ' ~ ' + overlap.end_time + '（' + overlap.title + '）');
  }
  const r = await db.query(
    'INSERT INTO `maintenance` (`title`,`start_time`,`end_time`,`remark`,`created_at`) VALUES (?,?,?,?,?)',
    [title, start, end, remark, nowCN()]
  );
  const affected = await db.one(
    'SELECT COUNT(*) AS c FROM `reservations` WHERE `status` = 1 AND `start_time` < ? AND `end_time` > ?',
    [end, start]
  );
  ok(res, { id: Number(r.insertId), affected_count: Number(affected.c) },
    Number(affected.c) > 0
      ? '维护时段已保存，注意：该时段已有 ' + affected.c + ' 条预约，请自行联系相关用户调整'
      : '维护时段已保存，该时段不可再被预约');
}));

app.post('/api/admin/maintenance/delete', auth.requireAdmin, wrap(async (req, res) => {
  await auth.loadAdmin(req);
  const id = int(req, 'id');
  if (id <= 0) biz('参数不正确');
  const r = await db.query('DELETE FROM `maintenance` WHERE `id` = ?', [id]);
  if (r.affectedRows < 1) biz('维护记录不存在', 404, null, 404);
  ok(res, { id }, '维护时段已删除');
}));

app.post('/api/admin/password', auth.requireAdmin, wrap(async (req, res) => {
  const admin = await auth.loadAdmin(req);
  const oldPwd = String(param(req, 'old_password', ''));
  const newPwd = String(param(req, 'new_password', ''));
  if (newPwd.length < 6) biz('新密码不能少于 6 位');
  const row = await db.one('SELECT `password` FROM `admins` WHERE `id` = ? LIMIT 1', [admin.id]);
  if (!row || !bcrypt.compareSync(oldPwd, row.password)) biz('原密码不正确');
  await db.query('UPDATE `admins` SET `password` = ? WHERE `id` = ?', [bcrypt.hashSync(newPwd, 10), admin.id]);
  ok(res, {}, '密码已修改，请重新登录');
}));

/** 导出 CSV（按当前筛选条件，含 UTF-8 BOM） */
app.get('/api/admin/export', auth.requireAdmin, res_export);
async function res_export(req, res) {
  try {
    await auth.loadAdmin(req);
    const f = buildResFilters(req);
    const rows = await db.query(
      'SELECT * FROM `reservations` WHERE ' + f.where + ' ORDER BY `start_time` DESC', f.args
    );
    const header = ['预约ID', '预约人', '手机号', '用途', '补充说明', '开始时间', '结束时间', '状态', '取消原因', '提交时间', '取消时间'];
    const lines = [header.map(csvCell).join(',')];
    rows.forEach((r) => {
      lines.push([
        r.id, displayName(r), r.phone, r.purpose, r.purpose_extra,
        r.start_time, r.end_time, Number(r.status) === 1 ? '已预约' : '已取消',
        r.cancel_reason, r.created_at, r.cancelled_at,
      ].map(csvCell).join(','));
    });
    const filename = '预约记录_' + nowCN().replace(/[-: ]/g, '') + '.csv';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="reservations.csv"; filename*=UTF-8\'\'' + encodeURIComponent(filename));
    res.send('\uFEFF' + lines.join('\r\n'));
  } catch (err) {
    const e = err instanceof BizError ? err : new BizError('服务器错误：' + err.message, 500);
    res.status(e.http).json({ code: e.code, msg: e.message, data: e.data });
  }
}

/* 404 与统一错误处理 */
app.use((req, res) => res.status(404).json({ code: 404, msg: '接口不存在：' + req.path, data: null }));
app.use((err, req, res, next) => {
  if (err instanceof BizError) {
    return res.status(err.http).json({ code: err.code, msg: err.message, data: err.data });
  }
  console.error('[server error]', err);
  res.status(500).json({ code: 500, msg: '服务器错误：' + err.message, data: null });
});

if (require.main === module) {
  app.listen(cfg.port, () => {
    console.log('录播预约小程序 API 已启动: http://localhost:' + cfg.port);
    console.log('微信登录:', cfg.wx.appId && cfg.wx.appSecret ? '正式模式' : '演示模式（未配置 AppID/Secret）');
  });
}

module.exports = app;

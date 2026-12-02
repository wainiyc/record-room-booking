'use strict';

const crypto = require('crypto');
const cfg = require('./config');
const db = require('./db');
const { BizError } = require('./utils');

function b64url(value) {
  return Buffer.from(value).toString('base64url');
}

/** 签发无状态 token（HMAC-SHA256），默认 30 天有效 */
function sign(payload, ttlSeconds = 30 * 86400) {
  const body = Object.assign({}, payload, {
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  });
  const data = b64url(JSON.stringify(body));
  const mac = crypto
    .createHmac('sha256', cfg.tokenSecret)
    .update(data)
    .digest('base64url');
  return data + '.' + mac;
}

function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const expected = crypto
    .createHmac('sha256', cfg.tokenSecret)
    .update(parts[0])
    .digest('base64url');
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (!payload || !payload.role || !payload.id || !payload.exp) return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

function readToken(req) {
  const h = req.headers.authorization || '';
  if (h.indexOf('Bearer ') === 0) return h.slice(7).trim();
  return '';
}

function requireRole(role) {
  return function (req, res, next) {
    const payload = verify(readToken(req));
    if (!payload || payload.role !== role) {
      return next(
        new BizError('登录状态已失效，请重新登录', 401, null, 401)
      );
    }
    req.auth = payload;
    next();
  };
}

const requireUser = requireRole('user');
const requireAdmin = requireRole('admin');

async function loadUser(req) {
  const user = await db.one('SELECT * FROM users WHERE id = ? LIMIT 1', [req.auth.id]);
  if (!user) throw new BizError('登录状态已失效，请重新登录', 401, null, 401);
  if (Number(user.status) !== 1) {
    throw new BizError('该账号已被管理员禁用，如有疑问请联系管理员', 403, null, 403);
  }
  return user;
}

async function loadAdmin(req) {
  const admin = await db.one(
    'SELECT id, username, created_at, last_login_at FROM admins WHERE id = ? LIMIT 1',
    [req.auth.id]
  );
  if (!admin) throw new BizError('管理员登录状态已失效，请重新登录', 401, null, 401);
  return admin;
}

module.exports = {
  sign,
  verify,
  requireUser,
  requireAdmin,
  loadUser,
  loadAdmin,
};

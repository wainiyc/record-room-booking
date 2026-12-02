'use strict';

/** 业务异常：会被 Express 错误中间件转成 {code,msg,data} */
class BizError extends Error {
  constructor(msg, code = 1, data = null, http = 200) {
    super(msg);
    this.code = code;
    this.data = data;
    this.http = http;
  }
}

/** 中国标准时间（UTC+8 固定偏移，无夏令时），返回 'YYYY-MM-DD HH:mm:ss' */
function nowCN() {
  return new Date(Date.now() + 8 * 3600 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');
}

/** 把 datetime-local / 日期 / ISO8601 统一成 'YYYY-MM-DD HH:mm:ss' */
function normalizeDt(value) {
  if (value === null || value === undefined) return null;
  let v = String(value).trim();
  if (v === '') return null;
  let m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/.exec(v);
  if (m) {
    v = m[1] + ' ' + m[2];
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    v += ' 00:00:00';
  } else {
    return null;
  }
  if (v.length === 16) v += ':00';
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(v.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return null;
  return v;
}

function stripTags(s) {
  return String(s || '').replace(/<[^>]*>/g, '');
}

function limit(s, n) {
  const arr = Array.from(String(s || ''));
  return arr.slice(0, n).join('');
}

function isPhone(v) {
  return /^1[3-9]\d{9}$/.test(String(v || '').trim());
}

function maskPhone(p) {
  const s = String(p || '');
  return s.length >= 7 ? s.slice(0, 3) + '****' + s.slice(-4) : s;
}

/** 姓名留空时的兜底显示 */
function displayName(row) {
  const name = String((row && row.user_name) || (row && row.name) || '').trim();
  if (name) return name;
  const phone = String((row && row.phone) || '');
  return phone ? '用户' + phone.slice(-4) : '微信用户';
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return '"' + s.replace(/"/g, '""') + '"';
}

module.exports = {
  BizError,
  nowCN,
  normalizeDt,
  stripTags,
  limit,
  isPhone,
  maskPhone,
  displayName,
  csvCell,
};

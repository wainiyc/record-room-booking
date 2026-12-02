'use strict';

function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

function localParts(d) {
  const date = d || new Date();
  return {
    y: date.getFullYear(),
    m: date.getMonth() + 1,
    d: date.getDate(),
    hh: date.getHours(),
    mm: date.getMinutes(),
    ss: date.getSeconds(),
  };
}

function todayStr() {
  const p = localParts();
  return p.y + '-' + pad(p.m) + '-' + pad(p.d);
}

function dateStr(d) {
  const p = localParts(d);
  return p.y + '-' + pad(p.m) + '-' + pad(p.d);
}

function addDays(dateText, n) {
  const parts = dateText.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}

function timeStr(d) {
  const p = localParts(d);
  return pad(p.hh) + ':' + pad(p.mm);
}

/** 日期 + 时间 → 'YYYY-MM-DD HH:mm:ss'（后端统一格式） */
function toSql(dateText, timeText) {
  const t = timeText || '00:00';
  return dateText + ' ' + t + (t.length === 5 ? ':00' : '');
}

function fromSql(sql) {
  const s = String(sql || '');
  return {
    date: s.slice(0, 10),
    time: s.slice(11, 16),
    full: s,
  };
}

/** 'YYYY-MM-DD HH:mm:ss' → 'MM月DD日 HH:mm' */
function short(sql) {
  const s = String(sql || '');
  const date = s.slice(0, 10);
  const time = s.slice(11, 16);
  if (!date) return '';
  const p = date.split('-');
  return Number(p[1]) + '月' + Number(p[2]) + '日 ' + time;
}

/** 完整时段显示：同日省略第二个日期，跨天显示完整 */
function range(startSql, endSql) {
  const a = fromSql(startSql);
  const b = fromSql(endSql);
  const sameDay = a.date === b.date;
  return short(startSql) + ' ~ ' + (sameDay ? b.time : short(endSql));
}

function weekdayCn(dateText) {
  const names = ['日', '一', '二', '三', '四', '五', '六'];
  const p = dateText.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return '周' + names[d.getDay()];
}

/** 默认预约时段：下一个整点起 1 小时 */
function defaultBooking() {
  const now = new Date();
  const begin = new Date(now.getTime() + 60 * 60 * 1000);
  begin.setMinutes(0, 0, 0);
  const end = new Date(begin.getTime() + 60 * 60 * 1000);
  return {
    startDate: dateStr(begin),
    startTime: timeStr(begin),
    endDate: dateStr(end),
    endTime: timeStr(end),
  };
}

module.exports = {
  pad,
  todayStr,
  dateStr,
  addDays,
  timeStr,
  toSql,
  fromSql,
  short,
  range,
  weekdayCn,
  defaultBooking,
};

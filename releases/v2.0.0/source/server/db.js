'use strict';

const mysql = require('mysql2/promise');
const cfg = require('./config');

const pool = mysql.createPool({
  host: cfg.db.host,
  port: cfg.db.port,
  user: cfg.db.user,
  password: cfg.db.password,
  database: cfg.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: '+08:00',
  dateStrings: true,
});

/** 普通查询，返回行数组 */
async function query(sql, args = []) {
  const [rows] = await pool.query(sql, args);
  return rows;
}

/** 查询单行 */
async function one(sql, args = []) {
  const rows = await query(sql, args);
  return rows.length ? rows[0] : null;
}

/**
 * 事务包装：回调内抛异常自动回滚。
 * 回调收到一个 mysql2 PoolConnection，用 conn.query / conn.execute。
 */
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (_) {
      /* ignore rollback failure */
    }
    throw err;
  } finally {
    conn.release();
  }
}

async function ping() {
  const rows = await query('SELECT VERSION() AS version');
  return rows[0] ? rows[0].version : 'unknown';
}

module.exports = { pool, query, one, withTransaction, ping };

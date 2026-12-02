'use strict';

require('dotenv').config();

function env(key, fallback) {
  const v = process.env[key];
  return v === undefined || v === '' ? fallback : v;
}

module.exports = {
  port: parseInt(env('PORT', '3000'), 10),
  siteName: env('SITE_NAME', '录播教室预约管理系统'),
  tokenSecret: env('TOKEN_SECRET', 'record-room-dev-secret-change-me'),
  db: {
    host: env('DB_HOST', '127.0.0.1'),
    port: parseInt(env('DB_PORT', '3306'), 10),
    user: env('DB_USER', ''),
    password: env('DB_PASS', ''),
    database: env('DB_NAME', ''),
  },
  wx: {
    appId: env('WX_APPID', ''),
    appSecret: env('WX_SECRET', ''),
  },
  admin: {
    username: env('ADMIN_USER', 'admin'),
    password: env('ADMIN_PASS', 'admin123'),
  },
};

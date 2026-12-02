'use strict';

/**
 * 幂等数据库初始化 / 升级
 *  - 空库：创建全部 5 张表、默认管理员、默认配置
 *  - 已存在老版 PHP 库：只补齐微信登录所需的 openid 字段、放宽 phone 约束，
 *    以及 v1.7 的 admin_* 字段；不删改任何已有数据
 * 可重复执行，不会重置管理员密码或清空预约记录。
 */

const bcrypt = require('bcryptjs');
const cfg = require('./config');
const db = require('./db');
const { nowCN } = require('./utils');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS \`users\` (
    \`id\` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '用户ID',
    \`openid\` varchar(64) DEFAULT NULL COMMENT '微信openid（小程序登录身份）',
    \`phone\` varchar(20) DEFAULT NULL COMMENT '手机号（联系方式；网页版兼作登录账号）',
    \`name\` varchar(50) NOT NULL DEFAULT '' COMMENT '姓名',
    \`status\` tinyint(1) NOT NULL DEFAULT '1' COMMENT '状态：1=正常，0=禁用',
    \`created_at\` datetime NOT NULL COMMENT '注册时间',
    \`last_login_at\` datetime DEFAULT NULL COMMENT '最后登录时间',
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uniq_openid\` (\`openid\`),
    UNIQUE KEY \`uniq_phone\` (\`phone\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='用户表（网页版+小程序共用）'`,

  `CREATE TABLE IF NOT EXISTS \`admins\` (
    \`id\` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '管理员ID',
    \`username\` varchar(50) NOT NULL COMMENT '登录账号',
    \`password\` varchar(255) NOT NULL COMMENT '密码（bcrypt）',
    \`created_at\` datetime NOT NULL COMMENT '创建时间',
    \`last_login_at\` datetime DEFAULT NULL COMMENT '最后登录时间',
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uniq_username\` (\`username\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='管理员表'`,

  `CREATE TABLE IF NOT EXISTS \`reservations\` (
    \`id\` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '预约ID',
    \`user_id\` int(10) unsigned NOT NULL COMMENT '预约人ID',
    \`user_name\` varchar(50) NOT NULL DEFAULT '' COMMENT '预约人姓名（快照）',
    \`phone\` varchar(20) NOT NULL DEFAULT '' COMMENT '预约人手机号（快照）',
    \`purpose\` varchar(20) NOT NULL DEFAULT '' COMMENT '用途：录课/开会/教研/其他',
    \`purpose_extra\` varchar(255) NOT NULL DEFAULT '' COMMENT '用途补充说明',
    \`start_time\` datetime NOT NULL COMMENT '开始时间',
    \`end_time\` datetime NOT NULL COMMENT '结束时间（可跨天）',
    \`status\` tinyint(1) NOT NULL DEFAULT '1' COMMENT '状态：1=已预约，0=已取消',
    \`cancel_reason\` varchar(255) NOT NULL DEFAULT '' COMMENT '取消原因',
    \`created_at\` datetime NOT NULL COMMENT '提交时间',
    \`cancelled_at\` datetime DEFAULT NULL COMMENT '取消时间',
    \`admin_modified\` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否被管理员修改过',
    \`admin_modified_at\` datetime DEFAULT NULL COMMENT '管理员修改时间',
    \`admin_modified_by\` varchar(50) NOT NULL DEFAULT '' COMMENT '修改人（管理员账号）',
    \`admin_note\` varchar(255) NOT NULL DEFAULT '' COMMENT '管理员修改说明',
    PRIMARY KEY (\`id\`),
    KEY \`idx_user\` (\`user_id\`),
    KEY \`idx_status_start\` (\`status\`,\`start_time\`),
    KEY \`idx_status_end\` (\`status\`,\`end_time\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='预约记录表'`,

  `CREATE TABLE IF NOT EXISTS \`maintenance\` (
    \`id\` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '维护ID',
    \`title\` varchar(100) NOT NULL DEFAULT '系统维护' COMMENT '维护标题',
    \`start_time\` datetime NOT NULL COMMENT '开始时间',
    \`end_time\` datetime NOT NULL COMMENT '结束时间',
    \`remark\` varchar(255) NOT NULL DEFAULT '' COMMENT '说明',
    \`created_at\` datetime NOT NULL COMMENT '创建时间',
    PRIMARY KEY (\`id\`),
    KEY \`idx_time\` (\`start_time\`,\`end_time\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='维护时段表'`,

  `CREATE TABLE IF NOT EXISTS \`settings\` (
    \`skey\` varchar(50) NOT NULL COMMENT '配置键',
    \`svalue\` text COMMENT '配置值',
    \`updated_at\` datetime DEFAULT NULL COMMENT '更新时间',
    PRIMARY KEY (\`skey\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='系统配置表'`,
];

async function columns(table) {
  const rows = await db.query('SHOW COLUMNS FROM `' + table + '`');
  const map = {};
  rows.forEach((r) => {
    map[r.Field] = r;
  });
  return map;
}

async function ensureUsersTable() {
  const cols = await columns('users');
  if (!cols.openid) {
    await db.query(
      "ALTER TABLE `users` ADD COLUMN `openid` varchar(64) DEFAULT NULL COMMENT '微信openid' AFTER `id`"
    );
    console.log('  + users.openid 已添加');
  }
  const idx = await db.query('SHOW INDEX FROM `users`');
  const hasOpenidIdx = idx.some((r) => r.Key_name === 'uniq_openid');
  if (!hasOpenidIdx) {
    await db.query('ALTER TABLE `users` ADD UNIQUE KEY `uniq_openid` (`openid`)');
    console.log('  + users.uniq_openid 索引已添加');
  }
  // 微信用户首次登录时还没有手机号，phone 必须允许 NULL
  const after = await columns('users');
  if (after.phone && after.phone.Null === 'NO') {
    await db.query(
      "ALTER TABLE `users` MODIFY COLUMN `phone` varchar(20) DEFAULT NULL COMMENT '手机号（联系方式）'"
    );
    console.log('  + users.phone 已放宽为可空（支持微信登录后补填）');
  }
}

async function ensureReservationColumns() {
  const cols = await columns('reservations');
  const adds = {
    admin_modified: "ADD COLUMN `admin_modified` tinyint(1) NOT NULL DEFAULT 0",
    admin_modified_at: 'ADD COLUMN `admin_modified_at` datetime DEFAULT NULL',
    admin_modified_by: "ADD COLUMN `admin_modified_by` varchar(50) NOT NULL DEFAULT ''",
    admin_note: "ADD COLUMN `admin_note` varchar(255) NOT NULL DEFAULT ''",
  };
  const missing = Object.keys(adds).filter((k) => !cols[k]);
  if (missing.length) {
    await db.query('ALTER TABLE `reservations` ' + missing.map((k) => adds[k]).join(', '));
    console.log('  + reservations 补齐字段: ' + missing.join(', '));
  }
}

async function run() {
  console.log('目标数据库:', cfg.db.host + ':' + cfg.db.port + '/' + cfg.db.database);
  const version = await db.ping();
  console.log('连接成功，MySQL', version);

  console.log('创建数据表...');
  for (const sql of SCHEMA) await db.query(sql);
  console.log('  5 张表就绪');

  console.log('检查结构升级...');
  await ensureUsersTable();
  await ensureReservationColumns();

  const now = nowCN();
  const hash = bcrypt.hashSync(cfg.admin.password, 10);
  await db.query(
    'INSERT IGNORE INTO `admins` (`username`,`password`,`created_at`) VALUES (?,?,?)',
    [cfg.admin.username, hash, now]
  );
  console.log('管理员账号就绪（已存在则不覆盖密码）:', cfg.admin.username);

  const defaults = [
    ['site_name', cfg.siteName],
    ['announcement', '欢迎使用录播教室预约系统，请至少提前 1 天预约。'],
    ['schema_version', '3'],
  ];
  for (const [k, v] of defaults) {
    await db.query(
      'INSERT IGNORE INTO `settings` (`skey`,`svalue`,`updated_at`) VALUES (?,?,?)',
      [k, v, now]
    );
  }
  console.log('默认配置就绪');

  for (const t of ['users', 'admins', 'reservations', 'maintenance', 'settings']) {
    const r = await db.one('SELECT COUNT(*) AS c FROM `' + t + '`');
    console.log('  ' + t + ': ' + r.c + ' 条');
  }
  console.log('迁移完成。');
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('迁移失败:', err.message);
    process.exit(1);
  });

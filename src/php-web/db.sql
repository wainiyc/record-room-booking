-- ============================================================
-- 录播教室预约管理系统 · 数据库结构
-- 适用：MySQL 5.7 / 8.0，字符集 utf8mb4
-- 说明：安装程序（api/install.php）已内置本文件中的建表语句，
--       正常安装无需手动执行；如需手工导入，请在宝塔 phpMyAdmin 中执行本文件。
-- ============================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------
-- 普通用户表（手机号免密登录）
-- ----------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '用户ID',
  `phone` varchar(20) NOT NULL COMMENT '手机号（登录账号）',
  `name` varchar(50) NOT NULL DEFAULT '' COMMENT '姓名',
  `status` tinyint(1) NOT NULL DEFAULT '1' COMMENT '状态：1=正常，0=禁用',
  `created_at` datetime NOT NULL COMMENT '注册时间',
  `last_login_at` datetime DEFAULT NULL COMMENT '最后登录时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_phone` (`phone`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='普通用户表';

-- ----------------------------
-- 管理员表
-- ----------------------------
CREATE TABLE IF NOT EXISTS `admins` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '管理员ID',
  `username` varchar(50) NOT NULL COMMENT '登录账号',
  `password` varchar(255) NOT NULL COMMENT '密码（password_hash 加密）',
  `created_at` datetime NOT NULL COMMENT '创建时间',
  `last_login_at` datetime DEFAULT NULL COMMENT '最后登录时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='管理员表';

-- ----------------------------
-- 预约记录表
-- status=1 已预约（有效），status=0 已取消
-- ----------------------------
CREATE TABLE IF NOT EXISTS `reservations` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '预约ID',
  `user_id` int(10) unsigned NOT NULL COMMENT '预约人ID',
  `user_name` varchar(50) NOT NULL DEFAULT '' COMMENT '预约人姓名（快照）',
  `phone` varchar(20) NOT NULL DEFAULT '' COMMENT '预约人手机号（快照）',
  `purpose` varchar(20) NOT NULL DEFAULT '' COMMENT '用途：录课/开会/教研/其他',
  `purpose_extra` varchar(255) NOT NULL DEFAULT '' COMMENT '用途补充说明',
  `start_time` datetime NOT NULL COMMENT '开始时间',
  `end_time` datetime NOT NULL COMMENT '结束时间（可跨天）',
  `status` tinyint(1) NOT NULL DEFAULT '1' COMMENT '状态：1=已预约，0=已取消',
  `cancel_reason` varchar(255) NOT NULL DEFAULT '' COMMENT '取消原因',
  `created_at` datetime NOT NULL COMMENT '提交时间',
  `cancelled_at` datetime DEFAULT NULL COMMENT '取消时间',
  `admin_modified` tinyint(1) NOT NULL DEFAULT '0' COMMENT '是否被管理员修改过：1=是',
  `admin_modified_at` datetime DEFAULT NULL COMMENT '管理员修改时间',
  `admin_modified_by` varchar(50) NOT NULL DEFAULT '' COMMENT '修改人（管理员账号）',
  `admin_note` varchar(255) NOT NULL DEFAULT '' COMMENT '管理员修改说明',
  PRIMARY KEY (`id`),
  KEY `idx_user` (`user_id`),
  KEY `idx_status_start` (`status`,`start_time`),
  KEY `idx_status_end` (`status`,`end_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='预约记录表';

-- ----------------------------
-- 维护时段表（维护期内不可预约，日历标红）
-- ----------------------------
CREATE TABLE IF NOT EXISTS `maintenance` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '维护ID',
  `title` varchar(100) NOT NULL DEFAULT '系统维护' COMMENT '维护标题',
  `start_time` datetime NOT NULL COMMENT '开始时间',
  `end_time` datetime NOT NULL COMMENT '结束时间',
  `remark` varchar(255) NOT NULL DEFAULT '' COMMENT '说明',
  `created_at` datetime NOT NULL COMMENT '创建时间',
  PRIMARY KEY (`id`),
  KEY `idx_time` (`start_time`,`end_time`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='维护时段表';

-- ----------------------------
-- 系统配置表（公告、站点名称等）
-- ----------------------------
CREATE TABLE IF NOT EXISTS `settings` (
  `skey` varchar(50) NOT NULL COMMENT '配置键',
  `svalue` text COMMENT '配置值',
  `updated_at` datetime DEFAULT NULL COMMENT '更新时间',
  PRIMARY KEY (`skey`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='系统配置表';

-- ----------------------------
-- 默认配置
-- ----------------------------
INSERT IGNORE INTO `settings` (`skey`, `svalue`, `updated_at`) VALUES
('site_name', '录播教室预约管理系统', NOW()),
('announcement', '', NOW()),
('schema_version', '2', NOW());

SET FOREIGN_KEY_CHECKS = 1;

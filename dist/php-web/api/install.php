<?php
/**
 * api/install.php —— 初始化安装核心逻辑（前端 install.php 通过 AJAX 分步调用）
 * ------------------------------------------------------------------
 * 请求：POST JSON
 *   step=1 连接数据库
 *   step=2 创建数据表
 *   step=3 写入管理员账号
 *   step=4 写入基础配置（生成根目录 config.php + settings 默认值）
 *   step=5 生成 install.lock
 * 每次调用都需要携带完整表单参数，安装过程中不依赖 config.php。
 * ------------------------------------------------------------------
 */

require_once __DIR__ . '/config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_err('请使用 POST 方式提交安装请求', 405, 405);
}

if (is_file(APP_ROOT . '/install.lock')) {
    json_err('系统已安装完成。如需重新安装，请先删除网站根目录下的 install.lock 文件', 409, 409);
}

$step = (int) input('step', 0);
if ($step < 1 || $step > 5) {
    json_err('安装步骤参数不正确');
}

/* ---------------- 表单参数 ---------------- */
$siteName  = trim((string) input('site_name', '录播教室预约管理系统'));
$dbHost    = trim((string) input('db_host', 'localhost'));
$dbPort    = (int) input('db_port', 3306);
$dbName    = trim((string) input('db_name', ''));
$dbUser    = trim((string) input('db_user', ''));
$dbPass    = (string) input('db_pass', '');
$adminUser = trim((string) input('admin_user', 'admin'));
$adminPass = (string) input('admin_pass', 'admin123');

if ($siteName === '') {
    $siteName = '录播教室预约管理系统';
}
$siteNameLen = function_exists('mb_strlen') ? mb_strlen($siteName, 'UTF-8') : strlen($siteName);
if ($siteNameLen > 50) {
    json_err('网站名称过长（最多 50 个字）');
}
if ($dbHost === '' || $dbUser === '' || $dbName === '') {
    json_err('数据库地址、数据库名、数据库用户名不能为空');
}
if ($dbPort < 1 || $dbPort > 65535) {
    json_err('数据库端口不正确');
}
if (!preg_match('/^[0-9A-Za-z_\-]+$/', $dbName)) {
    json_err('数据库名只能包含字母、数字、下划线和短横线');
}
if (strlen($adminUser) < 3 || strlen($adminUser) > 50) {
    json_err('管理员账号长度需为 3-50 位');
}
if (strlen($adminPass) < 6) {
    json_err('管理员密码不能少于 6 位');
}

$cfg = array(
    'host' => $dbHost,
    'port' => $dbPort,
    'name' => $dbName,
    'user' => $dbUser,
    'pass' => $dbPass,
);

/* ---------------- 统一连接（每个步骤都重新连接，避免安装中途配置不存在） ---------------- */
try {
    $pdo = db_connect($cfg);
} catch (PDOException $ex) {
    json_err('连接数据库失败：' . $ex->getMessage() . '（请先确认已在宝塔面板中创建该数据库）');
}

/* =========================================================
 * 步骤 1：连接数据库
 * ======================================================= */
if ($step === 1) {
    try {
        $row = $pdo->query('SELECT VERSION() AS v')->fetch();
        $ver = isset($row['v']) ? $row['v'] : '未知';
    } catch (Exception $ex) {
        $ver = '未知';
    }
    json_ok(array(
        'step'   => 1,
        'label'  => '连接数据库',
        'detail' => '连接成功，MySQL 版本 ' . $ver,
    ));
}

/* =========================================================
 * 步骤 2：创建数据表
 * ======================================================= */
if ($step === 2) {
    $count = 0;
    try {
        $count = install_run_schema($pdo);
    } catch (PDOException $ex) {
        json_err('创建数据表失败：' . $ex->getMessage());
    }
    json_ok(array(
        'step'   => 2,
        'label'  => '创建数据表',
        'detail' => '执行 ' . $count . ' 条建表语句成功（users / admins / reservations / maintenance / settings）',
    ));
}

/* =========================================================
 * 步骤 3：写入管理员账号
 * ======================================================= */
if ($step === 3) {
    try {
        $check = $pdo->prepare('SELECT id FROM admins WHERE username = ? LIMIT 1');
        $check->execute(array($adminUser));
        $exists = $check->fetch();
        $hash   = password_hash($adminPass, PASSWORD_DEFAULT);
        if ($exists) {
            $stmt = $pdo->prepare('UPDATE admins SET password = ? WHERE username = ?');
            $stmt->execute(array($hash, $adminUser));
            $detail = '管理员账号已存在，密码已重置';
        } else {
            $stmt = $pdo->prepare('INSERT INTO admins (username, password, created_at) VALUES (?, ?, NOW())');
            $stmt->execute(array($adminUser, $hash));
            $detail = '管理员账号已创建';
        }
    } catch (PDOException $ex) {
        json_err('写入管理员账号失败：' . $ex->getMessage());
    }
    json_ok(array(
        'step'   => 3,
        'label'  => '写入管理员账号',
        'detail' => $detail . '：' . $adminUser . '（密码已使用 password_hash 加密）',
    ));
}

/* =========================================================
 * 步骤 4：写入基础配置（生成 config.php）
 * ======================================================= */
if ($step === 4) {
    $config = array(
        'site_name'    => $siteName,
        'db_host'      => $dbHost,
        'db_port'      => $dbPort,
        'db_name'      => $dbName,
        'db_user'      => $dbUser,
        'db_pass'      => $dbPass,
        'installed_at' => date('Y-m-d H:i:s'),
        'app_key'      => install_random_key(),
    );

    $content = "<?php\n"
        . "// 本文件由安装程序自动生成，请勿手动修改（修改错误将导致系统无法访问）\n"
        . "// 生成时间：" . date('Y-m-d H:i:s') . "\n"
        . "return " . var_export($config, true) . ";\n";

    $bytes = @file_put_contents(APP_ROOT . '/config.php', $content);
    if ($bytes === false) {
        json_err('配置文件写入失败：请确认网站根目录（' . APP_ROOT . '）具有写入权限，宝塔面板可在“文件”中右键设置权限为 755、所有者 www');
    }
    @chmod(APP_ROOT . '/config.php', 0644);

    try {
        $stmt = $pdo->prepare('INSERT INTO settings (skey, svalue, updated_at) VALUES (?, ?, NOW())
                               ON DUPLICATE KEY UPDATE svalue = VALUES(svalue), updated_at = NOW()');
        $stmt->execute(array('site_name', $siteName));

        $init = $pdo->prepare('INSERT IGNORE INTO settings (skey, svalue, updated_at) VALUES (?, ?, NOW())');
        $init->execute(array('announcement', '欢迎使用录播教室预约管理系统，请至少提前 1 天预约。'));
        $init->execute(array('schema_version', '2'));
    } catch (PDOException $ex) {
        json_err('写入基础配置失败：' . $ex->getMessage());
    }

    json_ok(array(
        'step'   => 4,
        'label'  => '写入基础配置',
        'detail' => '已生成 ' . APP_ROOT . DIRECTORY_SEPARATOR . 'config.php，站点名称：' . $siteName,
    ));
}

/* =========================================================
 * 步骤 5：生成 install.lock
 * ======================================================= */
if ($step === 5) {
    if (!is_file(APP_ROOT . '/config.php')) {
        json_err('未检测到 config.php，请先完成“写入基础配置”步骤');
    }
    $lock = "install_time=" . date('Y-m-d H:i:s') . "\nsite_name=" . $siteName . "\n";
    $bytes = @file_put_contents(APP_ROOT . '/install.lock', $lock);
    if ($bytes === false) {
        json_err('install.lock 生成失败，请检查网站根目录写入权限');
    }
    json_ok(array(
        'step'   => 5,
        'label'  => '生成 install.lock',
        'detail' => '安装锁已生成，系统安装完成',
    ));
}

json_err('未知的安装步骤');

/* =========================================================
 * 辅助函数
 * ======================================================= */

/**
 * 执行内置建表语句，返回成功执行的语句数量
 */
function install_run_schema(PDO $pdo)
{
    $sql = install_schema_sql();

    $lines = preg_split('/\r\n|\n|\r/', $sql);
    $clean = array();
    foreach ($lines as $line) {
        $trim = trim($line);
        if ($trim === '' || strpos($trim, '--') === 0 || strpos($trim, '#') === 0) {
            continue;
        }
        $clean[] = $line;
    }
    $sql = implode("\n", $clean);

    $count = 0;
    foreach (explode(';', $sql) as $statement) {
        $statement = trim($statement);
        if ($statement === '') {
            continue;
        }
        $pdo->exec($statement);
        $count++;
    }
    return $count;
}

/**
 * 内置建表语句（与 db.sql 保持一致）
 */
function install_schema_sql()
{
    return <<<'SQL'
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

CREATE TABLE IF NOT EXISTS `admins` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT '管理员ID',
  `username` varchar(50) NOT NULL COMMENT '登录账号',
  `password` varchar(255) NOT NULL COMMENT '密码（password_hash 加密）',
  `created_at` datetime NOT NULL COMMENT '创建时间',
  `last_login_at` datetime DEFAULT NULL COMMENT '最后登录时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='管理员表';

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

CREATE TABLE IF NOT EXISTS `settings` (
  `skey` varchar(50) NOT NULL COMMENT '配置键',
  `svalue` text COMMENT '配置值',
  `updated_at` datetime DEFAULT NULL COMMENT '更新时间',
  PRIMARY KEY (`skey`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='系统配置表';
SQL;
}

/**
 * 生成随机 app_key
 */
function install_random_key()
{
    if (function_exists('random_bytes')) {
        try {
            return bin2hex(random_bytes(16));
        } catch (Exception $ex) {
            // 忽略，走下面的降级方案
        }
    }
    return md5(uniqid((string) mt_rand(), true));
}

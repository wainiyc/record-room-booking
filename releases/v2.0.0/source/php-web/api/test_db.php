<?php
/**
 * api/test_db.php —— 测试数据库连接接口（安装界面“测试连接”按钮调用）
 * ------------------------------------------------------------------
 * 请求：POST JSON { db_host, db_port, db_name, db_user, db_pass }
 * 返回：{ code:0, data:{ version, db_exists, table_count } }
 * ------------------------------------------------------------------
 */

require_once __DIR__ . '/config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_err('请使用 POST 方式提交测试请求', 405, 405);
}

$dbHost = trim((string) input('db_host', 'localhost'));
$dbPort = (int) input('db_port', 3306);
$dbName = trim((string) input('db_name', ''));
$dbUser = trim((string) input('db_user', ''));
$dbPass = (string) input('db_pass', '');

if ($dbHost === '' || $dbUser === '' || $dbName === '') {
    json_err('请先填写完整的数据库地址、数据库名和用户名');
}
if ($dbPort < 1 || $dbPort > 65535) {
    json_err('数据库端口不正确，通常为 3306');
}
if (!preg_match('/^[0-9A-Za-z_\-]+$/', $dbName)) {
    json_err('数据库名只能包含字母、数字、下划线和短横线');
}

try {
    // 先连接 MySQL 服务（不带库名），便于区分“账号错误”和“库不存在”
    $dsn = 'mysql:host=' . $dbHost . ';port=' . $dbPort . ';charset=utf8mb4';
    $pdo = new PDO($dsn, $dbUser, $dbPass, array(
        PDO::ATTR_ERRMODE          => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_TIMEOUT          => 8,
        PDO::ATTR_EMULATE_PREPARES => false,
    ));
} catch (PDOException $ex) {
    json_err('连接失败：' . $ex->getMessage() . '（请核对地址、端口、用户名与密码）');
}

try {
    $row     = $pdo->query('SELECT VERSION() AS v')->fetch();
    $version = isset($row['v']) ? $row['v'] : '未知';

    $stmt = $pdo->prepare('SELECT SCHEMA_NAME AS n FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = ? LIMIT 1');
    $stmt->execute(array($dbName));
    $exists = $stmt->fetch();

    if (!$exists) {
        json_err('数据库服务连接成功（MySQL ' . $version . '），但数据库「' . $dbName . '」不存在，请先在宝塔面板的“数据库”中创建（字符集选择 utf8mb4）');
    }

    $tables = $pdo->prepare('SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = ?');
    $tables->execute(array($dbName));
    $trow  = $tables->fetch();
    $count = isset($trow['c']) ? (int) $trow['c'] : 0;

    json_ok(array(
        'version'     => $version,
        'db_exists'   => true,
        'table_count' => $count,
        'message'     => '连接成功！MySQL 版本 ' . $version . '，数据库「' . $dbName . '」已存在，当前有 ' . $count . ' 张表。',
    ), '连接成功');
} catch (PDOException $ex) {
    json_err('数据库读取失败：' . $ex->getMessage());
}

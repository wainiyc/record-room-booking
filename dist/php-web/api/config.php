<?php
/**
 * api/config.php —— 公共配置与函数库
 * ------------------------------------------------------------------
 * 1. 动态读取网站根目录下由安装程序生成的 config.php（数据库信息 / 站点名称）
 * 2. 提供 PDO 连接、JSON 输出、参数读取、登录鉴权、脱敏等公共函数
 * 3. 所有接口与页面均通过 require_once 引入本文件
 * ------------------------------------------------------------------
 */

date_default_timezone_set('Asia/Shanghai');

if (!defined('APP_ROOT')) {
    define('APP_ROOT', dirname(__DIR__));
}

if (session_status() === PHP_SESSION_NONE) {
    @session_start();
}

/**
 * 是否允许查看他人预约的完整信息（姓名 / 手机号 / 用途 / 补充说明）
 * true  = 完整显示（当前需求：可查看他人预约的所有信息）
 * false = 脱敏显示（张* / 138****1234）
 */
if (!defined('SHOW_FULL_INFO')) {
    define('SHOW_FULL_INFO', true);
}

/* =========================================================
 * 一、读取根目录配置文件
 * ======================================================= */

$GLOBALS['APP_CONFIG'] = array();
$__appConfigFile = APP_ROOT . '/config.php';
if (is_file($__appConfigFile)) {
    $__appConfig = require $__appConfigFile;
    if (is_array($__appConfig)) {
        $GLOBALS['APP_CONFIG'] = $__appConfig;
    }
}
unset($__appConfigFile, $__appConfig);

/**
 * 读取根目录 config.php 中的配置项
 */
function site_config($key, $default = null)
{
    return array_key_exists($key, $GLOBALS['APP_CONFIG']) ? $GLOBALS['APP_CONFIG'][$key] : $default;
}

/**
 * 系统是否已完成安装
 */
function is_installed()
{
    return is_file(APP_ROOT . '/install.lock');
}

/* =========================================================
 * 二、数据库（PDO 预处理）
 * ======================================================= */

function db_config()
{
    return array(
        'host' => (string) site_config('db_host', 'localhost'),
        'port' => (int) site_config('db_port', 3306),
        'name' => (string) site_config('db_name', ''),
        'user' => (string) site_config('db_user', ''),
        'pass' => (string) site_config('db_pass', ''),
    );
}

/**
 * 建立一个新的 PDO 连接（安装、测试连接时会传入自定义配置）
 *
 * @param array|null $cfg host / port / name / user / pass
 * @return PDO
 */
function db_connect($cfg = null)
{
    if ($cfg === null) {
        $cfg = db_config();
    }
    $host = isset($cfg['host']) ? $cfg['host'] : 'localhost';
    $port = isset($cfg['port']) ? (int) $cfg['port'] : 3306;
    $name = isset($cfg['name']) ? (string) $cfg['name'] : '';
    $user = isset($cfg['user']) ? (string) $cfg['user'] : '';
    $pass = isset($cfg['pass']) ? (string) $cfg['pass'] : '';

    $dsn = 'mysql:host=' . $host . ';port=' . $port . ';charset=utf8mb4';
    if ($name !== '') {
        $dsn .= ';dbname=' . $name;
    }

    return new PDO($dsn, $user, $pass, array(
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
        PDO::ATTR_TIMEOUT            => 10,
    ));
}

/**
 * 全局唯一 PDO 连接（懒加载）
 *
 * @return PDO
 */
function db()
{
    static $pdo = null;
    if ($pdo === null) {
        $pdo = db_connect();
    }
    return $pdo;
}

/* =========================================================
 * 三、输出 / 参数 / 工具函数
 * ======================================================= */

function json_out($data, $httpCode = 200)
{
    if (!headers_sent()) {
        http_response_code($httpCode);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function json_ok($data = array(), $msg = 'ok')
{
    json_out(array('code' => 0, 'msg' => $msg, 'data' => $data));
}

function json_err($msg, $code = 1, $httpCode = 200)
{
    json_out(array('code' => $code, 'msg' => $msg, 'data' => null), $httpCode);
}

/**
 * 带业务数据的错误返回（如预约冲突时返回冲突日程，供前端直接查看）
 */
function json_err_data($msg, $code, $data, $httpCode = 200)
{
    json_out(array('code' => $code, 'msg' => $msg, 'data' => $data), $httpCode);
}

/**
 * 读取请求参数（兼容 application/json 与普通表单）
 */
function input($key, $default = null)
{
    static $body = null;
    if ($body === null) {
        $body = array();
        $raw  = file_get_contents('php://input');
        if (is_string($raw) && $raw !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                $body = $decoded;
            }
        }
        if (!empty($_POST)) {
            $body = array_merge($body, $_POST);
        }
    }
    if (array_key_exists($key, $body)) {
        return $body[$key];
    }
    if (isset($_GET[$key])) {
        return $_GET[$key];
    }
    return $default;
}

/**
 * 同时兼容 GET / POST 的查询参数（导出 CSV 等 GET 场景使用）
 */
function param($key, $default = null)
{
    if (isset($_GET[$key]) && $_GET[$key] !== '') {
        return $_GET[$key];
    }
    $v = input($key, null);
    return $v === null ? $default : $v;
}

function e($value)
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

function redirect($url)
{
    if (!headers_sent()) {
        header('Location: ' . $url);
    }
    exit;
}

/**
 * 把 datetime-local / 日期 / 时间戳统一成 'Y-m-d H:i:s'
 *
 * @return string|null 无法解析时返回 null
 */
function normalize_dt($value)
{
    if ($value === null) {
        return null;
    }
    $value = trim((string) $value);
    if ($value === '') {
        return null;
    }

    // 兼容 datetime-local（2026-11-20T14:30）与 FullCalendar 的 ISO8601（2026-11-20T14:30:00+08:00）
    if (preg_match('/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/', $value, $m)) {
        $value = $m[1] . ' ' . $m[2];
    } elseif (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        $value = $value . ' 00:00:00';
    } else {
        return null;
    }

    if (strlen($value) === 16) {
        $value .= ':00';
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $value)) {
        return null;
    }

    $ts = strtotime($value);
    if ($ts === false) {
        return null;
    }
    return date('Y-m-d H:i:s', $ts);
}

function mask_phone($phone)
{
    $phone = (string) $phone;
    if (strlen($phone) >= 7) {
        return substr($phone, 0, 3) . '****' . substr($phone, -4);
    }
    return $phone;
}

function mask_name($name)
{
    $name = trim((string) $name);
    if ($name === '') {
        return '匿名';
    }
    $len = function_exists('mb_strlen') ? mb_strlen($name, 'UTF-8') : strlen($name);
    if ($len <= 1) {
        return $name . '*';
    }
    $first = function_exists('mb_substr') ? mb_substr($name, 0, 1, 'UTF-8') : substr($name, 0, 1);
    return $first . str_repeat('*', max(1, $len - 1));
}

/**
 * 按字符截断（mbstring 缺失时降级为按字节截断，避免致命错误）
 */
function str_limit($value, $length)
{
    $value = (string) $value;
    if (function_exists('mb_substr')) {
        return mb_substr($value, 0, (int) $length, 'UTF-8');
    }
    return substr($value, 0, (int) $length);
}

/**
 * 读取 settings 表配置（带缓存）
 */
function setting($key, $default = '')
{
    static $all = null;
    if ($all === null) {
        $all = array();
        try {
            $rows = db()->query('SELECT skey, svalue FROM settings')->fetchAll();
            foreach ($rows as $row) {
                $all[$row['skey']] = $row['svalue'];
            }
        } catch (Throwable $e) {
            $all = array();
        }
    }
    return array_key_exists($key, $all) ? $all[$key] : $default;
}

function write_setting($key, $value)
{
    $sql = 'INSERT INTO settings (skey, svalue, updated_at) VALUES (?, ?, NOW())
            ON DUPLICATE KEY UPDATE svalue = VALUES(svalue), updated_at = NOW()';
    $stmt = db()->prepare($sql);
    $stmt->execute(array($key, $value));
}

/**
 * 轻量数据库结构升级（幂等）：为已上线的旧库补齐新增字段
 * 不依赖 settings.schema_version（该值可能因重装/导入旧库而与实际结构不一致），
 * 而是每次都按真实字段检查，缺失才 ALTER。
 */
function ensure_schema()
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;

    $GLOBALS['APP_SCHEMA_ERROR'] = null;
    $GLOBALS['APP_RESERVATION_COLUMNS'] = null;

    if (!is_installed()) {
        return;
    }

    $pdo = null;
    try {
        $pdo = db();
    } catch (Throwable $e) {
        $GLOBALS['APP_SCHEMA_ERROR'] = $e->getMessage();
        return;
    }

    $have = array();
    try {
        $rows = $pdo->query('SHOW COLUMNS FROM `reservations`')->fetchAll();
        foreach ($rows as $row) {
            $have[$row['Field']] = true;
        }
    } catch (Throwable $e) {
        // 表不存在（未建表 / 库被删）时不阻断主流程
        $GLOBALS['APP_SCHEMA_ERROR'] = $e->getMessage();
        return;
    }

    $adds = array(
        'admin_modified'    => "ADD COLUMN `admin_modified` tinyint(1) NOT NULL DEFAULT 0 COMMENT '是否被管理员修改过' AFTER `cancelled_at`",
        'admin_modified_at' => "ADD COLUMN `admin_modified_at` datetime DEFAULT NULL COMMENT '管理员修改时间' AFTER `admin_modified`",
        'admin_modified_by' => "ADD COLUMN `admin_modified_by` varchar(50) NOT NULL DEFAULT '' COMMENT '修改人（管理员账号）' AFTER `admin_modified_at`",
        'admin_note'        => "ADD COLUMN `admin_note` varchar(255) NOT NULL DEFAULT '' COMMENT '管理员修改说明' AFTER `admin_modified_by`",
    );

    $altered = false;
    foreach ($adds as $name => $clause) {
        if (isset($have[$name])) {
            continue;
        }
        try {
            $pdo->exec('ALTER TABLE `reservations` ' . $clause);
            $have[$name] = true;
            $altered = true;
        } catch (Throwable $e) {
            // 常见原因：数据库账号没有 ALTER 权限
            $GLOBALS['APP_SCHEMA_ERROR'] = $e->getMessage();
        }
    }

    if ($altered) {
        try {
            write_setting('schema_version', '2');
        } catch (Throwable $e) {
            // 忽略：升级标记写入失败不影响使用
        }
    }

    $GLOBALS['APP_RESERVATION_COLUMNS'] = $have;
}

/**
 * 预约表是否已具备「管理员修改」相关字段
 */
function reservation_has_admin_columns()
{
    $cols = isset($GLOBALS['APP_RESERVATION_COLUMNS']) ? $GLOBALS['APP_RESERVATION_COLUMNS'] : null;
    if (!is_array($cols)) {
        return false;
    }
    return isset($cols['admin_modified'], $cols['admin_modified_at'], $cols['admin_modified_by'], $cols['admin_note']);
}

/**
 * 结构升级失败原因（用于给管理员展示可操作的提示）
 */
function schema_error_message()
{
    $err = isset($GLOBALS['APP_SCHEMA_ERROR']) ? (string) $GLOBALS['APP_SCHEMA_ERROR'] : '';
    return $err;
}

/* =========================================================
 * 四、登录状态与鉴权
 * ======================================================= */

function current_user()
{
    static $user = null;
    static $loaded = false;
    if ($loaded) {
        return $user;
    }
    $loaded = true;
    if (empty($_SESSION['user_id'])) {
        return null;
    }
    $stmt = db()->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute(array((int) $_SESSION['user_id']));
    $row = $stmt->fetch();
    $user = $row ? $row : null;
    if ($user === null) {
        unset($_SESSION['user_id']);
    }
    return $user;
}

function current_admin()
{
    static $admin = null;
    static $loaded = false;
    if ($loaded) {
        return $admin;
    }
    $loaded = true;
    if (empty($_SESSION['admin_id'])) {
        return null;
    }
    $stmt = db()->prepare('SELECT id, username, created_at, last_login_at FROM admins WHERE id = ? LIMIT 1');
    $stmt->execute(array((int) $_SESSION['admin_id']));
    $row = $stmt->fetch();
    $admin = $row ? $row : null;
    if ($admin === null) {
        unset($_SESSION['admin_id']);
    }
    return $admin;
}

/**
 * 接口层：要求普通用户登录
 */
function require_user()
{
    $user = current_user();
    if (!$user) {
        json_err('登录状态已失效，请重新登录', 401, 401);
    }
    if ((int) $user['status'] !== 1) {
        json_err('该账号已被管理员禁用，如有疑问请联系管理员', 403, 403);
    }
    return $user;
}

/**
 * 接口层：要求管理员登录
 */
function require_admin()
{
    $admin = current_admin();
    if (!$admin) {
        json_err('管理员登录状态已失效，请重新登录', 401, 401);
    }
    return $admin;
}

/**
 * 平台/环境自检（安装页、登录页使用）
 */
function env_writable()
{
    return is_writable(APP_ROOT);
}

/* =========================================================
 * 五、接口异常统一处理（仅 api 目录下的脚本）
 * ======================================================= */
$__scriptName = isset($_SERVER['SCRIPT_NAME']) ? str_replace('\\', '/', $_SERVER['SCRIPT_NAME']) : '';
if (strpos($__scriptName, '/api/') !== false) {
    set_exception_handler(function ($ex) {
        if (!headers_sent()) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
        }
        echo json_encode(array(
            'code' => 500,
            'msg'  => '服务器错误：' . $ex->getMessage(),
            'data' => null,
        ), JSON_UNESCAPED_UNICODE);
    });
}
unset($__scriptName);

/* 结构升级检查（已安装才会真正执行，且每个请求最多跑一次） */
ensure_schema();

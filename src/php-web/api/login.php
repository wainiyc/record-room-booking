<?php
/**
 * api/login.php —— 用户登录 / 自动注册 / 管理员登录 / 退出
 * ------------------------------------------------------------------
 * action=user   手机号免密登录（不存在则自动注册）
 *   { phone, name? }
 * action=admin  管理员账号密码登录
 *   { username, password }
 * action=logout 退出登录  { role: user|admin|all }
 * action=me     获取当前登录身份与站点信息（GET / POST 均可）
 * ------------------------------------------------------------------
 */

require_once __DIR__ . '/config.php';

$action = (string) input('action', 'user');

if ($action === 'me') {
    $user    = current_user();
    $admin   = current_admin();
    $payload = array(
        'site_name'    => site_config('site_name', setting('site_name', '录播教室预约管理系统')),
        'announcement' => setting('announcement', ''),
        'user'         => $user ? array(
            'id'    => (int) $user['id'],
            'phone' => $user['phone'],
            'name'  => $user['name'],
        ) : null,
        'admin'        => $admin ? array(
            'id'       => (int) $admin['id'],
            'username' => $admin['username'],
        ) : null,
    );
    json_ok($payload);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_err('请使用 POST 方式提交', 405, 405);
}

if (!is_installed()) {
    json_err('系统尚未安装，请先访问 install.php 完成初始化', 428, 428);
}

/* =========================================================
 * 普通用户：手机号免密登录 + 自动注册
 * ======================================================= */
if ($action === 'user') {
    $phone = trim((string) input('phone', ''));
    $name  = trim((string) input('name', ''));

    if (!preg_match('/^1[3-9]\d{9}$/', $phone)) {
        json_err('请输入正确的 11 位手机号');
    }
    if ($name !== '') {
        $name = strip_tags($name);
        $nameLen = function_exists('mb_strlen') ? mb_strlen($name, 'UTF-8') : strlen($name);
        if ($nameLen > 20) {
            json_err('姓名不能超过 20 个字符');
        }
    }

    try {
        $stmt = db()->prepare('SELECT * FROM users WHERE phone = ? LIMIT 1');
        $stmt->execute(array($phone));
        $user = $stmt->fetch();

        $isNew = false;
        if (!$user) {
            $isNew       = true;
            $displayName = $name !== '' ? $name : ('用户' . substr($phone, -4));
            $ins = db()->prepare('INSERT INTO users (phone, name, status, created_at, last_login_at) VALUES (?, ?, 1, NOW(), NOW())');
            $ins->execute(array($phone, $displayName));

            $stmt->execute(array($phone));
            $user = $stmt->fetch();
            if (!$user) {
                json_err('自动注册失败，请稍后重试');
            }
        } else {
            if ((int) $user['status'] !== 1) {
                json_err('该账号已被管理员禁用，如有疑问请联系管理员', 403, 403);
            }

            // 同一手机号 + 不同姓名 → 视为冒用，提示联系管理员
            $storedName  = trim((string) $user['name']);
            $defaultName = '用户' . substr($user['phone'], -4);
            $isDefault   = ($storedName === '' || $storedName === $defaultName);

            if ($name !== '' && $name !== $storedName) {
                if ($isDefault) {
                    // 注册时未填姓名，允许首次补填
                    $up = db()->prepare('UPDATE users SET name = ? WHERE id = ?');
                    $up->execute(array($name, (int) $user['id']));
                    $user['name'] = $name;
                } else {
                    json_err('此手机号已注册，请联系管理员', 409, 409);
                }
            }

            $up = db()->prepare('UPDATE users SET last_login_at = NOW() WHERE id = ?');
            $up->execute(array((int) $user['id']));
        }

        if (session_status() === PHP_SESSION_ACTIVE) {
            @session_regenerate_id(true);
        }
        $_SESSION['user_id'] = (int) $user['id'];

        json_ok(array(
            'is_new' => $isNew,
            'user'   => array(
                'id'    => (int) $user['id'],
                'phone' => $user['phone'],
                'name'  => $user['name'],
            ),
        ), $isNew ? '注册并登录成功' : '登录成功');
    } catch (PDOException $ex) {
        json_err('登录失败：' . $ex->getMessage());
    }
}

/* =========================================================
 * 管理员登录
 * ======================================================= */
if ($action === 'admin') {
    $username = trim((string) input('username', ''));
    $password = (string) input('password', '');

    if ($username === '' || $password === '') {
        json_err('请输入管理员账号和密码');
    }

    try {
        $stmt = db()->prepare('SELECT * FROM admins WHERE username = ? LIMIT 1');
        $stmt->execute(array($username));
        $admin = $stmt->fetch();

        if (!$admin || !password_verify($password, $admin['password'])) {
            json_err('账号或密码错误');
        }

        $up = db()->prepare('UPDATE admins SET last_login_at = NOW() WHERE id = ?');
        $up->execute(array((int) $admin['id']));

        if (session_status() === PHP_SESSION_ACTIVE) {
            @session_regenerate_id(true);
        }
        $_SESSION['admin_id'] = (int) $admin['id'];

        json_ok(array(
            'admin' => array(
                'id'       => (int) $admin['id'],
                'username' => $admin['username'],
            ),
        ), '登录成功');
    } catch (PDOException $ex) {
        json_err('登录失败：' . $ex->getMessage());
    }
}

/* =========================================================
 * 用户自助修改手机号
 * ======================================================= */
if ($action === 'change_phone') {
    $user  = require_user();
    $phone = trim((string) input('phone', ''));

    if (!preg_match('/^1[3-9]\d{9}$/', $phone)) {
        json_err('请输入正确的 11 位手机号');
    }
    if ($phone === $user['phone']) {
        json_err('新手机号与当前手机号相同');
    }

    try {
        $check = db()->prepare('SELECT id FROM users WHERE phone = ? AND id <> ? LIMIT 1');
        $check->execute(array($phone, (int) $user['id']));
        if ($check->fetch()) {
            json_err('该手机号已被其他账号使用，请联系管理员', 409, 409);
        }

        $pdo = db();
        $pdo->beginTransaction();

        $upd = $pdo->prepare('UPDATE users SET phone = ? WHERE id = ?');
        $upd->execute(array($phone, (int) $user['id']));

        // 历史预约记录中的手机号快照同步更新
        $updRes = $pdo->prepare('UPDATE reservations SET phone = ? WHERE user_id = ?');
        $updRes->execute(array($phone, (int) $user['id']));

        $pdo->commit();

        json_ok(array(
            'phone' => $phone,
            'user'  => array(
                'id'    => (int) $user['id'],
                'phone' => $phone,
                'name'  => $user['name'],
            ),
        ), '手机号修改成功，下次请使用新手机号登录');
    } catch (PDOException $ex) {
        if (isset($pdo) && $pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if ((string) $ex->getCode() === '23000') {
            json_err('该手机号已被其他账号使用，请联系管理员', 409, 409);
        }
        json_err('修改失败：' . $ex->getMessage());
    }
}

/* =========================================================
 * 退出登录
 * ======================================================= */
if ($action === 'logout') {
    $role = (string) input('role', 'all');
    if ($role === 'user' || $role === 'all') {
        unset($_SESSION['user_id']);
    }
    if ($role === 'admin' || $role === 'all') {
        unset($_SESSION['admin_id']);
    }
    json_ok(array(), '已退出登录');
}

json_err('未知的操作类型');

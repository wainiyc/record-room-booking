<?php
/**
 * index.php —— 用户登录 / 首页
 * 手机号免密登录：手机号不存在时自动注册
 */
require_once __DIR__ . '/api/config.php';

if (!is_installed()) {
    redirect('install.php');
}
if (current_user()) {
    redirect('dashboard.php');
}

$siteName     = site_config('site_name', setting('site_name', '录播教室预约管理系统'));
$announcement = setting('announcement', '');
$errMsg       = isset($_GET['err']) ? trim((string) $_GET['err']) : '';
?>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>登录 · <?php echo e($siteName); ?></title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="assets/css/style.css" rel="stylesheet">
</head>
<body class="page-login" data-page="login">

<div class="login-wrap">
    <div class="login-card shadow-lg">

        <div class="login-side">
            <div class="login-side-inner">
                <div class="login-logo">🎬</div>
                <h1 class="login-title"><?php echo e($siteName); ?></h1>
                <p class="login-desc">录播教室在线预约 · 日历可视化排期</p>
                <ul class="login-features">
                    <li>手机号免密登录，无需注册</li>
                    <li>14 天日历看板，空闲时段一眼可见</li>
                    <li>后端严格防冲突，杜绝重复预约</li>
                </ul>
            </div>
        </div>

        <div class="login-main">
            <h2 class="h4 mb-1">欢迎回来</h2>
            <p class="text-muted small mb-4">输入手机号即可登录，首次使用自动注册</p>

            <?php if ($announcement !== ''): ?>
                <div class="alert alert-warning py-2 small mb-3">
                    <strong>公告：</strong><?php echo nl2br(e($announcement)); ?>
                </div>
            <?php endif; ?>

            <?php if ($errMsg !== ''): ?>
                <div class="alert alert-danger py-2 small mb-3"><?php echo e($errMsg); ?></div>
            <?php endif; ?>

            <form id="loginForm" autocomplete="on" novalidate>
                <div class="mb-3">
                    <label class="form-label" for="phone">手机号</label>
                    <input type="tel" class="form-control form-control-lg" id="phone" name="phone"
                           maxlength="11" inputmode="numeric" autocomplete="tel"
                           placeholder="请输入 11 位手机号" required>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="name">姓名 <span class="text-muted small">（选填；已注册用户请填写与注册时一致的姓名，留空可直接登录）</span></label>
                    <input type="text" class="form-control" id="name" name="name"
                           maxlength="20" autocomplete="name" placeholder="例如：张小明">
                </div>
                <div id="loginAlert" class="alert alert-danger py-2 small d-none"></div>
                <button type="submit" class="btn btn-primary btn-lg w-100" id="loginBtn">
                    登录 / 注册
                </button>
            </form>

            <div class="d-flex justify-content-between align-items-center mt-4">
                <a href="admin.php" class="small text-decoration-none">管理员入口 →</a>
                <span class="text-muted small">遇到问题请联系管理员</span>
            </div>
        </div>

    </div>
</div>

<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
<script src="assets/js/main.js"></script>
</body>
</html>

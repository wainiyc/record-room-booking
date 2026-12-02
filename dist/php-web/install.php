<?php
/**
 * install.php —— 系统初始化安装界面
 * 根目录不存在 install.lock 时，所有页面都会跳转到本页
 */
require_once __DIR__ . '/api/config.php';

$installed = is_installed();
$siteName  = '录播教室预约管理系统';
if ($installed) {
    $siteName = site_config('site_name', setting('site_name', $siteName));
}
?>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>系统安装 · <?php echo e($siteName); ?></title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="assets/css/style.css" rel="stylesheet">
</head>
<body class="page-install" data-page="install">

<div class="container py-4 py-md-5" style="max-width: 880px;">

    <div class="text-center mb-4">
        <div class="install-logo">🎬</div>
        <h1 class="h3 mt-2 mb-1"><?php echo e($siteName); ?></h1>
        <p class="text-muted mb-0">初始化安装向导</p>
    </div>

<?php if ($installed): ?>

    <div class="card shadow-sm">
        <div class="card-body p-4 text-center">
            <div class="display-6 mb-3">✅</div>
            <h2 class="h4">系统已安装完成</h2>
            <p class="text-muted mb-4">
                检测到根目录已存在 <code>install.lock</code>，如需重新安装，请先在宝塔面板文件管理中删除该文件。
            </p>
            <div class="d-flex gap-2 justify-content-center">
                <a href="index.php" class="btn btn-primary">前往登录页</a>
                <a href="admin.php" class="btn btn-outline-secondary">管理员后台</a>
            </div>
            <p class="text-muted small mt-4 mb-0">
                安全提示：完成安装后建议删除本文件（install.php）与 api/install.php。
            </p>
        </div>
    </div>

<?php else: ?>

    <div class="alert alert-info small">
        <strong>安装前准备：</strong>请先在宝塔面板「数据库」中创建一个 MySQL 数据库（字符集选
        <code>utf8mb4</code>），并记录数据库名、用户名和密码；本安装程序会自动建表，无需手动导入 SQL。
    </div>

    <div class="card shadow-sm">
        <div class="card-body p-4 p-md-4">
            <form id="installForm" novalidate>

                <h2 class="h6 section-title">1. 站点信息</h2>
                <div class="row g-3 mb-4">
                    <div class="col-12">
                        <label class="form-label" for="site_name">网站名称</label>
                        <input type="text" class="form-control" id="site_name" name="site_name"
                               value="<?php echo e($siteName); ?>" maxlength="50" required>
                    </div>
                </div>

                <h2 class="h6 section-title">2. 数据库配置</h2>
                <div class="row g-3 mb-4">
                    <div class="col-md-8">
                        <label class="form-label" for="db_host">数据库地址</label>
                        <input type="text" class="form-control" id="db_host" name="db_host" value="localhost" required>
                    </div>
                    <div class="col-md-4">
                        <label class="form-label" for="db_port">端口</label>
                        <input type="number" class="form-control" id="db_port" name="db_port" value="3306" min="1" max="65535" required>
                    </div>
                    <div class="col-md-6">
                        <label class="form-label" for="db_name">数据库名</label>
                        <input type="text" class="form-control" id="db_name" name="db_name" placeholder="例如：record_room" required>
                    </div>
                    <div class="col-md-6">
                        <label class="form-label" for="db_user">数据库用户名</label>
                        <input type="text" class="form-control" id="db_user" name="db_user" placeholder="例如：record_room" required>
                    </div>
                    <div class="col-12">
                        <label class="form-label" for="db_pass">数据库密码</label>
                        <input type="password" class="form-control" id="db_pass" name="db_pass" autocomplete="new-password">
                        <div class="form-text">如果数据库密码为空可留空。</div>
                    </div>
                </div>

                <h2 class="h6 section-title">3. 管理员账号</h2>
                <div class="row g-3 mb-4">
                    <div class="col-md-6">
                        <label class="form-label" for="admin_user">管理员账号</label>
                        <input type="text" class="form-control" id="admin_user" name="admin_user" value="admin" required>
                    </div>
                    <div class="col-md-6">
                        <label class="form-label" for="admin_pass">管理员密码</label>
                        <input type="text" class="form-control" id="admin_pass" name="admin_pass" value="admin123" required>
                        <div class="form-text">密码将使用 password_hash() 加密存储，请安装后及时修改。</div>
                    </div>
                </div>

                <div id="installAlert" class="alert alert-danger py-2 small d-none"></div>

                <div class="d-flex flex-column flex-sm-row gap-2">
                    <button type="button" class="btn btn-outline-secondary flex-fill" id="testBtn">
                        测试连接
                    </button>
                    <button type="submit" class="btn btn-primary flex-fill" id="installBtn">
                        初始化系统
                    </button>
                </div>
            </form>
        </div>
    </div>

    <p class="text-muted small text-center mt-3 mb-0">
        安装完成后将自动生成 <code>config.php</code> 与 <code>install.lock</code>，请确保网站根目录可写。
    </p>

<?php endif; ?>

</div>

<!-- 测试连接结果弹窗 -->
<div class="modal fade" id="testModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title">数据库连接测试</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="关闭"></button>
            </div>
            <div class="modal-body" id="testModalBody">
                <p class="mb-0 text-muted">正在测试…</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">关闭</button>
            </div>
        </div>
    </div>
</div>

<!-- 初始化进度弹窗 -->
<div class="modal fade" id="installModal" data-bs-backdrop="static" data-bs-keyboard="false" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title">正在初始化系统</h5>
            </div>
            <div class="modal-body">
                <div class="progress mb-3" style="height: 8px;">
                    <div class="progress-bar progress-bar-striped progress-bar-animated"
                         id="installProgress" role="progressbar" style="width: 0%"></div>
                </div>
                <div class="install-log" id="installLog"></div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-secondary" id="installCloseBtn" data-bs-dismiss="modal" disabled>关闭</button>
            </div>
        </div>
    </div>
</div>

<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
<script src="assets/js/main.js"></script>
</body>
</html>

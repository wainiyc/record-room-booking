<?php
/**
 * admin.php —— 管理员后台
 * 未登录时展示登录表单；登录后展示预约管理 / 用户管理 / 系统设置
 */
require_once __DIR__ . '/api/config.php';

if (!is_installed()) {
    redirect('install.php');
}

$admin     = current_admin();
$siteName  = site_config('site_name', setting('site_name', '录播教室预约管理系统'));
?>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>管理后台 · <?php echo e($siteName); ?></title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="assets/css/style.css" rel="stylesheet">
</head>
<body class="page-admin" data-page="admin" data-logged="<?php echo $admin ? '1' : '0'; ?>">

<?php if (!$admin): ?>

    <div class="login-wrap">
        <div class="login-card login-card-sm shadow-lg">
            <div class="login-main">
                <div class="text-center mb-4">
                    <div class="login-logo">🔐</div>
                    <h1 class="h4 mt-2 mb-1">管理员登录</h1>
                    <p class="text-muted small mb-0"><?php echo e($siteName); ?></p>
                </div>
                <form id="adminLoginForm" novalidate>
                    <div class="mb-3">
                        <label class="form-label" for="adminUsername">账号</label>
                        <input type="text" class="form-control" id="adminUsername" autocomplete="username" placeholder="请输入管理员账号" required>
                    </div>
                    <div class="mb-3">
                        <label class="form-label" for="adminPassword">密码</label>
                        <input type="password" class="form-control" id="adminPassword" autocomplete="current-password" placeholder="请输入密码" required>
                    </div>
                    <div class="alert alert-danger py-2 small d-none" id="adminLoginAlert"></div>
                    <button type="submit" class="btn btn-dark w-100" id="adminLoginBtn">登录后台</button>
                </form>
                <div class="text-center mt-4">
                    <a href="index.php" class="small text-decoration-none">← 返回用户登录页</a>
                </div>
            </div>
        </div>
    </div>

<?php else: ?>

    <nav class="navbar navbar-expand app-navbar app-navbar-dark shadow-sm">
        <div class="container-fluid">
            <a class="navbar-brand d-flex align-items-center gap-2" href="admin.php">
                <span class="brand-icon">🛠️</span>
                <span class="text-truncate" style="max-width: 46vw;">管理后台 · <?php echo e($siteName); ?></span>
            </a>
            <div class="d-flex align-items-center gap-2">
                <span class="badge user-chip d-none d-sm-inline-flex" id="adminName"><?php echo e($admin['username']); ?></span>
                <a href="dashboard.php" class="btn btn-outline-light btn-sm d-none d-md-inline-block">用户看板</a>
                <button type="button" class="btn btn-outline-light btn-sm" id="btnAdminLogout">退出</button>
            </div>
        </div>
    </nav>

    <div class="container-fluid py-3">

        <?php if (!reservation_has_admin_columns()): ?>
            <div class="alert alert-danger d-flex gap-2 align-items-start">
                <span class="fs-5">⚠️</span>
                <div class="small">
                    <strong>数据库结构未升级：</strong>预约表缺少 <code>admin_modified</code> 等字段，
                    管理员「修改预约」会失败（用户端也不会出现修改标记）。<br>
                    请给该数据库账号开放 <code>ALTER</code> 权限后<b>刷新本页</b>（系统会自动补齐），
                    或在 phpMyAdmin 中执行「部署说明.txt → 九、本次更新 → v1.7」里的升级 SQL。
                </div>
            </div>
        <?php endif; ?>

        <div class="row g-3 mb-3">
            <div class="col-6 col-lg-3">
                <div class="stat-card">
                    <div class="stat-label">有效预约</div>
                    <div class="stat-value" id="statActive">-</div>
                </div>
            </div>
            <div class="col-6 col-lg-3">
                <div class="stat-card">
                    <div class="stat-label">今日预约</div>
                    <div class="stat-value" id="statToday">-</div>
                </div>
            </div>
            <div class="col-6 col-lg-3">
                <div class="stat-card">
                    <div class="stat-label">预约总数</div>
                    <div class="stat-value" id="statTotal">-</div>
                </div>
            </div>
            <div class="col-6 col-lg-3">
                <div class="stat-card">
                    <div class="stat-label">注册用户</div>
                    <div class="stat-value" id="statUsers">-</div>
                </div>
            </div>
        </div>

        <ul class="nav nav-pills admin-tabs mb-3" role="tablist">
            <li class="nav-item" role="presentation">
                <button class="nav-link active" data-bs-toggle="pill" data-bs-target="#tabRes" type="button" role="tab">预约管理</button>
            </li>
            <li class="nav-item" role="presentation">
                <button class="nav-link" data-bs-toggle="pill" data-bs-target="#tabUsers" type="button" role="tab">用户管理</button>
            </li>
            <li class="nav-item" role="presentation">
                <button class="nav-link" data-bs-toggle="pill" data-bs-target="#tabSettings" type="button" role="tab">系统设置</button>
            </li>
        </ul>

        <div class="tab-content">

            <!-- ================= 预约管理 ================= -->
            <div class="tab-pane fade show active" id="tabRes" role="tabpanel">
                <div class="card shadow-sm">
                    <div class="card-header bg-white">
                        <div class="row g-2 align-items-end">
                            <div class="col-6 col-md-2">
                                <label class="form-label small mb-1">开始日期</label>
                                <input type="date" class="form-control form-control-sm" id="filterFrom">
                            </div>
                            <div class="col-6 col-md-2">
                                <label class="form-label small mb-1">结束日期</label>
                                <input type="date" class="form-control form-control-sm" id="filterTo">
                            </div>
                            <div class="col-6 col-md-3">
                                <label class="form-label small mb-1">用户手机号</label>
                                <input type="text" class="form-control form-control-sm" id="filterPhone" placeholder="支持模糊搜索" maxlength="11">
                            </div>
                            <div class="col-6 col-md-2">
                                <label class="form-label small mb-1">状态</label>
                                <select class="form-select form-select-sm" id="filterStatus">
                                    <option value="">全部</option>
                                    <option value="1">已预约</option>
                                    <option value="0">已取消</option>
                                </select>
                            </div>
                            <div class="col-12 col-md-3 d-flex gap-2 flex-wrap">
                                <button type="button" class="btn btn-primary btn-sm flex-fill" id="btnSearchRes">查询</button>
                                <button type="button" class="btn btn-outline-secondary btn-sm flex-fill" id="btnResetRes">重置</button>
                                <button type="button" class="btn btn-success btn-sm flex-fill" id="btnExport">导出 CSV</button>
                            </div>
                        </div>
                    </div>
                    <div class="card-body p-0">
                        <div class="table-responsive">
                            <table class="table table-hover align-middle mb-0 table-sm admin-table">
                                <thead class="table-light">
                                    <tr>
                                        <th style="width:56px;">ID</th>
                                        <th>预约人</th>
                                        <th>手机号</th>
                                        <th>用途</th>
                                        <th>开始时间</th>
                                        <th>结束时间</th>
                                        <th>状态</th>
                                        <th>提交时间</th>
                                        <th style="width:230px;">操作</th>
                                    </tr>
                                </thead>
                                <tbody id="resTableBody">
                                    <tr><td colspan="9" class="text-center text-muted py-4">加载中…</td></tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div class="card-footer bg-white d-flex justify-content-between align-items-center flex-wrap gap-2">
                        <span class="small text-muted" id="resTotalText">共 0 条</span>
                        <div class="d-flex align-items-center gap-2">
                            <button class="btn btn-outline-secondary btn-sm" id="resPrev" type="button">上一页</button>
                            <span class="small text-muted" id="resPageText">1 / 1</span>
                            <button class="btn btn-outline-secondary btn-sm" id="resNext" type="button">下一页</button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- ================= 用户管理 ================= -->
            <div class="tab-pane fade" id="tabUsers" role="tabpanel">
                <div class="card shadow-sm">
                    <div class="card-header bg-white">
                        <div class="row g-2 align-items-end">
                            <div class="col-12 col-md-4">
                                <label class="form-label small mb-1">关键字</label>
                                <input type="text" class="form-control form-control-sm" id="userSearch" placeholder="手机号 / 姓名">
                            </div>
                            <div class="col-6 col-md-3">
                                <label class="form-label small mb-1">状态</label>
                                <select class="form-select form-select-sm" id="userStatus">
                                    <option value="">全部</option>
                                    <option value="1">正常</option>
                                    <option value="0">已禁用</option>
                                </select>
                            </div>
                            <div class="col-6 col-md-2">
                                <button type="button" class="btn btn-primary btn-sm w-100" id="btnSearchUsers">查询</button>
                            </div>
                        </div>
                    </div>
                    <div class="card-body p-0">
                        <div class="table-responsive">
                            <table class="table table-hover align-middle mb-0 table-sm admin-table">
                                <thead class="table-light">
                                    <tr>
                                        <th style="width:56px;">ID</th>
                                        <th>手机号</th>
                                        <th>姓名</th>
                                        <th>状态</th>
                                        <th>预约数</th>
                                        <th>注册时间</th>
                                        <th>最后登录</th>
                                        <th style="width:210px;">操作</th>
                                    </tr>
                                </thead>
                                <tbody id="userTableBody">
                                    <tr><td colspan="8" class="text-center text-muted py-4">加载中…</td></tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div class="card-footer bg-white d-flex justify-content-between align-items-center flex-wrap gap-2">
                        <span class="small text-muted" id="userTotalText">共 0 条</span>
                        <div class="d-flex align-items-center gap-2">
                            <button class="btn btn-outline-secondary btn-sm" id="userPrev" type="button">上一页</button>
                            <span class="small text-muted" id="userPageText">1 / 1</span>
                            <button class="btn btn-outline-secondary btn-sm" id="userNext" type="button">下一页</button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- ================= 系统设置 ================= -->
            <div class="tab-pane fade" id="tabSettings" role="tabpanel">
                <div class="row g-3">
                    <div class="col-lg-6">
                        <div class="card shadow-sm h-100">
                            <div class="card-header bg-white fw-semibold">公告 / 维护通知</div>
                            <div class="card-body">
                                <label class="form-label small text-muted">发布后将显示在用户看板顶部（留空则不显示）</label>
                                <textarea class="form-control" id="announcementText" rows="5" maxlength="500"
                                          placeholder="例如：本周六 08:00-12:00 设备检修，暂停预约。"></textarea>
                                <div class="d-flex justify-content-between align-items-center mt-3">
                                    <span class="small text-muted"><span id="announcementLen">0</span>/500</span>
                                    <button type="button" class="btn btn-primary btn-sm" id="btnSaveAnnouncement">保存公告</button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="col-lg-6">
                        <div class="card shadow-sm h-100">
                            <div class="card-header bg-white fw-semibold">添加维护时段</div>
                            <div class="card-body">
                                <div class="row g-2">
                                    <div class="col-12">
                                        <label class="form-label small mb-1">标题</label>
                                        <input type="text" class="form-control form-control-sm" id="maintTitle" value="系统维护" maxlength="100">
                                    </div>
                                    <div class="col-sm-6">
                                        <label class="form-label small mb-1">开始时间</label>
                                        <input type="datetime-local" class="form-control form-control-sm" id="maintStart">
                                    </div>
                                    <div class="col-sm-6">
                                        <label class="form-label small mb-1">结束时间</label>
                                        <input type="datetime-local" class="form-control form-control-sm" id="maintEnd">
                                    </div>
                                    <div class="col-12">
                                        <label class="form-label small mb-1">说明（选填）</label>
                                        <input type="text" class="form-control form-control-sm" id="maintRemark" maxlength="200">
                                    </div>
                                </div>
                                <button type="button" class="btn btn-primary btn-sm mt-3" id="btnAddMaint">添加维护时段</button>
                                <p class="small text-muted mt-2 mb-0">维护时段在日历中以红色显示，且不可被预约。</p>
                            </div>
                        </div>
                    </div>

                    <div class="col-12">
                        <div class="card shadow-sm">
                            <div class="card-header bg-white fw-semibold">维护时段列表</div>
                            <div class="card-body p-0">
                                <div class="table-responsive">
                                    <table class="table table-hover align-middle mb-0 table-sm admin-table">
                                        <thead class="table-light">
                                            <tr>
                                                <th style="width:56px;">ID</th>
                                                <th>标题</th>
                                                <th>开始时间</th>
                                                <th>结束时间</th>
                                                <th>说明</th>
                                                <th>状态</th>
                                                <th style="width:90px;">操作</th>
                                            </tr>
                                        </thead>
                                        <tbody id="maintTableBody">
                                            <tr><td colspan="7" class="text-center text-muted py-4">加载中…</td></tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="col-12">
                        <div class="card shadow-sm">
                            <div class="card-header bg-white fw-semibold">修改管理员密码</div>
                            <div class="card-body">
                                <div class="row g-2 align-items-end">
                                    <div class="col-md-4">
                                        <label class="form-label small mb-1">原密码</label>
                                        <input type="password" class="form-control form-control-sm" id="oldPassword" autocomplete="current-password">
                                    </div>
                                    <div class="col-md-4">
                                        <label class="form-label small mb-1">新密码（至少 6 位）</label>
                                        <input type="password" class="form-control form-control-sm" id="newPassword" autocomplete="new-password">
                                    </div>
                                    <div class="col-md-4">
                                        <button type="button" class="btn btn-dark btn-sm w-100" id="btnChangePassword">修改密码</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

        </div>
    </div>

    <!-- 编辑用户弹窗 -->
    <div class="modal fade" id="userEditModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered modal-fullscreen-md-down">
            <div class="modal-content">
                <div class="modal-header">
                    <h5 class="modal-title">编辑用户</h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="关闭"></button>
                </div>
                <div class="modal-body">
                    <input type="hidden" id="editUserId">
                    <div class="mb-3">
                        <label class="form-label" for="editUserName">姓名</label>
                        <input type="text" class="form-control" id="editUserName" maxlength="20">
                    </div>
                    <div class="mb-3">
                        <label class="form-label" for="editUserPhone">手机号</label>
                        <input type="tel" class="form-control" id="editUserPhone" maxlength="11" inputmode="numeric">
                        <div class="form-text">修改后该用户需用新手机号登录，其历史预约记录中的姓名与手机号会同步更新。</div>
                    </div>
                    <div class="row g-2 mb-3">
                        <div class="col-6">
                            <label class="form-label" for="editUserStatus">账号状态</label>
                            <select class="form-select" id="editUserStatus">
                                <option value="1">正常</option>
                                <option value="0">禁用</option>
                            </select>
                        </div>
                        <div class="col-6">
                            <label class="form-label" for="editUserCreated">注册时间</label>
                            <input type="datetime-local" class="form-control" id="editUserCreated">
                        </div>
                    </div>
                    <p class="small text-muted mb-2">禁用后该用户将无法登录和预约；注册时间清空则保持不变。</p>
                    <div class="alert alert-danger py-2 small d-none" id="userEditAlert"></div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-light" data-bs-dismiss="modal">取消</button>
                    <button type="button" class="btn btn-primary" id="userEditSaveBtn">保存</button>
                </div>
            </div>
        </div>
    </div>

    <!-- 管理员修改预约弹窗 -->
    <div class="modal fade" id="resEditModal" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered modal-fullscreen-md-down">
            <div class="modal-content">
                <div class="modal-header">
                    <h5 class="modal-title">修改预约</h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="关闭"></button>
                </div>
                <div class="modal-body">
                    <input type="hidden" id="editResId">
                    <div class="mb-3">
                        <label class="form-label">预约人</label>
                        <input type="text" class="form-control" id="editResUser" disabled>
                    </div>
                    <div class="row g-2 mb-3">
                        <div class="col-sm-6">
                            <label class="form-label" for="editResStart">开始时间</label>
                            <input type="datetime-local" class="form-control" id="editResStart">
                        </div>
                        <div class="col-sm-6">
                            <label class="form-label" for="editResEnd">结束时间</label>
                            <input type="datetime-local" class="form-control" id="editResEnd">
                        </div>
                    </div>
                    <div class="mb-3">
                        <label class="form-label" for="editResPurpose">用途</label>
                        <select class="form-select" id="editResPurpose">
                            <option value="录课">录课</option>
                            <option value="开会">开会</option>
                            <option value="教研">教研</option>
                            <option value="其他">其他</option>
                        </select>
                    </div>
                    <div class="mb-3 d-none" id="editResExtraWrap">
                        <label class="form-label" for="editResExtra">补充说明</label>
                        <input type="text" class="form-control" id="editResExtra" maxlength="200">
                    </div>
                    <div class="mb-3">
                        <label class="form-label" for="editResNote">修改说明（用户可见，选填）</label>
                        <input type="text" class="form-control" id="editResNote" maxlength="200"
                               placeholder="例如：原时段设备检修，已调整到今天下午">
                    </div>
                    <div class="alert alert-warning py-2 small mb-2">
                        保存后该用户的「我的预约」和详情中会显示「管理员已修改」标记。
                    </div>
                    <div class="alert alert-danger py-2 small d-none" id="resEditAlert"></div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-light" data-bs-dismiss="modal">取消</button>
                    <button type="button" class="btn btn-primary" id="resEditSaveBtn">保存修改</button>
                </div>
            </div>
        </div>
    </div>

<?php endif; ?>

<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
<script src="assets/js/main.js"></script>
</body>
</html>

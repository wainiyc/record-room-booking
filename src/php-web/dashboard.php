<?php
/**
 * dashboard.php —— 用户预约看板（FullCalendar 日历视图 + 我的预约）
 */
require_once __DIR__ . '/api/config.php';

if (!is_installed()) {
    redirect('install.php');
}

$user = current_user();
if (!$user) {
    redirect('index.php');
}
if ((int) $user['status'] !== 1) {
    unset($_SESSION['user_id']);
    redirect('index.php?err=' . rawurlencode('该账号已被管理员禁用，如有疑问请联系管理员'));
}

$siteName     = site_config('site_name', setting('site_name', '录播教室预约管理系统'));
$announcement = setting('announcement', '');
$displayName  = $user['name'] !== '' ? $user['name'] : ('用户' . substr($user['phone'], -4));
?>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>预约看板 · <?php echo e($siteName); ?></title>
    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
    <link href="assets/css/style.css" rel="stylesheet">
</head>
<body class="page-dashboard" data-page="dashboard"
      data-user-id="<?php echo (int) $user['id']; ?>"
      data-user-name="<?php echo e($displayName); ?>"
      data-user-phone="<?php echo e($user['phone']); ?>">

<nav class="navbar navbar-expand app-navbar shadow-sm d-none d-md-flex">
    <div class="container-fluid">
        <a class="navbar-brand d-flex align-items-center gap-2" href="dashboard.php">
            <span class="brand-icon">🎬</span>
            <span class="text-truncate" style="max-width: 46vw;"><?php echo e($siteName); ?></span>
        </a>
        <div class="d-none d-md-flex align-items-center gap-2">
            <button type="button" class="btn btn-sm user-chip js-profile" id="btnProfile" title="修改个人资料">
                <?php echo e($displayName); ?> · <span id="chipPhone"><?php echo e(mask_phone($user['phone'])); ?></span>
            </button>
            <button type="button" class="btn btn-primary btn-sm" id="btnBook">＋ 去预约</button>
            <button type="button" class="btn btn-outline-secondary btn-sm js-logout" id="btnLogout">退出</button>
        </div>
    </div>
</nav>

<!-- 手机端顶部账户条：无标题，仅头像/姓名/手机号 + 资料、退出 -->
<div class="d-md-none mobile-account">
    <div class="account-main">
        <span class="avatar"><?php echo e(function_exists('mb_substr') ? mb_substr($displayName, 0, 1, 'UTF-8') : substr($displayName, 0, 1)); ?></span>
        <div class="account-meta">
            <div class="account-name"><?php echo e($displayName); ?></div>
            <div class="account-phone" id="accountPhone"><?php echo e(mask_phone($user['phone'])); ?></div>
        </div>
    </div>
    <div class="account-actions">
        <button type="button" class="btn btn-sm btn-light js-profile">修改资料</button>
        <button type="button" class="btn btn-sm btn-outline-secondary js-logout">退出</button>
    </div>
</div>

<div class="container-fluid py-3">

    <?php if ($announcement !== ''): ?>
        <div class="alert alert-warning announcement d-flex gap-2 mb-3" id="announcementBar">
            <span class="fs-5">📢</span>
            <div class="flex-grow-1 min-w-0">
                <strong>公告 / 维护通知：</strong>
                <div class="announcement-text" id="announcementText"><?php echo nl2br(e($announcement)); ?></div>
            </div>
            <button type="button" class="btn btn-sm btn-link announcement-more d-md-none d-none" id="btnAnnouncementMore">
                查看全文
            </button>
        </div>
    <?php endif; ?>

    <div class="row g-3">
        <div class="col-lg-8">
            <div class="card shadow-sm h-100">
                <div class="card-header bg-white d-flex justify-content-between align-items-center flex-wrap gap-2">
                    <span class="fw-semibold">预约日历</span>
                    <div class="legend small">
                        <span class="legend-item"><i class="dot dot-mine"></i>我的预约</span>
                        <span class="legend-item"><i class="dot dot-other"></i>他人预约</span>
                        <span class="legend-item"><i class="dot dot-maint"></i>维护时段</span>
                    </div>
                </div>
                <div class="card-body">
                    <div id="calendar"></div>
                    <div class="text-muted small mt-2 d-md-none">
                        点击日程可查看预约人、手机号、用途等完整信息
                    </div>
                </div>
            </div>
        </div>

        <div class="col-lg-4">
            <div class="card shadow-sm h-100">
                <div class="card-header bg-white d-flex justify-content-between align-items-center">
                    <span class="fw-semibold">我的预约</span>
                    <span class="badge bg-secondary" id="mineCount">0</span>
                </div>
                <div class="card-body p-0">
                    <div id="mineList" class="mine-list">
                        <div class="text-center text-muted small py-4">加载中…</div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</div>

<!-- 预约弹窗 -->
<div class="modal fade" id="bookModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-fullscreen-md-down">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title" id="bookModalTitle">预约录播教室</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="关闭"></button>
            </div>
            <form id="bookForm" novalidate>
                <div class="modal-body">
                    <div class="mb-3">
                        <label class="form-label" for="bookStart">开始时间</label>
                        <input type="datetime-local" class="form-control form-control-lg" id="bookStart" required>
                    </div>
                    <div class="mb-3">
                        <label class="form-label" for="bookEnd">结束时间 <span class="text-muted small">（支持跨天）</span></label>
                        <input type="datetime-local" class="form-control form-control-lg" id="bookEnd" required>
                    </div>
                    <div class="mb-3">
                        <label class="form-label" for="bookPurpose">用途</label>
                        <select class="form-select form-select-lg" id="bookPurpose" required>
                            <option value="录课">录课</option>
                            <option value="开会">开会</option>
                            <option value="教研">教研</option>
                            <option value="其他">其他</option>
                        </select>
                    </div>
                    <div class="mb-2 d-none" id="bookExtraWrap">
                        <label class="form-label" for="bookExtra">补充说明 <span class="text-danger">*</span></label>
                        <textarea class="form-control" id="bookExtra" rows="2" maxlength="200"
                                  placeholder="请说明“其他”用途的具体内容"></textarea>
                    </div>
                    <div class="alert alert-danger py-2 small d-none" id="bookAlert"></div>

                    <!-- 冲突日程：可直接查看冲突方的完整信息 -->
                    <div class="conflict-box d-none" id="conflictBox">
                        <div class="d-flex align-items-center gap-2 mb-1 flex-wrap">
                            <span class="badge bg-danger">冲突日程</span>
                            <span class="small text-muted" id="conflictWhen"></span>
                        </div>
                        <div class="small" id="conflictInfo"></div>
                        <div class="d-flex gap-2 mt-2">
                            <button type="button" class="btn btn-sm btn-outline-danger flex-fill" id="conflictGotoBtn">在日历中查看</button>
                            <button type="button" class="btn btn-sm btn-outline-secondary flex-fill d-none" id="conflictCancelBtn">取消这条预约</button>
                        </div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button type="button" class="btn btn-light" data-bs-dismiss="modal">取消</button>
                    <button type="submit" class="btn btn-primary" id="bookSubmit">提交预约</button>
                </div>
            </form>
        </div>
    </div>
</div>

<!-- 预约详情弹窗 -->
<div class="modal fade" id="detailModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-fullscreen-md-down">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title">预约详情</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="关闭"></button>
            </div>
            <div class="modal-body" id="detailBody"></div>
            <div class="modal-footer">
                <button type="button" class="btn btn-light" data-bs-dismiss="modal">关闭</button>
                <button type="button" class="btn btn-outline-primary d-none" id="detailEditBtn">修改预约</button>
                <button type="button" class="btn btn-danger d-none" id="detailCancelBtn">取消预约</button>
            </div>
        </div>
    </div>
</div>

<!-- 个人资料 / 修改手机号 -->
<div class="modal fade" id="profileModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-fullscreen-md-down">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title">修改个人资料</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="关闭"></button>
            </div>
            <div class="modal-body">
                <div class="mb-3">
                    <label class="form-label" for="profileName">姓名</label>
                    <input type="text" class="form-control" id="profileName" disabled>
                    <div class="form-text">姓名如需修改，请联系管理员。</div>
                </div>
                <div class="mb-3">
                    <label class="form-label" for="profilePhone">手机号</label>
                    <input type="tel" class="form-control form-control-lg" id="profilePhone"
                           maxlength="11" inputmode="numeric" placeholder="请输入 11 位手机号">
                    <div class="form-text">修改后请用新手机号登录，历史预约记录会自动同步为新号码。</div>
                </div>
                <div class="alert alert-danger py-2 small d-none" id="profileAlert"></div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-light" data-bs-dismiss="modal">取消</button>
                <button type="button" class="btn btn-primary" id="profileSaveBtn">保存修改</button>
            </div>
        </div>
    </div>
</div>

<!-- 公告全文弹窗（手机端点击过长公告时打开） -->
<div class="modal fade" id="announcementModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-fullscreen-md-down">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title">公告 / 维护通知</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="关闭"></button>
            </div>
            <div class="modal-body announcement-full" id="announcementFullBody"></div>
            <div class="modal-footer">
                <button type="button" class="btn btn-primary" data-bs-dismiss="modal">我知道了</button>
            </div>
        </div>
    </div>
</div>

<!-- 手机端悬浮预约按钮（右下角） -->
<button type="button" class="fab-book d-md-none" id="fabBook" aria-label="立即预约">
    <span class="fab-icon">＋</span>
    <span class="fab-text">立即预约</span>
</button>

<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/fullcalendar@6.1.15/index.global.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/fullcalendar@6.1.15/locales/zh-cn.global.min.js"></script>
<script src="assets/js/main.js"></script>
</body>
</html>

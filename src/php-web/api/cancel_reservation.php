<?php
/**
 * api/cancel_reservation.php —— 取消预约
 * ------------------------------------------------------------------
 * 请求：POST JSON { id, reason? }
 * 规则：普通用户只能取消自己的预约；管理员可取消任意预约。
 *       已取消 / 已结束的预约不可再次取消。
 * ------------------------------------------------------------------
 */

require_once __DIR__ . '/config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_err('请使用 POST 方式提交', 405, 405);
}

$user  = require_user();
$admin = current_admin();

$id     = (int) input('id', 0);
$reason = trim((string) input('reason', ''));

if ($id <= 0) {
    json_err('参数不正确');
}

$reason = strip_tags($reason);
$reasonLen = function_exists('mb_strlen') ? mb_strlen($reason, 'UTF-8') : strlen($reason);
if ($reasonLen > 200) {
    json_err('取消原因不能超过 200 个字符');
}

try {
    $stmt = db()->prepare('SELECT * FROM reservations WHERE id = ? LIMIT 1');
    $stmt->execute(array($id));
    $row = $stmt->fetch();

    if (!$row) {
        json_err('预约记录不存在', 404, 404);
    }

    $isOwner = ((int) $row['user_id'] === (int) $user['id']);
    if (!$isOwner && !$admin) {
        json_err('只能取消自己的预约', 403, 403);
    }
    if ((int) $row['status'] !== 1) {
        json_err('该预约已取消，无需重复操作');
    }
    if ($row['end_time'] <= date('Y-m-d H:i:s') && !$admin) {
        json_err('该预约已结束，无法取消');
    }

    $cancelReason = $reason;
    if ($cancelReason === '') {
        $cancelReason = $admin ? ('管理员取消（' . $admin['username'] . '）') : '用户自行取消';
    }

    $upd = db()->prepare('UPDATE reservations SET status = 0, cancelled_at = NOW(), cancel_reason = ? WHERE id = ? AND status = 1');
    $upd->execute(array($cancelReason, $id));

    if ($upd->rowCount() < 1) {
        json_err('取消失败，该预约状态可能已变更，请刷新后重试');
    }

    json_ok(array('id' => $id), '预约已取消');
} catch (PDOException $ex) {
    json_err('取消失败：' . $ex->getMessage());
}

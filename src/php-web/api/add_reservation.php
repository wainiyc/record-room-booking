<?php
/**
 * api/add_reservation.php —— 提交预约（后端严格防冲突）
 * ------------------------------------------------------------------
 * 请求：POST JSON { start_time, end_time, purpose, purpose_extra }
 * 防冲突规则（在事务内 SELECT ... FOR UPDATE 加锁，避免并发重复预约）：
 *   (新开始时间 < 旧结束时间) AND (新结束时间 > 旧开始时间) 且状态为“已预约” → 拒绝
 * 同时校验维护时段：与维护时段重叠 → 拒绝
 * ------------------------------------------------------------------
 */

require_once __DIR__ . '/config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_err('请使用 POST 方式提交', 405, 405);
}

$user = require_user();

$startRaw = (string) input('start_time', '');
$endRaw   = (string) input('end_time', '');
$purpose  = trim((string) input('purpose', ''));
$extra    = trim((string) input('purpose_extra', ''));

$start = normalize_dt($startRaw);
$end   = normalize_dt($endRaw);

if ($start === null || $end === null) {
    json_err('开始时间和结束时间格式不正确');
}
if ($start >= $end) {
    json_err('结束时间必须晚于开始时间');
}

$purposeList = array('录课', '开会', '教研', '其他');
if (!in_array($purpose, $purposeList, true)) {
    json_err('请选择正确的预约用途');
}
if ($purpose === '其他' && $extra === '') {
    json_err('用途选择“其他”时，必须填写补充说明');
}

$extra = strip_tags($extra);
$extraLen = function_exists('mb_strlen') ? mb_strlen($extra, 'UTF-8') : strlen($extra);
if ($extraLen > 200) {
    json_err('补充说明不能超过 200 个字符');
}

$now = date('Y-m-d H:i:s');
if ($start < date('Y-m-d H:i:s', strtotime($now . ' -2 minutes'))) {
    json_err('开始时间不能早于当前时间');
}

$duration = strtotime($end) - strtotime($start);
if ($duration > 31 * 86400) {
    json_err('单次预约时长不能超过 31 天');
}
if ($duration < 600) {
    json_err('单次预约时长不能少于 10 分钟');
}

// 传入 id 时为「修改自己的预约」，否则为新增预约
$editId = (int) input('id', 0);

$pdo = db();

try {
    $pdo->beginTransaction();

    // 0. 修改模式：校验预约归属与状态
    if ($editId > 0) {
        $stmt = $pdo->prepare('SELECT * FROM reservations WHERE id = ? LIMIT 1 FOR UPDATE');
        $stmt->execute(array($editId));
        $old = $stmt->fetch();

        if (!$old) {
            $pdo->rollBack();
            json_err('预约记录不存在', 404, 404);
        }
        if ((int) $old['user_id'] !== (int) $user['id']) {
            $pdo->rollBack();
            json_err('只能修改自己的预约', 403, 403);
        }
        if ((int) $old['status'] !== 1) {
            $pdo->rollBack();
            json_err('该预约已取消，无法修改');
        }
        if ($old['start_time'] <= $now) {
            $pdo->rollBack();
            json_err('该预约已开始或已结束，无法修改（如需调整请联系管理员）');
        }
    }

    // 1. 预约冲突检查（核心逻辑；修改时排除自身）
    $sql = 'SELECT id, user_id, user_name, phone, purpose, purpose_extra, start_time, end_time
            FROM reservations
            WHERE status = 1 AND start_time < ? AND end_time > ? AND id <> ?
            ORDER BY start_time ASC
            LIMIT 1
            FOR UPDATE';
    $stmt = $pdo->prepare($sql);
    $stmt->execute(array($end, $start, $editId));
    $conflict = $stmt->fetch();

    if ($conflict) {
        $pdo->rollBack();

        // 冲突日程的完整信息（前端可直接查看，便于线下协调）
        $conflictName = $conflict['user_name'] !== '' ? $conflict['user_name'] : ('用户' . substr($conflict['phone'], -4));
        $isMine       = ((int) $conflict['user_id'] === (int) $user['id']);

        json_err_data(
            '该时间段已被占用：' . $conflict['start_time'] . ' ~ ' . $conflict['end_time'] . '，请选择其他时间（可联系对方或管理员协调）',
            409,
            array(
                'conflict' => array(
                    'type'          => 'reservation',
                    'id'            => (int) $conflict['id'],
                    'user_name'     => SHOW_FULL_INFO ? $conflictName : mask_name($conflictName),
                    'phone'         => SHOW_FULL_INFO ? $conflict['phone'] : mask_phone($conflict['phone']),
                    'purpose'       => $conflict['purpose'],
                    'purpose_extra' => $conflict['purpose_extra'],
                    'start_time'    => $conflict['start_time'],
                    'end_time'      => $conflict['end_time'],
                    'mine'          => $isMine,
                    'can_cancel'    => ($isMine && $conflict['end_time'] > date('Y-m-d H:i:s')),
                ),
            ),
            409
        );
    }

    // 2. 维护时段检查
    $stmt = $pdo->prepare('SELECT title, remark, start_time, end_time FROM maintenance
                           WHERE start_time < ? AND end_time > ?
                           ORDER BY start_time ASC LIMIT 1
                           FOR UPDATE');
    $stmt->execute(array($end, $start));
    $maintain = $stmt->fetch();
    if ($maintain) {
        $pdo->rollBack();
        json_err_data(
            '所选时间处于维护时段（' . $maintain['start_time'] . ' ~ ' . $maintain['end_time'] . '，' . $maintain['title'] . '），暂不可预约',
            409,
            array(
                'conflict' => array(
                    'type'       => 'maintenance',
                    'id'         => 0,
                    'title'      => $maintain['title'],
                    'remark'     => $maintain['remark'],
                    'start_time' => $maintain['start_time'],
                    'end_time'   => $maintain['end_time'],
                ),
            ),
            409
        );
    }

    // 3. 写入 / 更新预约
    if ($editId > 0) {
        $update = $pdo->prepare('UPDATE reservations
                SET purpose = ?, purpose_extra = ?, start_time = ?, end_time = ?
                WHERE id = ? AND status = 1');
        $update->execute(array($purpose, $extra, $start, $end, $editId));
        $savedId = $editId;
        $okMsg   = '预约已修改';
    } else {
        $insert = $pdo->prepare('INSERT INTO reservations
                (user_id, user_name, phone, purpose, purpose_extra, start_time, end_time, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 1, NOW())');
        $insert->execute(array(
            (int) $user['id'],
            $user['name'],
            $user['phone'],
            $purpose,
            $extra,
            $start,
            $end,
        ));
        $savedId = (int) $pdo->lastInsertId();
        $okMsg   = '预约成功';
    }

    $pdo->commit();

    json_ok(array(
        'id'            => $savedId,
        'start_time'    => $start,
        'end_time'      => $end,
        'purpose'       => $purpose,
        'purpose_extra' => $extra,
        'user_name'     => $user['name'],
        'phone'         => $user['phone'],
        'is_update'     => ($editId > 0),
    ), $okMsg);
} catch (PDOException $ex) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    json_err('预约失败：' . $ex->getMessage());
}

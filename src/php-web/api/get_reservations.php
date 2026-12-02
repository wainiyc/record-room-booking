<?php
/**
 * api/get_reservations.php —— 获取预约列表（日历事件 / 我的预约）
 * ------------------------------------------------------------------
 * mode=calendar（默认）  返回指定时间窗口内的有效预约事件 + 维护时段
 *     参数：from, to（'Y-m-d' 或 'Y-m-d H:i:s'，默认今天 00:00 ~ 未来 14 天 23:59）
 * mode=mine              返回当前用户自己的全部预约（含已取消）
 * mode=detail&id=1       查看单条预约详情（日历点击弹窗使用）
 * ------------------------------------------------------------------
 */

require_once __DIR__ . '/config.php';

$user = require_user();
$uid  = (int) $user['id'];
$mode = (string) param('mode', 'calendar');

/* =========================================================
 * 我的预约
 * ======================================================= */
if ($mode === 'mine') {
    $stmt = db()->prepare('SELECT * FROM reservations WHERE user_id = ? ORDER BY start_time DESC LIMIT 200');
    $stmt->execute(array($uid));
    $rows = $stmt->fetchAll();

    $now  = date('Y-m-d H:i:s');
    $list = array();
    foreach ($rows as $row) {
        $list[] = array(
            'id'            => (int) $row['id'],
            'purpose'       => $row['purpose'],
            'purpose_extra' => $row['purpose_extra'],
            'purpose_text'  => $row['purpose'] . ($row['purpose_extra'] !== '' ? '（' . $row['purpose_extra'] . '）' : ''),
            'start_time'    => $row['start_time'],
            'end_time'      => $row['end_time'],
            'status'        => (int) $row['status'],
            'status_text'   => (int) $row['status'] === 1 ? '已预约' : '已取消',
            'cancel_reason' => $row['cancel_reason'],
            'created_at'    => $row['created_at'],
            'cancelled_at'  => $row['cancelled_at'],
            'can_cancel'    => ((int) $row['status'] === 1 && $row['end_time'] > $now),
            'can_edit'      => ((int) $row['status'] === 1 && $row['start_time'] > $now),
            'admin_modified'    => isset($row['admin_modified']) ? (int) $row['admin_modified'] : 0,
            'admin_modified_at' => isset($row['admin_modified_at']) ? $row['admin_modified_at'] : null,
            'admin_modified_by' => isset($row['admin_modified_by']) ? $row['admin_modified_by'] : '',
            'admin_note'        => isset($row['admin_note']) ? $row['admin_note'] : '',
        );
    }
    json_ok(array('list' => $list, 'total' => count($list)));
}

/* =========================================================
 * 单条详情（登录用户均可查看完整信息，便于协调场地）
 * ======================================================= */
if ($mode === 'detail') {
    $id = (int) param('id', 0);
    if ($id <= 0) {
        json_err('参数不正确');
    }
    $stmt = db()->prepare('SELECT * FROM reservations WHERE id = ? LIMIT 1');
    $stmt->execute(array($id));
    $row = $stmt->fetch();
    if (!$row) {
        json_err('预约记录不存在', 404, 404);
    }

    $isMine = ((int) $row['user_id'] === $uid);
    $name   = $row['user_name'] !== '' ? $row['user_name'] : ('用户' . substr($row['phone'], -4));

    json_ok(array(
        'reservation' => array(
            'id'            => (int) $row['id'],
            'user_name'     => SHOW_FULL_INFO ? $name : mask_name($name),
            'phone'         => SHOW_FULL_INFO ? $row['phone'] : mask_phone($row['phone']),
            'purpose'       => $row['purpose'],
            'purpose_extra' => $row['purpose_extra'],
            'start_time'    => $row['start_time'],
            'end_time'      => $row['end_time'],
            'status'        => (int) $row['status'],
            'status_text'   => (int) $row['status'] === 1 ? '已预约' : '已取消',
            'created_at'    => $row['created_at'],
            'cancelled_at'  => $row['cancelled_at'],
            'cancel_reason' => $row['cancel_reason'],
            'mine'          => $isMine,
            'can_cancel'    => ($isMine && (int) $row['status'] === 1 && $row['end_time'] > date('Y-m-d H:i:s')),
            'can_edit'      => ($isMine && (int) $row['status'] === 1 && $row['start_time'] > date('Y-m-d H:i:s')),
            'admin_modified'    => isset($row['admin_modified']) ? (int) $row['admin_modified'] : 0,
            'admin_modified_at' => isset($row['admin_modified_at']) ? $row['admin_modified_at'] : null,
            'admin_modified_by' => isset($row['admin_modified_by']) ? $row['admin_modified_by'] : '',
            'admin_note'        => isset($row['admin_note']) ? $row['admin_note'] : '',
        ),
    ));
}

/* =========================================================
 * 日历事件
 * ======================================================= */
$fromRaw = (string) param('from', date('Y-m-d 00:00:00'));
$toRaw   = (string) param('to', date('Y-m-d 23:59:59', strtotime('+14 days')));

$from = normalize_dt($fromRaw);
$to   = normalize_dt($toRaw);

if ($from === null) {
    $from = date('Y-m-d 00:00:00');
}
if ($to === null) {
    $to = date('Y-m-d 23:59:59', strtotime('+14 days'));
}
if ($to <= $from) {
    $to = date('Y-m-d H:i:s', strtotime($from . ' +14 days'));
}

$events = array();

try {
    $sql  = 'SELECT * FROM reservations
             WHERE status = 1 AND start_time < ? AND end_time > ?
             ORDER BY start_time ASC';
    $stmt = db()->prepare($sql);
    $stmt->execute(array($to, $from));
    $rows = $stmt->fetchAll();

    $now = date('Y-m-d H:i:s');
    foreach ($rows as $row) {
        $mine   = ((int) $row['user_id'] === $uid);
        $closed = $row['end_time'] <= $now;
        $name   = $row['user_name'] !== '' ? $row['user_name'] : ('用户' . substr($row['phone'], -4));

        if ($mine) {
            $title = $name;
            $color = '#2563eb';
        } elseif (SHOW_FULL_INFO) {
            // 可查看他人预约的完整信息：日历上直接显示真实姓名，手机号/用途在详情弹窗中查看
            $title = $name;
            $color = '#64748b';
        } else {
            $title = mask_name($name) . ' (' . mask_phone($row['phone']) . ')';
            $color = '#64748b';
        }

        $events[] = array(
            'id'              => 'r' . $row['id'],
            'title'           => $title,
            'start'           => str_replace(' ', 'T', $row['start_time']),
            'end'             => str_replace(' ', 'T', $row['end_time']),
            'backgroundColor' => $color,
            'borderColor'     => $color,
            'textColor'       => '#ffffff',
            'classNames'      => array($mine ? 'ev-mine' : 'ev-other', $closed ? 'ev-closed' : ''),
            'extendedProps'   => array(
                'type'       => 'reservation',
                'rid'        => (int) $row['id'],
                'mine'       => $mine,
                'name'       => SHOW_FULL_INFO ? $name : mask_name($name),
                'phone'      => SHOW_FULL_INFO ? $row['phone'] : mask_phone($row['phone']),
                'purpose'    => $row['purpose'],
                'extra'      => $row['purpose_extra'],
                'status'     => (int) $row['status'],
                'created'    => $row['created_at'],
                'cancelable' => ($mine && (int) $row['status'] === 1 && $row['end_time'] > $now),
            ),
        );
    }

    // 维护时段（红色背景，不可预约）
    $stmt = db()->prepare('SELECT * FROM maintenance WHERE start_time < ? AND end_time > ? ORDER BY start_time ASC');
    $stmt->execute(array($to, $from));
    $maints = $stmt->fetchAll();
    foreach ($maints as $m) {
        $events[] = array(
            'id'              => 'm' . $m['id'],
            'title'           => '维护：' . $m['title'],
            'start'           => str_replace(' ', 'T', $m['start_time']),
            'end'             => str_replace(' ', 'T', $m['end_time']),
            'display'         => 'background',
            'backgroundColor' => '#ef4444',
            'borderColor'     => '#ef4444',
            'classNames'      => array('ev-maintenance'),
            'extendedProps'   => array(
                'type'   => 'maintenance',
                'mid'    => (int) $m['id'],
                'remark' => $m['remark'],
            ),
        );
    }
} catch (PDOException $ex) {
    json_err('读取预约失败：' . $ex->getMessage());
}

json_ok(array(
    'events'      => $events,
    'from'        => $from,
    'to'          => $to,
    'server_time' => date('Y-m-d H:i:s'),
));

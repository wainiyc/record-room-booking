<?php
/**
 * api/admin_api.php —— 管理员所有操作的合并接口
 * ------------------------------------------------------------------
 * 所有操作均需管理员登录（通过 api/login.php?action=admin 登录）。
 * action 列表：
 *   stats              后台统计 + 当前公告
 *   reservations       预约列表（支持日期 / 手机号 / 状态筛选 + 分页）
 *   cancel_reservation 强制取消预约  { id, reason? }
 *   delete_reservation 删除预约记录  { id }
 *   users              用户列表（支持关键字 / 状态筛选 + 分页）
 *   user_status        启用 / 禁用用户  { id, status }
 *   user_delete        删除用户及其预约  { id }
 *   announcement_save  保存公告  { content }
 *   maintenance_list   维护时段列表
 *   maintenance_add    新增维护时段  { title, start_time, end_time, remark }
 *   maintenance_delete 删除维护时段  { id }
 *   password_change    修改管理员密码  { old_password, new_password }
 *   export            导出 CSV（GET 参数与 reservations 一致）
 * ------------------------------------------------------------------
 */

require_once __DIR__ . '/config.php';

$action = (string) param('action', '');

if ($action === '') {
    json_err('缺少 action 参数');
}

/* =========================================================
 * 导出 CSV（不需要 JSON 输出，需在最前面处理）
 * ======================================================= */
if ($action === 'export') {
    require_admin();

    $filters = array(
        'date_from' => admin_date_param('date_from'),
        'date_to'   => admin_date_param('date_to'),
        'phone'     => trim((string) param('phone', '')),
        'status'    => admin_status_param(),
    );

    list($where, $args) = admin_build_filters($filters);

    $stmt = db()->prepare('SELECT * FROM reservations WHERE ' . $where . ' ORDER BY start_time DESC');
    $stmt->execute($args);
    $rows = $stmt->fetchAll();

    $filename = '预约记录_' . date('Ymd_His') . '.csv';
    if (!headers_sent()) {
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="reservations_' . date('Ymd_His') . '.csv"; filename*=UTF-8\'\'' . rawurlencode($filename));
        header('Cache-Control: no-store');
    }

    $out = fopen('php://output', 'w');
    // UTF-8 BOM，保证 Excel 打开中文不乱码
    fwrite($out, "\xEF\xBB\xBF");
    fputcsv($out, array('预约ID', '预约人', '手机号', '用途', '补充说明', '开始时间', '结束时间', '状态', '取消原因', '提交时间', '取消时间'));
    foreach ($rows as $row) {
        fputcsv($out, array(
            $row['id'],
            $row['user_name'],
            $row['phone'],
            $row['purpose'],
            $row['purpose_extra'],
            $row['start_time'],
            $row['end_time'],
            (int) $row['status'] === 1 ? '已预约' : '已取消',
            $row['cancel_reason'],
            $row['created_at'],
            $row['cancelled_at'],
        ));
    }
    fclose($out);
    exit;
}

/* =========================================================
 * 其余接口统一校验管理员登录
 * ======================================================= */
$admin = require_admin();

switch ($action) {

    /* ---------------- 统计 ---------------- */
    case 'stats':
        $now      = date('Y-m-d H:i:s');
        $today    = date('Y-m-d');
        $data     = array();

        $data['total_reservations']  = (int) db()->query('SELECT COUNT(*) AS c FROM reservations')->fetch()['c'];
        $data['active_reservations'] = (int) db()->query('SELECT COUNT(*) AS c FROM reservations WHERE status = 1')->fetch()['c'];

        $todayStmt = db()->prepare('SELECT COUNT(*) AS c FROM reservations WHERE status = 1 AND start_time >= ? AND start_time < ?');
        $todayStmt->execute(array($today . ' 00:00:00', date('Y-m-d 00:00:00', strtotime('+1 day'))));
        $todayRow = $todayStmt->fetch();
        $data['today_reservations'] = isset($todayRow['c']) ? (int) $todayRow['c'] : 0;

        $data['users_total']         = (int) db()->query('SELECT COUNT(*) AS c FROM users')->fetch()['c'];
        $data['users_disabled']      = (int) db()->query('SELECT COUNT(*) AS c FROM users WHERE status = 0')->fetch()['c'];
        $data['admin']               = array('username' => $admin['username']);
        $data['announcement']        = setting('announcement', '');
        json_ok($data);
        break;

    /* ---------------- 预约列表 ---------------- */
    case 'reservations':
        $filters = array(
            'date_from' => admin_date_param('date_from'),
            'date_to'   => admin_date_param('date_to'),
            'phone'     => trim((string) param('phone', '')),
            'status'    => admin_status_param(),
        );
        list($where, $args) = admin_build_filters($filters);

        $page     = max(1, (int) param('page', 1));
        $pageSize = (int) param('page_size', 20);
        if ($pageSize < 1 || $pageSize > 100) {
            $pageSize = 20;
        }
        $offset = ($page - 1) * $pageSize;

        $countStmt = db()->prepare('SELECT COUNT(*) AS c FROM reservations WHERE ' . $where);
        $countStmt->execute($args);
        $total = (int) $countStmt->fetch()['c'];

        $sql  = 'SELECT * FROM reservations WHERE ' . $where . ' ORDER BY start_time DESC LIMIT ' . (int) $pageSize . ' OFFSET ' . (int) $offset;
        $stmt = db()->prepare($sql);
        $stmt->execute($args);
        $rows = $stmt->fetchAll();

        $list = array();
        foreach ($rows as $row) {
            $list[] = array(
                'id'            => (int) $row['id'],
                'user_id'       => (int) $row['user_id'],
                'user_name'     => $row['user_name'],
                'phone'         => $row['phone'],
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
                'can_cancel'    => ((int) $row['status'] === 1),
                'admin_modified' => isset($row['admin_modified']) ? (int) $row['admin_modified'] : 0,
                'admin_modified_at' => isset($row['admin_modified_at']) ? $row['admin_modified_at'] : null,
                'admin_modified_by' => isset($row['admin_modified_by']) ? $row['admin_modified_by'] : '',
                'admin_note'    => isset($row['admin_note']) ? $row['admin_note'] : '',
            );
        }

        json_ok(array(
            'list'      => $list,
            'total'     => $total,
            'page'      => $page,
            'page_size' => $pageSize,
            'pages'     => $total > 0 ? (int) ceil($total / $pageSize) : 1,
        ));
        break;

    /* ---------------- 强制取消 ---------------- */
    case 'cancel_reservation':
        $id     = (int) param('id', 0);
        $reason = trim((string) param('reason', ''));
        if ($id <= 0) {
            json_err('参数不正确');
        }
        $reason = strip_tags($reason);
        if ($reason === '') {
            $reason = '管理员取消（' . $admin['username'] . '）';
        }
        $stmt = db()->prepare('SELECT id, status FROM reservations WHERE id = ? LIMIT 1');
        $stmt->execute(array($id));
        $row = $stmt->fetch();
        if (!$row) {
            json_err('预约记录不存在', 404, 404);
        }
        if ((int) $row['status'] !== 1) {
            json_err('该预约已处于取消状态');
        }
        $upd = db()->prepare('UPDATE reservations SET status = 0, cancelled_at = NOW(), cancel_reason = ? WHERE id = ?');
        $upd->execute(array($reason, $id));
        json_ok(array('id' => $id), '已强制取消该预约');
        break;

    /* ---------------- 删除预约 ---------------- */
    case 'delete_reservation':
        $id = (int) param('id', 0);
        if ($id <= 0) {
            json_err('参数不正确');
        }
        $del = db()->prepare('DELETE FROM reservations WHERE id = ?');
        $del->execute(array($id));
        if ($del->rowCount() < 1) {
            json_err('预约记录不存在或已被删除', 404, 404);
        }
        json_ok(array('id' => $id), '预约记录已删除');
        break;

    /* ---------------- 管理员修改预约（会留下「管理员已修改」标记） ---------------- */
    case 'update_reservation':
        $id      = (int) param('id', 0);
        $start   = normalize_dt((string) param('start_time', ''));
        $end     = normalize_dt((string) param('end_time', ''));
        $purpose = trim((string) param('purpose', ''));
        $extra   = trim((string) param('purpose_extra', ''));
        $note    = trim((string) param('note', ''));

        if ($id <= 0) {
            json_err('参数不正确');
        }
        if ($start === null || $end === null) {
            json_err('时间格式不正确');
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

        $extra = str_limit(strip_tags($extra), 200);
        $note  = str_limit(strip_tags($note), 200);

        $duration = strtotime($end) - strtotime($start);
        if ($duration < 600) {
            json_err('单次预约时长不能少于 10 分钟');
        }
        if ($duration > 31 * 86400) {
            json_err('单次预约时长不能超过 31 天');
        }

        // 结构未升级时给出可操作的提示，而不是直接抛 SQL 错误
        if (!reservation_has_admin_columns()) {
            $detail = schema_error_message();
            json_err(
                '数据库结构未升级：reservations 表缺少 admin_modified 等字段。'
                . '请在 phpMyAdmin 执行「部署说明.txt → v1.7」中的升级 SQL，'
                . '或为数据库账号开放 ALTER 权限后刷新页面重试（系统会自动补齐字段）。'
                . ($detail !== '' ? '（技术信息：' . $detail . '）' : ''),
                500
            );
        }

        $pdo = db();
        try {
            $pdo->beginTransaction();

            $stmt = $pdo->prepare('SELECT * FROM reservations WHERE id = ? LIMIT 1 FOR UPDATE');
            $stmt->execute(array($id));
            $row = $stmt->fetch();
            if (!$row) {
                $pdo->rollBack();
                json_err('预约记录不存在', 404, 404);
            }
            if ((int) $row['status'] !== 1) {
                $pdo->rollBack();
                json_err('已取消的预约不能修改');
            }

            // 冲突检查（排除自身）
            $stmt = $pdo->prepare('SELECT id, user_name, phone, start_time, end_time FROM reservations
                                   WHERE status = 1 AND start_time < ? AND end_time > ? AND id <> ?
                                   ORDER BY start_time ASC LIMIT 1 FOR UPDATE');
            $stmt->execute(array($end, $start, $id));
            $conflict = $stmt->fetch();
            if ($conflict) {
                $pdo->rollBack();
                json_err('该时间段与另一条预约冲突：' . $conflict['start_time'] . ' ~ ' . $conflict['end_time'] . '（' . $conflict['user_name'] . '），请调整时间', 409, 409);
            }

            // 维护时段检查
            $stmt = $pdo->prepare('SELECT title, start_time, end_time FROM maintenance
                                   WHERE start_time < ? AND end_time > ? LIMIT 1 FOR UPDATE');
            $stmt->execute(array($end, $start));
            $maintain = $stmt->fetch();
            if ($maintain) {
                $pdo->rollBack();
                json_err('该时间段处于维护时段（' . $maintain['title'] . '），请调整时间', 409, 409);
            }

            $upd = $pdo->prepare('UPDATE reservations
                    SET purpose = ?, purpose_extra = ?, start_time = ?, end_time = ?,
                        admin_modified = 1, admin_modified_at = NOW(), admin_modified_by = ?, admin_note = ?
                    WHERE id = ?');
            $upd->execute(array($purpose, $extra, $start, $end, $admin['username'], $note, $id));

            $pdo->commit();
        } catch (PDOException $ex) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            json_err('修改预约失败：' . $ex->getMessage());
        }

        json_ok(array(
            'id'                => $id,
            'start_time'        => $start,
            'end_time'          => $end,
            'purpose'           => $purpose,
            'purpose_extra'     => $extra,
            'admin_modified'    => 1,
            'admin_modified_at' => date('Y-m-d H:i:s'),
            'admin_modified_by' => $admin['username'],
            'admin_note'        => $note,
        ), '预约已修改，用户端会显示「管理员已修改」标记');
        break;

    /* ---------------- 用户列表 ---------------- */
    case 'users':
        $q      = trim((string) param('q', ''));
        $status = admin_status_param();
        $page   = max(1, (int) param('page', 1));
        $pageSize = (int) param('page_size', 20);
        if ($pageSize < 1 || $pageSize > 100) {
            $pageSize = 20;
        }
        $offset = ($page - 1) * $pageSize;

        $where = array('1=1');
        $args  = array();
        if ($q !== '') {
            $where[] = '(phone LIKE ? OR name LIKE ?)';
            $args[]  = '%' . $q . '%';
            $args[]  = '%' . $q . '%';
        }
        if ($status !== '') {
            $where[] = 'status = ?';
            $args[]  = (int) $status;
        }
        $whereSql = implode(' AND ', $where);

        $countStmt = db()->prepare('SELECT COUNT(*) AS c FROM users WHERE ' . $whereSql);
        $countStmt->execute($args);
        $total = (int) $countStmt->fetch()['c'];

        $sql = 'SELECT u.*,
                    (SELECT COUNT(*) FROM reservations r WHERE r.user_id = u.id) AS res_total,
                    (SELECT COUNT(*) FROM reservations r WHERE r.user_id = u.id AND r.status = 1) AS res_active
                FROM users u WHERE ' . $whereSql . '
                ORDER BY u.id DESC LIMIT ' . (int) $pageSize . ' OFFSET ' . (int) $offset;
        $stmt = db()->prepare($sql);
        $stmt->execute($args);
        $rows = $stmt->fetchAll();

        $list = array();
        foreach ($rows as $row) {
            $list[] = array(
                'id'            => (int) $row['id'],
                'phone'         => $row['phone'],
                'name'          => $row['name'],
                'status'        => (int) $row['status'],
                'status_text'   => (int) $row['status'] === 1 ? '正常' : '已禁用',
                'res_total'     => (int) $row['res_total'],
                'res_active'    => (int) $row['res_active'],
                'created_at'    => $row['created_at'],
                'last_login_at' => $row['last_login_at'],
            );
        }

        json_ok(array(
            'list'      => $list,
            'total'     => $total,
            'page'      => $page,
            'page_size' => $pageSize,
            'pages'     => $total > 0 ? (int) ceil($total / $pageSize) : 1,
        ));
        break;

    /* ---------------- 启用 / 禁用用户 ---------------- */
    case 'user_status':
        $id     = (int) param('id', 0);
        $status = (int) param('status', 0);
        if ($id <= 0) {
            json_err('参数不正确');
        }
        if ($status !== 0 && $status !== 1) {
            json_err('状态值不正确');
        }
        $upd = db()->prepare('UPDATE users SET status = ? WHERE id = ?');
        $upd->execute(array($status, $id));
        if ($upd->rowCount() < 1) {
            json_err('用户不存在或状态未变化', 404, 404);
        }
        json_ok(array('id' => $id, 'status' => $status), $status === 1 ? '用户已启用' : '用户已禁用');
        break;

    /* ---------------- 编辑用户（姓名 / 手机号 / 状态 / 注册时间） ---------------- */
    case 'user_update':
        $id    = (int) param('id', 0);
        $name  = trim((string) param('name', ''));
        $phone = trim((string) param('phone', ''));

        if ($id <= 0) {
            json_err('参数不正确');
        }
        if (!preg_match('/^1[3-9]\d{9}$/', $phone)) {
            json_err('请输入正确的 11 位手机号');
        }
        $name = str_limit(strip_tags($name), 20);
        if ($name === '') {
            json_err('姓名不能为空');
        }

        // 状态：不传则不修改，传值必须为 0 / 1
        $statusRaw = param('status', null);
        $status    = null;
        if ($statusRaw !== null && $statusRaw !== '') {
            $status = (int) $statusRaw;
            if ($status !== 0 && $status !== 1) {
                json_err('状态值不正确');
            }
        }

        // 注册时间：不传或留空则不修改
        $createdAt = normalize_dt((string) param('created_at', ''));

        $stmt = db()->prepare('SELECT id, name, phone, status, created_at FROM users WHERE id = ? LIMIT 1');
        $stmt->execute(array($id));
        $row = $stmt->fetch();
        if (!$row) {
            json_err('用户不存在', 404, 404);
        }

        $dup = db()->prepare('SELECT id FROM users WHERE phone = ? AND id <> ? LIMIT 1');
        $dup->execute(array($phone, $id));
        if ($dup->fetch()) {
            json_err('该手机号已被其他用户使用，请核对后再试', 409, 409);
        }

        $pdo = db();
        try {
            $pdo->beginTransaction();

            $sets = array('name = ?', 'phone = ?');
            $args = array($name, $phone);
            if ($status !== null) {
                $sets[] = 'status = ?';
                $args[] = $status;
            }
            if ($createdAt !== null) {
                $sets[] = 'created_at = ?';
                $args[] = $createdAt;
            }
            $args[] = $id;

            $upd = $pdo->prepare('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = ?');
            $upd->execute($args);

            // 历史预约记录的姓名 / 手机号快照同步更新
            $snap = $pdo->prepare('UPDATE reservations SET user_name = ?, phone = ? WHERE user_id = ?');
            $snap->execute(array($name, $phone, $id));

            $pdo->commit();
        } catch (PDOException $ex) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            if ((string) $ex->getCode() === '23000') {
                json_err('该手机号已被其他用户使用，请核对后再试', 409, 409);
            }
            json_err('修改用户失败：' . $ex->getMessage());
        }

        $newStatus = $status === null ? (int) $row['status'] : $status;
        $newCreated = $createdAt === null ? $row['created_at'] : $createdAt;

        json_ok(array(
            'id'         => $id,
            'name'       => $name,
            'phone'      => $phone,
            'status'     => $newStatus,
            'created_at' => $newCreated,
        ), '用户信息已更新');
        break;

    /* ---------------- 删除用户 ---------------- */
    case 'user_delete':
        $id = (int) param('id', 0);
        if ($id <= 0) {
            json_err('参数不正确');
        }
        $pdo = db();
        try {
            $pdo->beginTransaction();
            $del1 = $pdo->prepare('DELETE FROM reservations WHERE user_id = ?');
            $del1->execute(array($id));
            $del2 = $pdo->prepare('DELETE FROM users WHERE id = ?');
            $del2->execute(array($id));
            if ($del2->rowCount() < 1) {
                $pdo->rollBack();
                json_err('用户不存在或已被删除', 404, 404);
            }
            $pdo->commit();
        } catch (PDOException $ex) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            json_err('删除用户失败：' . $ex->getMessage());
        }
        json_ok(array('id' => $id), '用户及其预约记录已删除');
        break;

    /* ---------------- 保存公告 ---------------- */
    case 'announcement_save':
        $content = (string) param('content', '');
        $content = strip_tags($content);
        $content = trim($content);
        $len = function_exists('mb_strlen') ? mb_strlen($content, 'UTF-8') : strlen($content);
        if ($len > 500) {
            json_err('公告内容不能超过 500 个字符');
        }
        write_setting('announcement', $content);
        json_ok(array('announcement' => $content), '公告已保存');
        break;

    /* ---------------- 维护时段 ---------------- */
    case 'maintenance_list':
        $rows = db()->query('SELECT * FROM maintenance ORDER BY start_time DESC LIMIT 200')->fetchAll();
        $list = array();
        foreach ($rows as $row) {
            $list[] = array(
                'id'         => (int) $row['id'],
                'title'      => $row['title'],
                'start_time' => $row['start_time'],
                'end_time'   => $row['end_time'],
                'remark'     => $row['remark'],
                'created_at' => $row['created_at'],
                'expired'    => ($row['end_time'] <= date('Y-m-d H:i:s')),
            );
        }
        json_ok(array('list' => $list));
        break;

    case 'maintenance_add':
        $title = trim((string) param('title', '系统维护'));
        $start = normalize_dt((string) param('start_time', ''));
        $end   = normalize_dt((string) param('end_time', ''));
        $remark = trim((string) param('remark', ''));

        if ($title === '') {
            $title = '系统维护';
        }
        $title = str_limit(strip_tags($title), 100);
        if ($start === null || $end === null) {
            json_err('维护开始 / 结束时间格式不正确');
        }
        if ($start >= $end) {
            json_err('维护结束时间必须晚于开始时间');
        }
        if ($end <= date('Y-m-d H:i:s')) {
            json_err('维护结束时间不能早于当前时间');
        }

        $stmt = db()->prepare('SELECT id, title, start_time, end_time FROM maintenance
                               WHERE start_time < ? AND end_time > ? LIMIT 1');
        $stmt->execute(array($end, $start));
        $overlap = $stmt->fetch();
        if ($overlap) {
            json_err('与已有维护时段重叠：' . $overlap['start_time'] . ' ~ ' . $overlap['end_time'] . '（' . $overlap['title'] . '）');
        }

        $ins = db()->prepare('INSERT INTO maintenance (title, start_time, end_time, remark, created_at) VALUES (?, ?, ?, ?, NOW())');
        $ins->execute(array($title, $start, $end, str_limit(strip_tags($remark), 200)));

        $cnt = db()->prepare('SELECT COUNT(*) AS c FROM reservations WHERE status = 1 AND start_time < ? AND end_time > ?');
        $cnt->execute(array($end, $start));
        $affected = (int) $cnt->fetch()['c'];

        json_ok(array(
            'id'             => (int) db()->lastInsertId(),
            'affected_count' => $affected,
        ), $affected > 0
            ? '维护时段已保存，注意：该时段已有 ' . $affected . ' 条预约，请自行联系相关用户调整'
            : '维护时段已保存，该时段不可再被预约');
        break;

    case 'maintenance_delete':
        $id = (int) param('id', 0);
        if ($id <= 0) {
            json_err('参数不正确');
        }
        $del = db()->prepare('DELETE FROM maintenance WHERE id = ?');
        $del->execute(array($id));
        if ($del->rowCount() < 1) {
            json_err('维护记录不存在', 404, 404);
        }
        json_ok(array('id' => $id), '维护时段已删除');
        break;

    /* ---------------- 修改管理员密码 ---------------- */
    case 'password_change':
        $old = (string) param('old_password', '');
        $new = (string) param('new_password', '');
        if ($new === '' || strlen($new) < 6) {
            json_err('新密码不能少于 6 位');
        }
        $stmt = db()->prepare('SELECT password FROM admins WHERE id = ? LIMIT 1');
        $stmt->execute(array((int) $admin['id']));
        $row = $stmt->fetch();
        if (!$row || !password_verify($old, $row['password'])) {
            json_err('原密码不正确');
        }
        $upd = db()->prepare('UPDATE admins SET password = ? WHERE id = ?');
        $upd->execute(array(password_hash($new, PASSWORD_DEFAULT), (int) $admin['id']));
        json_ok(array(), '密码已修改，请重新登录');
        break;

    default:
        json_err('未知的 action：' . $action);
}

/* =========================================================
 * 辅助函数
 * ======================================================= */

function admin_date_param($key)
{
    $v = trim((string) param($key, ''));
    if ($v === '') {
        return '';
    }
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $v)) {
        return '';
    }
    return $v;
}

function admin_status_param()
{
    $v = param('status', '');
    if ($v === '' || $v === null) {
        return '';
    }
    $v = (int) $v;
    if ($v === 0 || $v === 1) {
        return (string) $v;
    }
    return '';
}

function admin_build_filters(array $filters)
{
    $where = array('1=1');
    $args  = array();
    if ($filters['date_from'] !== '') {
        $where[] = 'start_time >= ?';
        $args[]  = $filters['date_from'] . ' 00:00:00';
    }
    if ($filters['date_to'] !== '') {
        $where[] = 'start_time <= ?';
        $args[]  = $filters['date_to'] . ' 23:59:59';
    }
    if ($filters['phone'] !== '') {
        $where[] = 'phone LIKE ?';
        $args[]  = '%' . $filters['phone'] . '%';
    }
    if ($filters['status'] !== '') {
        $where[] = 'status = ?';
        $args[]  = (int) $filters['status'];
    }
    return array(implode(' AND ', $where), $args);
}

/* =========================================================
   录播教室预约管理系统 · 前端脚本
   页面：login(index.php) / install(install.php) / dashboard / admin
   依赖：Bootstrap 5、FullCalendar 6（仅看板页）
   ========================================================= */
(function () {
    'use strict';

    /* =====================================================
     * 一、基础工具
     * ===================================================== */

    function $(selector, root) {
        return (root || document).querySelector(selector);
    }

    function $all(selector, root) {
        return Array.prototype.slice.call((root || document).querySelectorAll(selector));
    }

    function esc(value) {
        return String(value === null || value === undefined ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function pad(n) {
        return String(n).padStart(2, '0');
    }

    function toLocalInput(date) {
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
            'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    }

    function fmtDateParam(date) {
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
            ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':00';
    }

    function fmtDT(str) {
        if (!str) {
            return '-';
        }
        if (str instanceof Date) {
            return str.getFullYear() + '-' + pad(str.getMonth() + 1) + '-' + pad(str.getDate()) +
                ' ' + pad(str.getHours()) + ':' + pad(str.getMinutes());
        }
        return String(str).replace('T', ' ').slice(0, 16);
    }

    function fmtRange(start, end) {
        const s = fmtDT(start);
        const e = fmtDT(end);
        const sameDay = s.slice(0, 10) === e.slice(0, 10);
        return sameDay ? (s + ' ~ ' + e.slice(11)) : (s + ' ~ ' + e);
    }

    function busy(button, isBusy, busyText) {
        if (!button) {
            return;
        }
        if (isBusy) {
            button.dataset.originalText = button.innerHTML;
            button.disabled = true;
            button.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>' + (busyText || '处理中…');
        } else {
            button.disabled = false;
            if (button.dataset.originalText) {
                button.innerHTML = button.dataset.originalText;
                delete button.dataset.originalText;
            }
        }
    }

    function showAlert(selector, message) {
        const el = $(selector);
        if (!el) {
            return;
        }
        el.textContent = message;
        el.classList.remove('d-none');
    }

    function hideAlert(selector) {
        const el = $(selector);
        if (el) {
            el.classList.add('d-none');
        }
    }

    /* ---------------- 请求封装 ---------------- */

    const api = {
        request: function (url, options) {
            return fetch(url, options).then(function (res) {
                return res.text().then(function (text) {
                    let json = null;
                    try {
                        json = JSON.parse(text);
                    } catch (e) {
                        throw new Error('服务器返回了非 JSON 内容（HTTP ' + res.status + '）：' + text.slice(0, 150));
                    }
                    if (!json || json.code !== 0) {
                        const err = new Error((json && json.msg) || ('请求失败（HTTP ' + res.status + '）'));
                        err.code = json ? json.code : res.status;
                        err.payload = json;
                        throw err;
                    }
                    return json;
                });
            });
        },
        post: function (url, data) {
            return api.request(url, {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data || {})
            });
        },
        get: function (url, params) {
            const parts = [];
            if (params) {
                Object.keys(params).forEach(function (key) {
                    const val = params[key];
                    if (val === undefined || val === null || val === '') {
                        return;
                    }
                    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(val));
                });
            }
            return api.request(url + (parts.length ? '?' + parts.join('&') : ''), {
                method: 'GET',
                credentials: 'same-origin'
            });
        }
    };

    /* ---------------- Toast ---------------- */

    let toastBox = null;

    function toast(message, type) {
        if (typeof bootstrap === 'undefined' || !bootstrap.Toast) {
            window.alert(message);
            return;
        }
        if (!toastBox) {
            toastBox = document.createElement('div');
            toastBox.className = 'toast-container position-fixed top-0 end-0 p-3';
            document.body.appendChild(toastBox);
        }
        const el = document.createElement('div');
        el.className = 'toast align-items-center text-bg-' + (type || 'primary') + ' border-0';
        el.setAttribute('role', 'alert');
        el.innerHTML = '<div class="d-flex"><div class="toast-body">' + esc(message) +
            '</div><button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="关闭"></button></div>';
        toastBox.appendChild(el);
        const instance = new bootstrap.Toast(el, { delay: 3200 });
        el.addEventListener('hidden.bs.toast', function () {
            el.remove();
        });
        instance.show();
    }

    /* ---------------- 二次确认弹窗 ---------------- */

    function confirmDialog(options) {
        const opts = options || {};
        return new Promise(function (resolve) {
            const wrap = document.createElement('div');
            wrap.className = 'modal fade';
            wrap.setAttribute('tabindex', '-1');
            wrap.innerHTML =
                '<div class="modal-dialog modal-dialog-centered modal-sm">' +
                '<div class="modal-content">' +
                '<div class="modal-header">' +
                '<h6 class="modal-title">' + esc(opts.title || '请确认') + '</h6>' +
                '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="关闭"></button>' +
                '</div>' +
                '<div class="modal-body small">' + esc(opts.text || '确定执行该操作吗？') + '</div>' +
                '<div class="modal-footer">' +
                '<button type="button" class="btn btn-light btn-sm" data-bs-dismiss="modal">再想想</button>' +
                '<button type="button" class="btn btn-sm ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-confirm-ok>' +
                esc(opts.okText || '确定') + '</button>' +
                '</div></div></div>';
            document.body.appendChild(wrap);

            const modal = new bootstrap.Modal(wrap, { backdrop: 'static' });
            let result = false;

            wrap.querySelector('[data-confirm-ok]').addEventListener('click', function () {
                result = true;
                modal.hide();
            });
            wrap.addEventListener('hidden.bs.modal', function () {
                wrap.remove();
                resolve(result);
            });

            modal.show();
        });
    }

    /* =====================================================
     * 二、登录页
     * ===================================================== */

    function initLogin() {
        const form = $('#loginForm');
        if (!form) {
            return;
        }

        const phoneInput = $('#phone');
        if (phoneInput) {
            phoneInput.addEventListener('input', function () {
                phoneInput.value = phoneInput.value.replace(/\D/g, '').slice(0, 11);
            });
        }

        form.addEventListener('submit', function (event) {
            event.preventDefault();
            hideAlert('#loginAlert');

            const phone = ($('#phone').value || '').trim();
            const name = ($('#name').value || '').trim();

            if (!/^1[3-9]\d{9}$/.test(phone)) {
                showAlert('#loginAlert', '请输入正确的 11 位手机号');
                $('#phone').focus();
                return;
            }

            const btn = $('#loginBtn');
            busy(btn, true, '登录中…');

            api.post('api/login.php', { action: 'user', phone: phone, name: name })
                .then(function () {
                    window.location.href = 'dashboard.php';
                })
                .catch(function (err) {
                    busy(btn, false);
                    showAlert('#loginAlert', err.message);
                });
        });
    }

    /* =====================================================
     * 三、安装页
     * ===================================================== */

    const INSTALL_STEPS = [
        { step: 1, label: '连接数据库' },
        { step: 2, label: '创建数据表' },
        { step: 3, label: '写入管理员账号' },
        { step: 4, label: '写入基础配置' },
        { step: 5, label: '生成 install.lock' }
    ];

    function installPayload() {
        return {
            site_name: ($('#site_name').value || '').trim(),
            db_host: ($('#db_host').value || '').trim(),
            db_port: ($('#db_port').value || '3306').trim(),
            db_name: ($('#db_name').value || '').trim(),
            db_user: ($('#db_user').value || '').trim(),
            db_pass: $('#db_pass').value || '',
            admin_user: ($('#admin_user').value || '').trim(),
            admin_pass: $('#admin_pass').value || ''
        };
    }

    function validateInstall(payload) {
        if (!payload.site_name) {
            return '请填写网站名称';
        }
        if (!payload.db_host) {
            return '请填写数据库地址';
        }
        if (!payload.db_name) {
            return '请填写数据库名（需先在宝塔面板创建）';
        }
        if (!payload.db_user) {
            return '请填写数据库用户名';
        }
        if (!payload.admin_user || payload.admin_user.length < 3) {
            return '管理员账号至少 3 位';
        }
        if (!payload.admin_pass || payload.admin_pass.length < 6) {
            return '管理员密码至少 6 位';
        }
        return null;
    }

    function initInstall() {
        const form = $('#installForm');
        if (!form) {
            return;
        }

        const testBtn = $('#testBtn');
        const installBtn = $('#installBtn');
        const logBox = $('#installLog');
        const progressBar = $('#installProgress');
        const closeBtn = $('#installCloseBtn');

        /* ---------- 测试连接 ---------- */
        testBtn.addEventListener('click', function () {
            hideAlert('#installAlert');
            const payload = installPayload();
            const err = validateInstall(payload);
            if (err) {
                showAlert('#installAlert', err);
                return;
            }

            const modalEl = $('#testModal');
            const body = $('#testModalBody');
            body.innerHTML = '<div class="d-flex align-items-center gap-2 text-muted"><span class="spinner-border spinner-border-sm"></span>正在连接数据库…</div>';
            const modal = new bootstrap.Modal(modalEl);
            modal.show();

            api.post('api/test_db.php', payload)
                .then(function (res) {
                    body.innerHTML = '<div class="alert alert-success mb-0"><strong>✓ 连接成功</strong><br>' + esc(res.data.message) + '</div>';
                })
                .catch(function (e) {
                    body.innerHTML = '<div class="alert alert-danger mb-0"><strong>✗ 连接失败</strong><br>' + esc(e.message) + '</div>';
                });
        });

        /* ---------- 初始化系统 ---------- */
        form.addEventListener('submit', function (event) {
            event.preventDefault();
            hideAlert('#installAlert');

            const payload = installPayload();
            const err = validateInstall(payload);
            if (err) {
                showAlert('#installAlert', err);
                return;
            }

            logBox.innerHTML = '';
            progressBar.style.width = '0%';
            progressBar.classList.remove('bg-danger', 'bg-success');
            progressBar.classList.add('progress-bar-animated');
            closeBtn.disabled = true;
            busy(installBtn, true, '安装中…');

            const modal = new bootstrap.Modal($('#installModal'), { backdrop: 'static', keyboard: false });
            modal.show();

            runInstallSteps(payload, logBox, progressBar, closeBtn, installBtn);
        });
    }

    function appendLog(logBox, text, cls) {
        const line = document.createElement('div');
        line.className = 'log-line ' + (cls || '');
        line.textContent = text;
        logBox.appendChild(line);
        logBox.scrollTop = logBox.scrollHeight;
        return line;
    }

    async function runInstallSteps(payload, logBox, progressBar, closeBtn, installBtn) {
        for (let i = 0; i < INSTALL_STEPS.length; i++) {
            const item = INSTALL_STEPS[i];
            const prefix = '[' + item.step + '/5] ';
            const pending = appendLog(logBox, '⏳ ' + prefix + item.label + ' …', 'log-pending');

            try {
                const res = await api.post('api/install.php', Object.assign({ step: item.step }, payload));
                pending.className = 'log-line log-ok';
                pending.textContent = '✓ ' + prefix + (res.data.label || item.label) + '：' + (res.data.detail || '完成');
                progressBar.style.width = Math.round((item.step / 5) * 100) + '%';
            } catch (e) {
                pending.className = 'log-line log-err';
                pending.textContent = '✗ ' + prefix + item.label + '失败：' + e.message;
                appendLog(logBox, '安装已中止，请根据提示修正后重新点击“初始化系统”（已完成的步骤会自动跳过）。', 'log-err');
                progressBar.classList.remove('progress-bar-animated');
                progressBar.classList.remove('bg-success');
                progressBar.classList.add('bg-danger');
                closeBtn.disabled = false;
                busy(installBtn, false);
                return;
            }
        }

        progressBar.style.width = '100%';
        progressBar.classList.remove('progress-bar-animated');
        progressBar.classList.remove('bg-danger');
        progressBar.classList.add('bg-success');
        appendLog(logBox, '✅ 安装完成！3 秒后自动跳转到登录页…', 'log-done');
        closeBtn.disabled = false;

        window.setTimeout(function () {
            window.location.href = 'index.php';
        }, 3000);
    }

    /* =====================================================
     * 四、用户看板
     * ===================================================== */

    function initDashboard() {
        const calendarEl = $('#calendar');
        if (!calendarEl) {
            return;
        }

        const isMobile = window.matchMedia('(max-width: 767.98px)').matches;
        let calendar = null;
        let currentEventProps = null;
        let currentConflict = null;
        let currentDetail = null;
        let bookEditId = 0;

        /* ---------- 日历初始化 ---------- */
        if (typeof FullCalendar === 'undefined') {
            calendarEl.innerHTML = '<div class="empty-state"><span class="emoji">📅</span>' +
                '日历组件加载失败：服务器无法访问 cdn.jsdelivr.net。<br>请将 FullCalendar 下载到本地，或更换可用的 CDN。</div>';
        } else {
            const calendarOptions = {
                initialView: isMobile ? 'listWeek' : 'dayGridMonth',
                locale: 'zh-cn',
                height: 'auto',
                firstDay: 1,
                fixedWeekCount: false,
                dayMaxEvents: 3,
                headerToolbar: isMobile
                    ? { left: 'prev,next', center: 'title', right: '' }
                    : { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,listWeek' },
                buttonText: {
                    today: '今天',
                    month: '月',
                    week: '周',
                    list: '列表'
                },
                eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
                slotMinTime: '07:00:00',
                slotMaxTime: '23:00:00',
                allDayText: '全天',
                noEventsText: isMobile ? '本周暂无预约，点击上方「立即预约」' : '暂无预约',
                moreLinkContent: function (args) {
                    return '还有 ' + args.num + ' 条';
                },
                events: function (info, successCallback, failureCallback) {
                    api.get('api/get_reservations.php', {
                        mode: 'calendar',
                        from: fmtDateParam(info.start),
                        to: fmtDateParam(info.end)
                    }).then(function (res) {
                        let events = res.data.events || [];
                        // 列表视图不显示背景事件，手机端把维护时段转成普通红色事件，避免看不到
                        if (isMobile) {
                            events = events.map(function (ev) {
                                if (ev.extendedProps && ev.extendedProps.type === 'maintenance') {
                                    const copy = Object.assign({}, ev);
                                    copy.display = 'block';
                                    copy.textColor = '#ffffff';
                                    copy.backgroundColor = '#ef4444';
                                    copy.borderColor = '#ef4444';
                                    return copy;
                                }
                                return ev;
                            });
                        }
                        successCallback(events);
                    }).catch(function (err) {
                        failureCallback(err);
                        toast(err.message, 'danger');
                    });
                },
                eventClick: function (info) {
                    info.jsEvent.preventDefault();
                    openEventDetail(info.event);
                }
            };

            if (isMobile) {
                // 手机端只提供列表视图（不显示月视图），标题使用列表默认的日期区间
                calendarOptions.listDayFormat = { month: 'numeric', day: 'numeric', weekday: 'short' };
            } else {
                calendarOptions.dayHeaderFormat = { weekday: 'short' };
                calendarOptions.titleFormat = { year: 'numeric', month: 'long' };
            }

            calendar = new FullCalendar.Calendar(calendarEl, calendarOptions);
            calendar.render();
        }

        /* ---------- 预约弹窗 ---------- */
        const bookModalEl = $('#bookModal');
        const bookModal = new bootstrap.Modal(bookModalEl);
        const detailModalEl = $('#detailModal');
        const detailModal = new bootstrap.Modal(detailModalEl);

        /* ---------- 冲突提示：冲突日程可直接查看 ---------- */
        function hideConflict() {
            currentConflict = null;
            const box = $('#conflictBox');
            if (box) {
                box.classList.add('d-none');
            }
        }

        function showConflict(conflict) {
            currentConflict = conflict;
            const box = $('#conflictBox');
            if (!box) {
                return;
            }

            $('#conflictWhen').textContent = fmtRange(conflict.start_time, conflict.end_time);

            let info = '';
            if (conflict.type === 'maintenance') {
                info = '<div><span class="text-muted">类型：</span>维护时段</div>' +
                    '<div><span class="text-muted">标题：</span>' + esc(conflict.title || '系统维护') + '</div>' +
                    (conflict.remark ? '<div><span class="text-muted">说明：</span>' + esc(conflict.remark) + '</div>' : '');
            } else {
                info = '<div><span class="text-muted">预约人：</span>' + esc(conflict.user_name || '-') +
                    (conflict.mine ? ' <span class="badge bg-primary">我</span>' : '') + '</div>' +
                    '<div><span class="text-muted">手机号：</span>' + esc(conflict.phone || '-') + '</div>' +
                    '<div><span class="text-muted">用途：</span>' + esc(conflict.purpose || '-') +
                    (conflict.purpose_extra ? '（' + esc(conflict.purpose_extra) + '）' : '') + '</div>';
            }
            $('#conflictInfo').innerHTML = info +
                '<div class="text-danger mt-1" style="font-size:12px;">该时段不可预约，请调整时间后重新提交</div>';

            const conflictCancelBtn = $('#conflictCancelBtn');
            if (conflictCancelBtn) {
                if (conflict.type === 'reservation' && conflict.can_cancel) {
                    conflictCancelBtn.classList.remove('d-none');
                    conflictCancelBtn.dataset.id = conflict.id;
                } else {
                    conflictCancelBtn.classList.add('d-none');
                }
            }

            box.classList.remove('d-none');
        }

        const conflictGotoBtn = $('#conflictGotoBtn');
        if (conflictGotoBtn) {
            conflictGotoBtn.addEventListener('click', function () {
                if (!currentConflict) {
                    return;
                }
                const conflict = currentConflict;
                const date = new Date(String(conflict.start_time).replace(' ', 'T'));
                bookModal.hide();
                window.setTimeout(function () {
                    if (calendar && !isNaN(date.getTime())) {
                        calendar.gotoDate(date);
                    }
                    flashConflictEvent(conflict);
                }, 280);
            });
        }

        const conflictCancelBtn = $('#conflictCancelBtn');
        if (conflictCancelBtn) {
            conflictCancelBtn.addEventListener('click', function () {
                if (!currentConflict || !currentConflict.id) {
                    return;
                }
                const id = currentConflict.id;
                const self = this;
                confirmDialog({
                    title: '取消冲突预约',
                    text: '确定取消这条预约吗？取消后该时段将释放，可重新提交预约。',
                    okText: '取消该预约',
                    danger: true
                }).then(function (ok) {
                    if (!ok) {
                        return;
                    }
                    busy(self, true, '取消中…');
                    api.post('api/cancel_reservation.php', { id: id }).then(function (res) {
                        busy(self, false);
                        toast(res.msg || '已取消', 'success');
                        hideConflict();
                        refreshAll();
                    }).catch(function (err) {
                        busy(self, false);
                        toast(err.message, 'danger');
                    });
                });
            });
        }

        function flashConflictEvent(conflict, tries) {
            if (!calendar || !conflict) {
                return;
            }
            const remaining = typeof tries === 'number' ? tries : 8;
            const eventId = (conflict.type === 'maintenance' ? 'm' : 'r') + conflict.id;
            const ev = calendar.getEventById(eventId);
            if (ev) {
                ev.setProp('classNames', ['ev-flash']);
                window.setTimeout(function () {
                    if (calendar) {
                        calendar.refetchEvents();
                    }
                }, 2600);
                return;
            }
            // 日历可能正在重新拉取该时间段的数据，稍后重试定位
            if (remaining > 0) {
                window.setTimeout(function () {
                    flashConflictEvent(conflict, remaining - 1);
                }, 400);
            }
        }

        /* ---------- 手机端右下角悬浮「立即预约」按钮 ---------- */
        const fabBook = $('#fabBook');
        if (fabBook) {
            fabBook.addEventListener('click', function () {
                openBookForCreate();
            });
        }

        /* ---------- 个人资料 / 修改手机号 ---------- */
        const profileModalEl = $('#profileModal');
        if (profileModalEl) {
            const profileModal = new bootstrap.Modal(profileModalEl);
            const pageBody = document.body;

            $all('.js-profile').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    $('#profileName').value = pageBody.dataset.userName || '';
                    $('#profilePhone').value = pageBody.dataset.userPhone || '';
                    hideAlert('#profileAlert');
                    profileModal.show();
                });
            });

            $('#profilePhone').addEventListener('input', function () {
                this.value = this.value.replace(/\D/g, '').slice(0, 11);
            });

            $('#profileSaveBtn').addEventListener('click', function () {
                const btn = this;
                const phone = ($('#profilePhone').value || '').trim();

                if (!/^1[3-9]\d{9}$/.test(phone)) {
                    showAlert('#profileAlert', '请输入正确的 11 位手机号');
                    return;
                }
                if (phone === pageBody.dataset.userPhone) {
                    showAlert('#profileAlert', '新手机号与当前手机号相同');
                    return;
                }

                busy(btn, true, '保存中…');
                api.post('api/login.php', { action: 'change_phone', phone: phone })
                    .then(function (res) {
                        busy(btn, false);
                        pageBody.dataset.userPhone = phone;

                        const masked = phone.slice(0, 3) + '****' + phone.slice(-4);
                        const chip = $('#chipPhone');
                        if (chip) {
                            chip.textContent = masked;
                        }
                        const accountPhone = $('#accountPhone');
                        if (accountPhone) {
                            accountPhone.textContent = masked;
                        }

                        profileModal.hide();
                        toast(res.msg || '手机号已修改', 'success');
                        refreshAll();
                    })
                    .catch(function (err) {
                        busy(btn, false);
                        showAlert('#profileAlert', err.message);
                    });
            });
        }

        /* ---------- 公告：手机端过长时点击查看全文 ---------- */
        const announcementBar = $('#announcementBar');
        if (announcementBar) {
            const announcementText = $('#announcementText');
            const announcementMore = $('#btnAnnouncementMore');
            const announcementModalEl = $('#announcementModal');
            const announcementModal = announcementModalEl ? new bootstrap.Modal(announcementModalEl) : null;

            const openAnnouncement = function () {
                if (!announcementModal) {
                    return;
                }
                $('#announcementFullBody').innerHTML = announcementText.innerHTML;
                announcementModal.show();
            };

            if (isMobile && announcementModal) {
                // 内容超过 2 行时才显示「查看全文」，并允许点击公告条直接查看
                if (announcementText.scrollHeight > announcementText.clientHeight + 2) {
                    if (announcementMore) {
                        announcementMore.classList.remove('d-none');
                    }
                    announcementBar.classList.add('is-clickable');
                    announcementBar.addEventListener('click', function (event) {
                        if (event.target.closest('button')) {
                            return;
                        }
                        openAnnouncement();
                    });
                }
                if (announcementMore) {
                    announcementMore.addEventListener('click', openAnnouncement);
                }
            }
        }

        function resetBookForm() {
            const now = new Date();
            now.setSeconds(0, 0);
            const mins = now.getMinutes();
            now.setMinutes(mins < 30 ? 30 : 60);
            const end = new Date(now.getTime() + 2 * 3600 * 1000);

            $('#bookStart').value = toLocalInput(now);
            $('#bookEnd').value = toLocalInput(end);
            $('#bookPurpose').value = '录课';
            $('#bookExtra').value = '';
            $('#bookExtraWrap').classList.add('d-none');
            hideAlert('#bookAlert');
            hideConflict();
        }

        function setBookMode(isEdit) {
            const title = $('#bookModalTitle');
            const submitBtn = $('#bookSubmit');
            if (title) {
                title.textContent = isEdit ? '修改预约' : '预约录播教室';
            }
            if (submitBtn) {
                submitBtn.textContent = isEdit ? '保存修改' : '提交预约';
            }
        }

        function openBookForCreate() {
            bookEditId = 0;
            setBookMode(false);
            resetBookForm();
            bookModal.show();
        }

        function openBookForEdit(data, sourceModal) {
            const id = parseInt(data && data.id, 10) || 0;
            if (!id) {
                return;
            }
            bookEditId = id;
            setBookMode(true);

            $('#bookStart').value = String(data.start_time || '').replace(' ', 'T').slice(0, 16);
            $('#bookEnd').value = String(data.end_time || '').replace(' ', 'T').slice(0, 16);
            $('#bookPurpose').value = data.purpose || '录课';
            $('#bookExtra').value = data.purpose_extra || '';

            const isOther = $('#bookPurpose').value === '其他';
            $('#bookExtraWrap').classList.toggle('d-none', !isOther);
            hideAlert('#bookAlert');
            hideConflict();

            if (sourceModal) {
                sourceModal.hide();
                window.setTimeout(function () {
                    bookModal.show();
                }, 240);
            } else {
                bookModal.show();
            }
        }

        $('#btnBook').addEventListener('click', function () {
            openBookForCreate();
        });

        $('#bookPurpose').addEventListener('change', function () {
            const isOther = this.value === '其他';
            $('#bookExtraWrap').classList.toggle('d-none', !isOther);
            if (!isOther) {
                $('#bookExtra').value = '';
            }
        });

        $('#bookForm').addEventListener('submit', function (event) {
            event.preventDefault();
            hideAlert('#bookAlert');
            hideConflict();

            const start = $('#bookStart').value;
            const end = $('#bookEnd').value;
            const purpose = $('#bookPurpose').value;
            const extra = ($('#bookExtra').value || '').trim();

            if (!start || !end) {
                showAlert('#bookAlert', '请选择开始时间和结束时间');
                return;
            }
            if (new Date(start) >= new Date(end)) {
                showAlert('#bookAlert', '结束时间必须晚于开始时间');
                return;
            }
            if (purpose === '其他' && !extra) {
                showAlert('#bookAlert', '用途选择“其他”时，必须填写补充说明');
                return;
            }

            const btn = $('#bookSubmit');
            busy(btn, true, bookEditId > 0 ? '保存中…' : '提交中…');

            const payload = {
                start_time: start,
                end_time: end,
                purpose: purpose,
                purpose_extra: extra
            };
            if (bookEditId > 0) {
                payload.id = bookEditId;
            }

            api.post('api/add_reservation.php', payload)
                .then(function (res) {
                    busy(btn, false);
                    bookEditId = 0;
                    setBookMode(false);
                    bookModal.hide();
                    toast(res.msg || '预约成功', 'success');
                    refreshAll();
                }).catch(function (err) {
                    busy(btn, false);
                    const payloadErr = err.payload || {};
                    const conflict = payloadErr.data && payloadErr.data.conflict ? payloadErr.data.conflict : null;
                    if (conflict) {
                        // 冲突时用「冲突日程」卡片代替提示条，信息更完整
                        showConflict(conflict);
                    } else {
                        showAlert('#bookAlert', err.message);
                    }
                });
        });

        /* ---------- 详情弹窗 ---------- */
        function renderDetail(reservation) {
            const body = $('#detailBody');
            const detailCancelBtn = $('#detailCancelBtn');
            const detailEditBtn = $('#detailEditBtn');
            currentDetail = reservation;

            const statusBadge = reservation.status === 1
                ? '<span class="badge bg-success">已预约</span>'
                : '<span class="badge bg-secondary">已取消</span>';

            body.innerHTML =
                '<dl class="row mb-0 detail-list">' +
                '<dt class="col-4">预约人</dt><dd class="col-8">' + esc(reservation.user_name || '-') +
                (reservation.mine ? ' <span class="badge bg-primary">我</span>' : '') + '</dd>' +
                '<dt class="col-4">手机号</dt><dd class="col-8">' + esc(reservation.phone || '-') + '</dd>' +
                '<dt class="col-4">用途</dt><dd class="col-8">' + esc(reservation.purpose || '-') + '</dd>' +
                (reservation.purpose_extra
                    ? '<dt class="col-4">补充说明</dt><dd class="col-8">' + esc(reservation.purpose_extra) + '</dd>'
                    : '') +
                '<dt class="col-4">时间段</dt><dd class="col-8">' + esc(fmtRange(reservation.start_time, reservation.end_time)) + '</dd>' +
                '<dt class="col-4">状态</dt><dd class="col-8">' + statusBadge + '</dd>' +
                (reservation.admin_modified
                    ? '<dt class="col-4">管理员修改</dt><dd class="col-8">' +
                    '<span class="badge bg-warning text-dark">已修改</span> ' +
                    esc(fmtDT(reservation.admin_modified_at)) +
                    (reservation.admin_modified_by ? '（' + esc(reservation.admin_modified_by) + '）' : '') +
                    (reservation.admin_note
                        ? '<div class="text-muted small mt-1">说明：' + esc(reservation.admin_note) + '</div>'
                        : '') +
                    '</dd>'
                    : '') +
                '<dt class="col-4">提交时间</dt><dd class="col-8">' + esc(fmtDT(reservation.created_at)) + '</dd>' +
                (reservation.cancelled_at
                    ? '<dt class="col-4">取消时间</dt><dd class="col-8">' + esc(fmtDT(reservation.cancelled_at)) + '</dd>'
                    : '') +
                (reservation.cancel_reason
                    ? '<dt class="col-4">取消原因</dt><dd class="col-8">' + esc(reservation.cancel_reason) + '</dd>'
                    : '') +
                '</dl>';

            if (reservation.can_cancel) {
                detailCancelBtn.classList.remove('d-none');
                detailCancelBtn.dataset.id = reservation.id;
            } else {
                detailCancelBtn.classList.add('d-none');
                detailCancelBtn.removeAttribute('data-id');
            }
            if (detailEditBtn) {
                if (reservation.can_edit) {
                    detailEditBtn.classList.remove('d-none');
                } else {
                    detailEditBtn.classList.add('d-none');
                }
            }
        }

        function openEventDetail(event) {
            const props = event.extendedProps || {};
            currentEventProps = props;
            currentDetail = null;
            const body = $('#detailBody');
            $('#detailCancelBtn').classList.add('d-none');
            if ($('#detailEditBtn')) {
                $('#detailEditBtn').classList.add('d-none');
            }

            if (props.type === 'maintenance') {
                body.innerHTML =
                    '<dl class="row mb-0 detail-list">' +
                    '<dt class="col-4">类型</dt><dd class="col-8"><span class="badge bg-danger">维护时段</span></dd>' +
                    '<dt class="col-4">标题</dt><dd class="col-8">' + esc(event.title.replace(/^维护：/, '')) + '</dd>' +
                    '<dt class="col-4">时间</dt><dd class="col-8">' + esc(fmtRange(event.start, event.end)) + '</dd>' +
                    '<dt class="col-4">说明</dt><dd class="col-8">' + esc(props.remark || '—') + '</dd>' +
                    '<dt class="col-4">提示</dt><dd class="col-8 text-danger">该时段不可预约</dd>' +
                    '</dl>';
                detailModal.show();
                return;
            }

            // 先占位，再向服务器拉取完整信息（含他人预约的全部字段）
            body.innerHTML = '<div class="text-center text-muted py-3">' +
                '<span class="spinner-border spinner-border-sm me-2"></span>加载预约详情…</div>';
            detailModal.show();

            api.get('api/get_reservations.php', { mode: 'detail', id: props.rid })
                .then(function (res) {
                    renderDetail(res.data.reservation);
                })
                .catch(function (err) {
                    body.innerHTML = '<div class="text-danger small py-2">详情加载失败：' + esc(err.message) + '</div>';
                });
        }

        $('#detailCancelBtn').addEventListener('click', function () {
            const id = this.dataset.id;
            const self = this;
            confirmDialog({
                title: '取消预约',
                text: '确定取消这条预约吗？取消后该时段将释放给其他老师。',
                okText: '确定取消',
                danger: true
            }).then(function (ok) {
                if (!ok) {
                    return;
                }
                busy(self, true, '取消中…');
                api.post('api/cancel_reservation.php', { id: id }).then(function (res) {
                    busy(self, false);
                    detailModal.hide();
                    toast(res.msg || '已取消', 'success');
                    refreshAll();
                }).catch(function (err) {
                    busy(self, false);
                    toast(err.message, 'danger');
                });
            });
        });

        /* ---------- 修改预约（详情弹窗入口） ---------- */
        const detailEditBtnEl = $('#detailEditBtn');
        if (detailEditBtnEl) {
            detailEditBtnEl.addEventListener('click', function () {
                if (!currentDetail) {
                    return;
                }
                openBookForEdit(currentDetail, detailModal);
            });
        }

        /* ---------- 我的预约 ---------- */
        function loadMine() {            const box = $('#mineList');
            api.get('api/get_reservations.php', { mode: 'mine' }).then(function (res) {
                const list = res.data.list || [];
                $('#mineCount').textContent = list.length;
                if (!list.length) {
                    box.innerHTML = '<div class="empty-state"><span class="emoji">🗓️</span>还没有预约记录<br>点击右上角“去预约”开始吧</div>';
                    return;
                }
                box.innerHTML = list.map(function (item) {
                    const isActive = item.status === 1;
                    const badge = isActive
                        ? '<span class="badge bg-success">' + esc(item.status_text) + '</span>'
                        : '<span class="badge bg-secondary">' + esc(item.status_text) + '</span>';
                    let actions = '';
                    if (item.can_edit || item.can_cancel) {
                        actions = '<span class="d-flex gap-3">' +
                            (item.can_edit
                                ? '<button type="button" class="btn btn-link btn-sm text-primary p-0" data-edit="' + item.id + '">修改</button>'
                                : '') +
                            (item.can_cancel
                                ? '<button type="button" class="btn btn-link btn-sm text-danger p-0" data-cancel="' + item.id + '">取消</button>'
                                : '') +
                            '</span>';
                    }
                    return '<div class="mine-item' + (isActive ? '' : ' is-cancelled') + '">' +
                        '<div class="d-flex justify-content-between align-items-center mb-1">' +
                        '<span class="fw-semibold small">' + esc(item.purpose_text) + '</span>' + badge +
                        '</div>' +
                        '<div class="mine-time">' + esc(fmtRange(item.start_time, item.end_time)) + '</div>' +
                        (item.admin_modified
                            ? '<div class="admin-mark">✎ 管理员已修改' +
                            (item.admin_note ? '：' + esc(item.admin_note) : '') + '</div>'
                            : '') +
                        '<div class="d-flex justify-content-between align-items-center mt-2">' +
                        '<span class="text-muted" style="font-size:12px;">提交于 ' + esc(fmtDT(item.created_at)) + '</span>' +
                        actions +
                        '</div>' +
                        '</div>';
                }).join('');
            }).catch(function (err) {
                box.innerHTML = '<div class="empty-state text-danger">加载失败：' + esc(err.message) + '</div>';
            });
        }

        $('#mineList').addEventListener('click', function (event) {
            const editBtn = event.target.closest('[data-edit]');
            if (editBtn) {
                const editIdValue = editBtn.dataset.edit;
                busy(editBtn, true, '加载中…');
                api.get('api/get_reservations.php', { mode: 'detail', id: editIdValue }).then(function (res) {
                    busy(editBtn, false);
                    openBookForEdit(res.data.reservation);
                }).catch(function (err) {
                    busy(editBtn, false);
                    toast(err.message, 'danger');
                });
                return;
            }

            const btn = event.target.closest('[data-cancel]');
            if (!btn) {
                return;
            }
            const id = btn.dataset.cancel;
            confirmDialog({
                title: '取消预约',
                text: '确定取消这条预约吗？取消后该时段将释放给其他老师。',
                okText: '确定取消',
                danger: true
            }).then(function (ok) {
                if (!ok) {
                    return;
                }
                busy(btn, true, '取消中…');
                api.post('api/cancel_reservation.php', { id: id }).then(function (res) {
                    toast(res.msg || '已取消', 'success');
                    refreshAll();
                }).catch(function (err) {
                    busy(btn, false);
                    toast(err.message, 'danger');
                });
            });
        });

        /* ---------- 退出登录 ---------- */
        $all('.js-logout').forEach(function (btn) {
            btn.addEventListener('click', function () {
                api.post('api/login.php', { action: 'logout', role: 'user' }).then(function () {
                    window.location.href = 'index.php';
                }).catch(function () {
                    window.location.href = 'index.php';
                });
            });
        });

        function refreshAll() {
            if (calendar) {
                calendar.refetchEvents();
            }
            loadMine();
        }

        loadMine();
    }

    /* =====================================================
     * 五、管理员后台
     * ===================================================== */

    function initAdmin() {
        const logged = document.body.dataset.logged === '1';

        if (!logged) {
            const form = $('#adminLoginForm');
            if (!form) {
                return;
            }
            form.addEventListener('submit', function (event) {
                event.preventDefault();
                hideAlert('#adminLoginAlert');

                const username = ($('#adminUsername').value || '').trim();
                const password = $('#adminPassword').value || '';
                if (!username || !password) {
                    showAlert('#adminLoginAlert', '请输入账号和密码');
                    return;
                }

                const btn = $('#adminLoginBtn');
                busy(btn, true, '登录中…');

                api.post('api/login.php', { action: 'admin', username: username, password: password })
                    .then(function () {
                        window.location.reload();
                    })
                    .catch(function (err) {
                        busy(btn, false);
                        showAlert('#adminLoginAlert', err.message);
                    });
            });
            return;
        }

        /* ---------------- 状态 ---------------- */
        const state = {
            resPage: 1,
            userPage: 1
        };

        /* ---------------- 统计 ---------------- */
        function loadStats() {
            api.get('api/admin_api.php', { action: 'stats' }).then(function (res) {
                const d = res.data;
                $('#statActive').textContent = d.active_reservations;
                $('#statToday').textContent = d.today_reservations;
                $('#statTotal').textContent = d.total_reservations;
                $('#statUsers').textContent = d.users_total;
                if (!$('#announcementText').dataset.loaded) {
                    $('#announcementText').value = d.announcement || '';
                    $('#announcementText').dataset.loaded = '1';
                    updateAnnouncementLen();
                }
            }).catch(function (err) {
                toast(err.message, 'danger');
            });
        }

        /* ---------------- 预约列表 ---------------- */
        function resFilters() {
            return {
                date_from: $('#filterFrom').value,
                date_to: $('#filterTo').value,
                phone: ($('#filterPhone').value || '').trim(),
                status: $('#filterStatus').value
            };
        }

        const resEditModalEl = $('#resEditModal');
        const resEditModal = resEditModalEl ? new bootstrap.Modal(resEditModalEl) : null;

        function loadReservations(page) {
            state.resPage = page || state.resPage;
            const params = Object.assign({ action: 'reservations', page: state.resPage, page_size: 20 }, resFilters());

            api.get('api/admin_api.php', params).then(function (res) {
                const d = res.data;
                const tbody = $('#resTableBody');

                if (!d.list.length) {
                    tbody.innerHTML = '<tr><td colspan="9" class="text-center text-muted py-4">暂无预约记录</td></tr>';
                } else {
                    tbody.innerHTML = d.list.map(function (row) {
                        const statusBadge = row.status === 1
                            ? '<span class="badge bg-success">已预约</span>'
                            : '<span class="badge bg-secondary">已取消</span>';
                        const modifiedBadge = row.admin_modified
                            ? ' <span class="badge bg-warning text-dark" title="' + esc(row.admin_modified_by || '') + '">管理员改过</span>'
                            : '';
                        const editBtn = row.can_cancel
                            ? '<button class="btn btn-sm btn-outline-primary" data-act="edit" data-id="' + row.id +
                            '" data-start="' + esc(row.start_time) + '" data-end="' + esc(row.end_time) +
                            '" data-purpose="' + esc(row.purpose) + '" data-extra="' + esc(row.purpose_extra) +
                            '" data-note="' + esc(row.admin_note || '') + '" data-user="' + esc(row.user_name) +
                            '">修改</button> '
                            : '';
                        const cancelBtn = row.can_cancel
                            ? '<button class="btn btn-sm btn-outline-danger" data-act="cancel" data-id="' + row.id + '">强制取消</button>'
                            : '';
                        return '<tr>' +
                            '<td>' + row.id + '</td>' +
                            '<td>' + esc(row.user_name) + '</td>' +
                            '<td>' + esc(row.phone) + '</td>' +
                            '<td>' + esc(row.purpose_text) + '</td>' +
                            '<td>' + esc(fmtDT(row.start_time)) + '</td>' +
                            '<td>' + esc(fmtDT(row.end_time)) + '</td>' +
                            '<td>' + statusBadge + modifiedBadge + '</td>' +
                            '<td>' + esc(fmtDT(row.created_at)) + '</td>' +
                            '<td>' + editBtn + cancelBtn +
                            ' <button class="btn btn-sm btn-outline-secondary" data-act="delete" data-id="' + row.id + '">删除</button>' +
                            '</td></tr>';
                    }).join('');
                }

                setPager('#res', d);
                if (state.resPage > d.pages) {
                    loadReservations(d.pages);
                }
            }).catch(function (err) {
                $('#resTableBody').innerHTML = '<tr><td colspan="9" class="text-center text-danger py-4">加载失败：' + esc(err.message) + '</td></tr>';
            });
        }

        function setPager(prefix, data) {
            $(prefix + 'TotalText').textContent = '共 ' + data.total + ' 条';
            $(prefix + 'PageText').textContent = data.page + ' / ' + data.pages;
            $(prefix + 'Prev').disabled = data.page <= 1;
            $(prefix + 'Next').disabled = data.page >= data.pages;
        }

        $('#btnSearchRes').addEventListener('click', function () {
            loadReservations(1);
        });
        $('#btnResetRes').addEventListener('click', function () {
            $('#filterFrom').value = '';
            $('#filterTo').value = '';
            $('#filterPhone').value = '';
            $('#filterStatus').value = '';
            loadReservations(1);
        });
        $('#resPrev').addEventListener('click', function () {
            if (state.resPage > 1) {
                loadReservations(state.resPage - 1);
            }
        });
        $('#resNext').addEventListener('click', function () {
            loadReservations(state.resPage + 1);
        });

        $('#btnExport').addEventListener('click', function () {
            const params = new URLSearchParams(Object.assign({ action: 'export' }, resFilters()));
            window.location.href = 'api/admin_api.php?' + params.toString();
        });

        $('#resTableBody').addEventListener('click', function (event) {
            const btn = event.target.closest('[data-act]');
            if (!btn) {
                return;
            }
            const id = btn.dataset.id;
            const act = btn.dataset.act;

            if (act === 'edit') {
                if (!resEditModal) {
                    return;
                }
                $('#editResId').value = id;
                $('#editResUser').value = btn.dataset.user || '';
                $('#editResStart').value = (btn.dataset.start || '').replace(' ', 'T').slice(0, 16);
                $('#editResEnd').value = (btn.dataset.end || '').replace(' ', 'T').slice(0, 16);
                $('#editResPurpose').value = btn.dataset.purpose || '录课';
                $('#editResExtra').value = btn.dataset.extra || '';
                $('#editResNote').value = btn.dataset.note || '';
                $('#editResExtraWrap').classList.toggle('d-none', btn.dataset.purpose !== '其他');
                hideAlert('#resEditAlert');
                resEditModal.show();
                return;
            }

            if (act === 'cancel') {
                confirmDialog({
                    title: '强制取消预约',
                    text: '确定强制取消该预约吗？取消后该时段将立即释放。',
                    okText: '强制取消',
                    danger: true
                }).then(function (ok) {
                    if (!ok) {
                        return;
                    }
                    busy(btn, true, '处理中…');
                    api.post('api/admin_api.php', { action: 'cancel_reservation', id: id }).then(function (res) {
                        toast(res.msg, 'success');
                        loadStats();
                        loadReservations();
                    }).catch(function (err) {
                        busy(btn, false);
                        toast(err.message, 'danger');
                    });
                });
            }

            if (act === 'delete') {
                confirmDialog({
                    title: '删除预约记录',
                    text: '删除后该记录不可恢复，确定继续吗？',
                    okText: '删除',
                    danger: true
                }).then(function (ok) {
                    if (!ok) {
                        return;
                    }
                    busy(btn, true, '删除中…');
                    api.post('api/admin_api.php', { action: 'delete_reservation', id: id }).then(function (res) {
                        toast(res.msg, 'success');
                        loadStats();
                        loadReservations();
                    }).catch(function (err) {
                        busy(btn, false);
                        toast(err.message, 'danger');
                    });
                });
            }
        });

        /* ---------------- 管理员修改预约 ---------------- */
        if (resEditModal) {
            $('#editResPurpose').addEventListener('change', function () {
                const isOther = this.value === '其他';
                $('#editResExtraWrap').classList.toggle('d-none', !isOther);
                if (!isOther) {
                    $('#editResExtra').value = '';
                }
            });

            $('#resEditSaveBtn').addEventListener('click', function () {
                const btn = this;
                const id = $('#editResId').value;
                const start = $('#editResStart').value;
                const end = $('#editResEnd').value;
                const purpose = $('#editResPurpose').value;
                const extra = ($('#editResExtra').value || '').trim();
                const note = ($('#editResNote').value || '').trim();

                if (!start || !end) {
                    showAlert('#resEditAlert', '请选择开始时间和结束时间');
                    return;
                }
                if (new Date(start) >= new Date(end)) {
                    showAlert('#resEditAlert', '结束时间必须晚于开始时间');
                    return;
                }
                if (purpose === '其他' && !extra) {
                    showAlert('#resEditAlert', '用途选择“其他”时必须填写补充说明');
                    return;
                }

                busy(btn, true, '保存中…');
                api.post('api/admin_api.php', {
                    action: 'update_reservation',
                    id: id,
                    start_time: start,
                    end_time: end,
                    purpose: purpose,
                    purpose_extra: extra,
                    note: note
                }).then(function (res) {
                    busy(btn, false);
                    resEditModal.hide();
                    toast(res.msg, 'success');
                    loadReservations();
                    loadStats();
                }).catch(function (err) {
                    busy(btn, false);
                    showAlert('#resEditAlert', err.message);
                });
            });
        }

        /* ---------------- 用户列表 ---------------- */
        const userEditModalEl = $('#userEditModal');
        const userEditModal = userEditModalEl ? new bootstrap.Modal(userEditModalEl) : null;

        function loadUsers(page) {
            state.userPage = page || state.userPage;
            const params = {
                action: 'users',
                page: state.userPage,
                page_size: 20,
                q: ($('#userSearch').value || '').trim(),
                status: $('#userStatus').value
            };

            api.get('api/admin_api.php', params).then(function (res) {
                const d = res.data;
                const tbody = $('#userTableBody');

                if (!d.list.length) {
                    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">暂无用户</td></tr>';
                } else {
                    tbody.innerHTML = d.list.map(function (row) {
                        const badge = row.status === 1
                            ? '<span class="badge bg-success">正常</span>'
                            : '<span class="badge bg-danger">已禁用</span>';
                        const toggleText = row.status === 1 ? '禁用' : '启用';
                        return '<tr>' +
                            '<td>' + row.id + '</td>' +
                            '<td>' + esc(row.phone) + '</td>' +
                            '<td>' + esc(row.name || '-') + '</td>' +
                            '<td>' + badge + '</td>' +
                            '<td>' + row.res_total + ' / 有效 ' + row.res_active + '</td>' +
                            '<td>' + esc(fmtDT(row.created_at)) + '</td>' +
                            '<td>' + esc(fmtDT(row.last_login_at)) + '</td>' +
                            '<td>' +
                            '<button class="btn btn-sm btn-outline-secondary" data-uact="edit" data-id="' + row.id +
                            '" data-name="' + esc(row.name || '') + '" data-phone="' + esc(row.phone) +
                            '" data-status="' + row.status + '" data-created="' + esc(row.created_at || '') + '">编辑</button> ' +
                            '<button class="btn btn-sm btn-outline-primary" data-uact="toggle" data-id="' + row.id + '" data-status="' + row.status + '">' + toggleText + '</button> ' +
                            '<button class="btn btn-sm btn-outline-danger" data-uact="delete" data-id="' + row.id + '">删除</button>' +
                            '</td></tr>';
                    }).join('');
                }

                setPager('#user', d);
                if (state.userPage > d.pages) {
                    loadUsers(d.pages);
                }
            }).catch(function (err) {
                $('#userTableBody').innerHTML = '<tr><td colspan="8" class="text-center text-danger py-4">加载失败：' + esc(err.message) + '</td></tr>';
            });
        }

        $('#btnSearchUsers').addEventListener('click', function () {
            loadUsers(1);
        });
        $('#userPrev').addEventListener('click', function () {
            if (state.userPage > 1) {
                loadUsers(state.userPage - 1);
            }
        });
        $('#userNext').addEventListener('click', function () {
            loadUsers(state.userPage + 1);
        });

        $('#userTableBody').addEventListener('click', function (event) {
            const btn = event.target.closest('[data-uact]');
            if (!btn) {
                return;
            }
            const id = btn.dataset.id;
            const act = btn.dataset.uact;

            if (act === 'edit') {
                if (!userEditModal) {
                    return;
                }
                $('#editUserId').value = id;
                $('#editUserName').value = btn.dataset.name || '';
                $('#editUserPhone').value = btn.dataset.phone || '';
                $('#editUserStatus').value = btn.dataset.status === '0' ? '0' : '1';
                $('#editUserCreated').value = (btn.dataset.created || '').replace(' ', 'T').slice(0, 16);
                hideAlert('#userEditAlert');
                userEditModal.show();
                return;
            }

            if (act === 'toggle') {
                const nextStatus = btn.dataset.status === '1' ? 0 : 1;
                const text = nextStatus === 0
                    ? '禁用后该用户将无法登录和预约，确定继续吗？'
                    : '确定恢复该用户的登录权限吗？';
                confirmDialog({
                    title: nextStatus === 0 ? '禁用用户' : '启用用户',
                    text: text,
                    okText: nextStatus === 0 ? '禁用' : '启用',
                    danger: nextStatus === 0
                }).then(function (ok) {
                    if (!ok) {
                        return;
                    }
                    busy(btn, true, '处理中…');
                    api.post('api/admin_api.php', { action: 'user_status', id: id, status: nextStatus }).then(function (res) {
                        toast(res.msg, 'success');
                        loadUsers();
                    }).catch(function (err) {
                        busy(btn, false);
                        toast(err.message, 'danger');
                    });
                });
            }

            if (act === 'delete') {
                confirmDialog({
                    title: '删除用户',
                    text: '将同时删除该用户的全部预约记录，且不可恢复，确定继续吗？',
                    okText: '删除',
                    danger: true
                }).then(function (ok) {
                    if (!ok) {
                        return;
                    }
                    busy(btn, true, '删除中…');
                    api.post('api/admin_api.php', { action: 'user_delete', id: id }).then(function (res) {
                        toast(res.msg, 'success');
                        loadUsers();
                        loadStats();
                        loadReservations();
                    }).catch(function (err) {
                        busy(btn, false);
                        toast(err.message, 'danger');
                    });
                });
            }
        });

        /* ---------------- 编辑用户 ---------------- */
        if (userEditModal) {
            $('#editUserPhone').addEventListener('input', function () {
                this.value = this.value.replace(/\D/g, '').slice(0, 11);
            });

            $('#userEditSaveBtn').addEventListener('click', function () {
                const btn = this;
                const id = $('#editUserId').value;
                const name = ($('#editUserName').value || '').trim();
                const phone = ($('#editUserPhone').value || '').trim();
                const status = $('#editUserStatus').value;
                const created = ($('#editUserCreated').value || '').trim();

                if (!name) {
                    showAlert('#userEditAlert', '请填写姓名');
                    return;
                }
                if (!/^1[3-9]\d{9}$/.test(phone)) {
                    showAlert('#userEditAlert', '请输入正确的 11 位手机号');
                    return;
                }

                busy(btn, true, '保存中…');
                api.post('api/admin_api.php', {
                    action: 'user_update',
                    id: id,
                    name: name,
                    phone: phone,
                    status: status,
                    created_at: created
                })
                    .then(function (res) {
                        busy(btn, false);
                        userEditModal.hide();
                        toast(res.msg, 'success');
                        loadUsers();
                        loadReservations();
                        loadStats();
                    })
                    .catch(function (err) {
                        busy(btn, false);
                        showAlert('#userEditAlert', err.message);
                    });
            });
        }

        /* ---------------- 公告 ---------------- */
        function updateAnnouncementLen() {
            const len = ($('#announcementText').value || '').length;
            $('#announcementLen').textContent = len;
        }

        $('#announcementText').addEventListener('input', updateAnnouncementLen);

        $('#btnSaveAnnouncement').addEventListener('click', function () {
            const btn = this;
            busy(btn, true, '保存中…');
            api.post('api/admin_api.php', {
                action: 'announcement_save',
                content: $('#announcementText').value || ''
            }).then(function (res) {
                busy(btn, false);
                toast(res.msg, 'success');
            }).catch(function (err) {
                busy(btn, false);
                toast(err.message, 'danger');
            });
        });

        /* ---------------- 维护时段 ---------------- */
        function loadMaintenance() {
            api.get('api/admin_api.php', { action: 'maintenance_list' }).then(function (res) {
                const list = res.data.list || [];
                const tbody = $('#maintTableBody');
                if (!list.length) {
                    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">暂无维护时段</td></tr>';
                    return;
                }
                tbody.innerHTML = list.map(function (row) {
                    const badge = row.expired
                        ? '<span class="badge bg-secondary">已结束</span>'
                        : '<span class="badge bg-danger">生效中</span>';
                    return '<tr>' +
                        '<td>' + row.id + '</td>' +
                        '<td>' + esc(row.title) + '</td>' +
                        '<td>' + esc(fmtDT(row.start_time)) + '</td>' +
                        '<td>' + esc(fmtDT(row.end_time)) + '</td>' +
                        '<td>' + esc(row.remark || '-') + '</td>' +
                        '<td>' + badge + '</td>' +
                        '<td><button class="btn btn-sm btn-outline-danger" data-mid="' + row.id + '">删除</button></td>' +
                        '</tr>';
                }).join('');
            }).catch(function (err) {
                $('#maintTableBody').innerHTML = '<tr><td colspan="7" class="text-center text-danger py-4">加载失败：' + esc(err.message) + '</td></tr>';
            });
        }

        $('#btnAddMaint').addEventListener('click', function () {
            const btn = this;
            const start = $('#maintStart').value;
            const end = $('#maintEnd').value;
            if (!start || !end) {
                toast('请选择维护开始时间和结束时间', 'danger');
                return;
            }
            if (new Date(start) >= new Date(end)) {
                toast('维护结束时间必须晚于开始时间', 'danger');
                return;
            }

            busy(btn, true, '提交中…');
            api.post('api/admin_api.php', {
                action: 'maintenance_add',
                title: ($('#maintTitle').value || '').trim(),
                start_time: start,
                end_time: end,
                remark: ($('#maintRemark').value || '').trim()
            }).then(function (res) {
                busy(btn, false);
                toast(res.msg, res.data && res.data.affected_count > 0 ? 'warning' : 'success');
                $('#maintStart').value = '';
                $('#maintEnd').value = '';
                $('#maintRemark').value = '';
                loadMaintenance();
            }).catch(function (err) {
                busy(btn, false);
                toast(err.message, 'danger');
            });
        });

        $('#maintTableBody').addEventListener('click', function (event) {
            const btn = event.target.closest('[data-mid]');
            if (!btn) {
                return;
            }
            confirmDialog({
                title: '删除维护时段',
                text: '删除后该时段将恢复可预约状态，确定继续吗？',
                okText: '删除',
                danger: true
            }).then(function (ok) {
                if (!ok) {
                    return;
                }
                busy(btn, true, '删除中…');
                api.post('api/admin_api.php', { action: 'maintenance_delete', id: btn.dataset.mid }).then(function (res) {
                    toast(res.msg, 'success');
                    loadMaintenance();
                }).catch(function (err) {
                    busy(btn, false);
                    toast(err.message, 'danger');
                });
            });
        });

        /* ---------------- 修改密码 ---------------- */
        $('#btnChangePassword').addEventListener('click', function () {
            const btn = this;
            const oldPwd = $('#oldPassword').value || '';
            const newPwd = $('#newPassword').value || '';
            if (!oldPwd || !newPwd) {
                toast('请填写原密码和新密码', 'danger');
                return;
            }
            if (newPwd.length < 6) {
                toast('新密码不能少于 6 位', 'danger');
                return;
            }
            busy(btn, true, '提交中…');
            api.post('api/admin_api.php', {
                action: 'password_change',
                old_password: oldPwd,
                new_password: newPwd
            }).then(function (res) {
                busy(btn, false);
                toast(res.msg, 'success');
                window.setTimeout(function () {
                    window.location.href = 'admin.php';
                }, 1200);
            }).catch(function (err) {
                busy(btn, false);
                toast(err.message, 'danger');
            });
        });

        /* ---------------- 退出 ---------------- */
        $('#btnAdminLogout').addEventListener('click', function () {
            api.post('api/login.php', { action: 'logout', role: 'admin' }).then(function () {
                window.location.href = 'admin.php';
            }).catch(function () {
                window.location.href = 'admin.php';
            });
        });

        /* ---------------- 初始化 ---------------- */
        loadStats();
        loadReservations(1);
        loadUsers(1);
        loadMaintenance();
    }

    /* =====================================================
     * 六、按页面分发
     * ===================================================== */

    document.addEventListener('DOMContentLoaded', function () {
        const page = document.body.dataset.page || '';
        if (page === 'login') {
            initLogin();
        } else if (page === 'install') {
            initInstall();
        } else if (page === 'dashboard') {
            initDashboard();
        } else if (page === 'admin') {
            initAdmin();
        }
    });
})();

'use strict';

const api = require('../../utils/api');
const auth = require('../../utils/auth');
const dt = require('../../utils/datetime');

function splitSql(sql) {
    const a = dt.fromSql(sql);
    return { date: a.date, time: a.time };
}

Page({
    data: {
        tab: 'overview',
        adminName: '',
        errorText: '',
        popError: '',
        saving: false,

        stats: {
            active_reservations: '-', today_reservations: '-',
            total_reservations: '-', users_total: '-', users_disabled: 0,
            announcement: '',
        },

        statusOptions: ['全部状态', '已预约', '已取消'],
        resStatusIndex: 0,
        resFilters: { date_from: '', date_to: '', phone: '' },
        resList: [], resTotal: 0, resPage: 1, resPages: 1,
        resState: 'loading', resError: '',

        userStatusOptions: ['全部状态', '正常', '已禁用'],
        userStatusIndex: 0,
        userQuery: '',
        userList: [], userTotal: 0, userPage: 1, userPages: 1,
        userState: 'loading', userError: '',

        announcement: '',
        maintTitle: '系统维护',
        maintStartDate: '', maintStartTime: '',
        maintEndDate: '', maintEndTime: '',
        maintRemark: '',
        maintList: [],
        oldPassword: '', newPassword: '',

        purposes: ['录课', '开会', '教研', '其他'],
        editStatusOptions: ['正常', '已禁用'],
        showResEdit: false,
        resEdit: {},
        showUserEdit: false,
        userEdit: {},
    },

    onLoad() {
        const defaults = dt.defaultBooking();
        const info = auth.getAdminInfo();
        this.setData({
            adminName: (info && info.username) || '管理员',
            maintStartDate: defaults.startDate,
            maintStartTime: defaults.startTime,
            maintEndDate: defaults.endDate,
            maintEndTime: defaults.endTime,
        });
    },

    onShow() {
        if (!auth.getAdminToken()) {
            wx.reLaunch({ url: '/pages/admin-login/admin-login' });
            return;
        }
        this.loadStats();
        if (this.data.tab === 'reservations') this.loadRes();
        else if (this.data.tab === 'users') this.loadUsers();
        else if (this.data.tab === 'settings') this.loadMaint();
    },

    switchTab(e) {
        const tab = e.currentTarget.dataset.tab;
        this.setData({ tab, errorText: '' });
        if (tab === 'overview') this.loadStats();
        else if (tab === 'reservations') this.loadRes();
        else if (tab === 'users') this.loadUsers();
        else if (tab === 'settings') this.loadMaint();
    },

    logout() {
        wx.showModal({
            title: '退出后台',
            content: '确定退出管理员账号吗？',
            success: (r) => {
                if (!r.confirm) return;
                auth.clearAdmin();
                wx.switchTab({ url: '/pages/profile/profile' });
            },
        });
    },

    /* ---------------- 概览 ---------------- */
    loadStats() {
        api.call('stats')
            .then((data) => {
                this.setData({
                    stats: data,
                    announcement: data.announcement || '',
                    adminName: (data.admin && data.admin.username) || this.data.adminName,
                });
            })
            .catch((err) => this.setData({ errorText: api.errMsg(err) }));
    },

    /* ---------------- 预约管理 ---------------- */
    resParams() {
        return {
            date_from: this.data.resFilters.date_from,
            date_to: this.data.resFilters.date_to,
            phone: this.data.resFilters.phone,
            status: this.data.resStatusIndex === 0 ? '' : (this.data.resStatusIndex === 1 ? '1' : '0'),
            page: this.data.resPage,
            page_size: 20,
        };
    },

    onResFrom(e) { this.setData({ 'resFilters.date_from': e.detail.value }); },
    onResTo(e) { this.setData({ 'resFilters.date_to': e.detail.value }); },
    onResPhone(e) { this.setData({ 'resFilters.phone': e.detail.value }); },
    onResStatus(e) { this.setData({ resStatusIndex: Number(e.detail.value) }); },
    onUserQuery(e) { this.setData({ userQuery: e.detail.value }); },
    onUserStatus(e) { this.setData({ userStatusIndex: Number(e.detail.value) }); },

    searchRes() { this.setData({ resPage: 1 }); this.loadRes(); },
    resetRes() {
        this.setData({
            resFilters: { date_from: '', date_to: '', phone: '' },
            resStatusIndex: 0, resPage: 1,
        });
        this.loadRes();
    },
    resPrev() { if (this.data.resPage > 1) { this.setData({ resPage: this.data.resPage - 1 }); this.loadRes(); } },
    resNext() { if (this.data.resPage < this.data.resPages) { this.setData({ resPage: this.data.resPage + 1 }); this.loadRes(); } },

    loadRes() {
        this.setData({ resState: 'loading', resError: '' });
        return api.call('resList', this.resParams())
            .then((data) => {
                const list = (data.list || []).map((item) => Object.assign({}, item, {
                    timeText: dt.range(item.start_time, item.end_time),
                }));
                this.setData({
                    resList: list,
                    resTotal: data.total || 0,
                    resPage: data.page || 1,
                    resPages: data.pages || 1,
                    resState: list.length ? 'ready' : 'empty',
                });
            })
            .catch((err) => this.setData({ resState: 'error', resError: api.errMsg(err) }));
    },

    exportCsv() {
        const params = this.resParams();
        delete params.page;
        delete params.page_size;
        wx.showLoading({ title: '导出中' });
        api.call('exportCsv', params, { raw: true })
            .then((text) => {
                const csv = typeof text === 'string' ? text : String(text || '');
                if (!csv) throw new Error('导出内容为空');
                const path = wx.env.USER_DATA_PATH + '/reservations_' + Date.now() + '.csv';
                const fs = wx.getFileSystemManager();
                fs.writeFile({
                    filePath: path,
                    data: csv,
                    encoding: 'utf8',
                    success: () => {
                        wx.showModal({
                            title: '导出成功',
                            content: '已保存到：' + path + '\n是否复制 CSV 内容到剪贴板？',
                            confirmText: '复制内容',
                            success: (r) => { if (r.confirm) wx.setClipboardData({ data: csv }); },
                        });
                    },
                    fail: () => wx.setClipboardData({ data: csv }),
                });
            })
            .catch((err) => wx.showToast({ title: api.errMsg(err), icon: 'none' }))
            .finally(() => wx.hideLoading());
    },

    openResEdit(e) {
        const id = Number(e.currentTarget.dataset.id);
        const item = this.data.resList.find((x) => x.id === id);
        if (!item) return;
        const a = splitSql(item.start_time);
        const b = splitSql(item.end_time);
        const idx = Math.max(0, this.data.purposes.indexOf(item.purpose));
        this.setData({
            showResEdit: true,
            popError: '',
            resEdit: {
                id,
                user_name: item.user_name,
                startDate: a.date, startTime: a.time,
                endDate: b.date, endTime: b.time,
                purposeIndex: idx,
                extra: item.purpose_extra || '',
                note: '',
            },
        });
    },
    closeResEdit() { this.setData({ showResEdit: false, popError: '' }); },
    onResEditField(e) {
        const field = e.currentTarget.dataset.field;
        this.setData({ ['resEdit.' + field]: e.detail.value });
    },
    onResEditPurpose(e) { this.setData({ 'resEdit.purposeIndex': Number(e.detail.value) }); },

    async saveResEdit() {
        const r = this.data.resEdit;
        const purpose = this.data.purposes[r.purposeIndex];
        if (this.data.saving) return;
        this.setData({ saving: true, popError: '' });
        try {
            await api.call('resUpdate', {
                id: r.id,
                start_time: dt.toSql(r.startDate, r.startTime),
                end_time: dt.toSql(r.endDate, r.endTime),
                purpose,
                purpose_extra: r.extra || '',
                note: r.note || '',
            });
            this.setData({ showResEdit: false });
            wx.showToast({ title: '已修改', icon: 'success' });
            this.loadRes();
        } catch (err) {
            this.setData({ popError: api.errMsg(err) });
        } finally {
            this.setData({ saving: false });
        }
    },

    cancelRes(e) {
        const id = Number(e.currentTarget.dataset.id);
        wx.showModal({
            title: '强制取消',
            content: '确定取消这条预约吗？用户端会看到取消状态。',
            confirmColor: '#ef4444',
            success: (r) => {
                if (!r.confirm) return;
                api.call('resCancel', { id })
                    .then(() => { wx.showToast({ title: '已取消', icon: 'success' }); this.loadRes(); })
                    .catch((err) => wx.showToast({ title: api.errMsg(err), icon: 'none' }));
            },
        });
    },

    deleteRes(e) {
        const id = Number(e.currentTarget.dataset.id);
        wx.showModal({
            title: '删除预约',
            content: '删除后不可恢复，确定继续吗？',
            confirmColor: '#ef4444',
            success: (r) => {
                if (!r.confirm) return;
                api.call('resDelete', { id })
                    .then(() => { wx.showToast({ title: '已删除', icon: 'success' }); this.loadRes(); })
                    .catch((err) => wx.showToast({ title: api.errMsg(err), icon: 'none' }));
            },
        });
    },

    /* ---------------- 用户管理 ---------------- */
    userParams() {
        return {
            q: this.data.userQuery,
            status: this.data.userStatusIndex === 0 ? '' : (this.data.userStatusIndex === 1 ? '1' : '0'),
            page: this.data.userPage,
            page_size: 20,
        };
    },

    searchUsers() { this.setData({ userPage: 1 }); this.loadUsers(); },
    resetUsers() { this.setData({ userQuery: '', userStatusIndex: 0, userPage: 1 }); this.loadUsers(); },
    userPrev() { if (this.data.userPage > 1) { this.setData({ userPage: this.data.userPage - 1 }); this.loadUsers(); } },
    userNext() { if (this.data.userPage < this.data.userPages) { this.setData({ userPage: this.data.userPage + 1 }); this.loadUsers(); } },

    loadUsers() {
        this.setData({ userState: 'loading', userError: '' });
        return api.call('userList', this.userParams())
            .then((data) => {
                this.setData({
                    userList: data.list || [],
                    userTotal: data.total || 0,
                    userPage: data.page || 1,
                    userPages: data.pages || 1,
                    userState: (data.list || []).length ? 'ready' : 'empty',
                });
            })
            .catch((err) => this.setData({ userState: 'error', userError: api.errMsg(err) }));
    },

    openUserEdit(e) {
        const id = Number(e.currentTarget.dataset.id);
        const item = this.data.userList.find((x) => x.id === id);
        if (!item) return;
        this.setData({
            showUserEdit: true,
            popError: '',
            userEdit: {
                id,
                name: item.name,
                phone: item.phone,
                statusIndex: item.status === 1 ? 0 : 1,
            },
        });
    },
    closeUserEdit() { this.setData({ showUserEdit: false, popError: '' }); },
    onUserEditField(e) {
        const field = e.currentTarget.dataset.field;
        this.setData({ ['userEdit.' + field]: e.detail.value });
    },
    onUserEditStatus(e) { this.setData({ 'userEdit.statusIndex': Number(e.detail.value) }); },

    async saveUserEdit() {
        const u = this.data.userEdit;
        if (this.data.saving) return;
        this.setData({ saving: true, popError: '' });
        try {
            await api.call('userUpdate', {
                id: u.id,
                name: (u.name || '').trim(),
                phone: (u.phone || '').trim(),
                status: u.statusIndex === 0 ? '1' : '0',
            });
            this.setData({ showUserEdit: false });
            wx.showToast({ title: '已保存', icon: 'success' });
            this.loadUsers();
        } catch (err) {
            this.setData({ popError: api.errMsg(err) });
        } finally {
            this.setData({ saving: false });
        }
    },

    toggleUserStatus(e) {
        const id = Number(e.currentTarget.dataset.id);
        const status = Number(e.currentTarget.dataset.status);
        const next = status === 1 ? 0 : 1;
        wx.showModal({
            title: next === 1 ? '启用用户' : '禁用用户',
            content: next === 1 ? '启用后该用户可正常登录预约。' : '禁用后该用户将无法登录和预约。',
            success: (r) => {
                if (!r.confirm) return;
                api.call('userStatus', { id, status: next })
                    .then(() => { wx.showToast({ title: '已更新', icon: 'success' }); this.loadUsers(); })
                    .catch((err) => wx.showToast({ title: api.errMsg(err), icon: 'none' }));
            },
        });
    },

    deleteUser(e) {
        const id = Number(e.currentTarget.dataset.id);
        wx.showModal({
            title: '删除用户',
            content: '将同时删除该用户的全部预约记录，且不可恢复。确定继续吗？',
            confirmColor: '#ef4444',
            success: (r) => {
                if (!r.confirm) return;
                api.call('userDelete', { id })
                    .then(() => { wx.showToast({ title: '已删除', icon: 'success' }); this.loadUsers(); })
                    .catch((err) => wx.showToast({ title: api.errMsg(err), icon: 'none' }));
            },
        });
    },

    /* ---------------- 系统设置 ---------------- */
    onAnnouncement(e) { this.setData({ announcement: e.detail.value }); },
    onField(e) {
        const field = e.currentTarget.dataset.field;
        this.setData({ [field]: e.detail.value });
    },

    async saveAnnouncement() {
        try {
            await api.call('announcement', { content: this.data.announcement });
            wx.showToast({ title: '公告已保存', icon: 'success' });
            this.loadStats();
        } catch (err) {
            wx.showToast({ title: api.errMsg(err), icon: 'none' });
        }
    },

    loadMaint() {
        api.call('maintList')
            .then((data) => {
                const list = (data.list || []).map((item) => Object.assign({}, item, {
                    timeText: dt.range(item.start_time, item.end_time),
                }));
                this.setData({ maintList: list });
            })
            .catch((err) => this.setData({ errorText: api.errMsg(err) }));
    },

    async addMaint() {
        const start = dt.toSql(this.data.maintStartDate, this.data.maintStartTime);
        const end = dt.toSql(this.data.maintEndDate, this.data.maintEndTime);
        try {
            const data = await api.call('maintAdd', {
                title: this.data.maintTitle || '系统维护',
                start_time: start,
                end_time: end,
                remark: this.data.maintRemark || '',
            });
            wx.showModal({
                title: '保存成功',
                content: data.affected_count > 0
                    ? '该时段已有 ' + data.affected_count + ' 条预约，请联系相关用户调整。'
                    : '维护时段已保存，该时段不可再被预约。',
                showCancel: false,
            });
            this.loadMaint();
        } catch (err) {
            wx.showToast({ title: api.errMsg(err), icon: 'none' });
        }
    },

    deleteMaint(e) {
        const id = Number(e.currentTarget.dataset.id);
        wx.showModal({
            title: '删除维护时段',
            content: '确定删除吗？删除后该时段恢复可预约。',
            success: (r) => {
                if (!r.confirm) return;
                api.call('maintDelete', { id })
                    .then(() => { wx.showToast({ title: '已删除', icon: 'success' }); this.loadMaint(); })
                    .catch((err) => wx.showToast({ title: api.errMsg(err), icon: 'none' }));
            },
        });
    },

    async changePassword() {
        const oldPwd = this.data.oldPassword;
        const newPwd = this.data.newPassword;
        if (!oldPwd || newPwd.length < 6) {
            wx.showToast({ title: '请填写原密码，新密码至少 6 位', icon: 'none' });
            return;
        }
        try {
            await api.call('password', { old_password: oldPwd, new_password: newPwd });
            auth.clearAdmin();
            wx.showToast({ title: '密码已修改', icon: 'success' });
            setTimeout(() => wx.reLaunch({ url: '/pages/admin-login/admin-login' }), 800);
        } catch (err) {
            wx.showToast({ title: api.errMsg(err), icon: 'none' });
        }
    },
});

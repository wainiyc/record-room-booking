'use strict';

const api = require('../../utils/api');
const auth = require('../../utils/auth');
const config = require('../../utils/config');
const app = getApp();

Page({
    data: {
        userName: '',
        phoneText: '',
        avatarText: '?',
        devMode: false,
        showProfile: false,
        showSetting: false,
        editName: '',
        editPhone: '',
        formError: '',
        saving: false,
        apiBase: '',
        currentBase: '',
    },

    onShow() {
        const info = auth.getUserInfo();
        if (!auth.getUserToken() || !info) {
            wx.reLaunch({ url: '/pages/login/login' });
            return;
        }
        this.refresh(info);
        api.call('me', {}, { timeout: 6000 })
            .then((data) => {
                if (data.user) {
                    auth.setUserInfo(data.user);
                    app.globalData.userInfo = data.user;
                    this.refresh(data.user);
                    if (data.user.need_profile) {
                        wx.reLaunch({ url: '/pages/profile-complete/profile-complete' });
                    }
                }
                this.setData({ devMode: !!data.dev_mode });
                app.globalData.devMode = !!data.dev_mode;
            })
            .catch(() => {
                this.setData({ devMode: app.globalData.devMode });
            });
    },

    refresh(info) {
        const name = (info && info.name) || '';
        const phone = (info && info.phone) || '';
        this.setData({
            userName: name || '微信用户',
            phoneText: phone || '未填写手机号',
            avatarText: name ? Array.from(name)[0] : '?',
            editName: name,
            editPhone: phone,
        });
    },

    openProfile() {
        this.setData({ showProfile: true, formError: '' });
    },
    closeProfile() {
        this.setData({ showProfile: false });
    },
    onEditName(e) { this.setData({ editName: e.detail.value }); },
    onEditPhone(e) { this.setData({ editPhone: e.detail.value }); },

    async saveProfile() {
        const name = (this.data.editName || '').trim();
        const phone = (this.data.editPhone || '').trim();
        if (!name) { this.setData({ formError: '请填写姓名' }); return; }
        if (!/^1[3-9]\d{9}$/.test(phone)) { this.setData({ formError: '请输入正确的 11 位手机号' }); return; }
        if (this.data.saving) return;

        this.setData({ saving: true, formError: '' });
        try {
            const data = await api.call('profile', { name, phone });
            const user = data.user || { name, phone, need_profile: false };
            auth.setUserInfo(user);
            app.globalData.userInfo = user;
            app.markDirty('board');
            app.markDirty('mine');
            this.refresh(user);
            this.setData({ showProfile: false });
            wx.showToast({ title: '资料已更新', icon: 'success' });
        } catch (err) {
            this.setData({ formError: api.errMsg(err) });
        } finally {
            this.setData({ saving: false });
        }
    },

    openSetting() {
        this.setData({
            showSetting: true,
            apiBase: config.getApiBase(),
            currentBase: config.getApiBase(),
        });
    },
    closeSetting() { this.setData({ showSetting: false }); },
    onBaseInput(e) { this.setData({ apiBase: e.detail.value }); },
    saveSetting() {
        config.setApiBase(this.data.apiBase);
        this.setData({ showSetting: false, currentBase: config.getApiBase() });
        wx.showToast({ title: '已保存', icon: 'success' });
    },

    goAdmin() {
        if (auth.getAdminToken()) {
            wx.reLaunch({ url: '/pages/admin/admin' });
        } else {
            wx.navigateTo({ url: '/pages/admin-login/admin-login' });
        }
    },

    logout() {
        wx.showModal({
            title: '退出登录',
            content: '确定退出当前微信账号吗？',
            success: (res) => {
                if (!res.confirm) return;
                api.call('logout', {}).catch(() => {});
                auth.clearUser();
                app.globalData.userInfo = null;
                wx.reLaunch({ url: '/pages/login/login' });
            },
        });
    },
});

'use strict';

const api = require('../../utils/api');
const auth = require('../../utils/auth');
const config = require('../../utils/config');
const app = getApp();

Page({
    data: {
        announcement: '',
        devMode: false,
        errorText: '',
        loading: false,
        showSetting: false,
        apiBase: '',
    },

    onLoad() {
        this.setData({ apiBase: config.getApiBase() });
        this.loadPublicInfo();
    },

    onShow() {
        // 从后台返回时刷新公告
        if (!this.data.loading) this.loadPublicInfo();
    },

    loadPublicInfo() {
        api.call('me', {}, { timeout: 6000 })
            .then((data) => {
                app.globalData.siteName = data.site_name || app.globalData.siteName;
                app.globalData.announcement = data.announcement || '';
                app.globalData.devMode = !!data.dev_mode;
                this.setData({
                    announcement: data.announcement || '',
                    devMode: !!data.dev_mode,
                });
            })
            .catch(() => {
                // 公共服务信息拉取失败不阻塞登录，登录时再给出明确提示
            });
    },

    async doLogin() {
        if (this.data.loading) return;
        this.setData({ loading: true, errorText: '' });
        try {
            const data = await api.wxLogin();
            auth.setUserToken(data.token);
            auth.setUserInfo(data.user);
            app.globalData.userInfo = data.user;
            app.globalData.devMode = !!data.dev_mode;
            app.markDirty('board');
            app.markDirty('mine');

            if (data.need_profile) {
                wx.reLaunch({ url: '/pages/profile-complete/profile-complete' });
            } else {
                wx.switchTab({ url: '/pages/board/board' });
            }
        } catch (err) {
            this.setData({ errorText: api.errMsg(err) });
        } finally {
            this.setData({ loading: false });
        }
    },

    goAdmin() {
        wx.navigateTo({ url: '/pages/admin-login/admin-login' });
    },

    openSetting() {
        this.setData({ apiBase: config.getApiBase(), showSetting: true });
    },
    closeSetting() {
        this.setData({ showSetting: false });
    },
    onBaseInput(e) {
        this.setData({ apiBase: e.detail.value });
    },
    saveSetting() {
        config.setApiBase(this.data.apiBase);
        this.setData({ showSetting: false, errorText: '' });
        wx.showToast({ title: '已保存', icon: 'success' });
        this.loadPublicInfo();
    },
});

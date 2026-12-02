'use strict';

const api = require('../../utils/api');
const auth = require('../../utils/auth');
const config = require('../../utils/config');
const app = getApp();

Page({
    data: {
        status: 'loading',
        errorText: '',
        apiBase: '',
    },

    onLoad() {
        this.setData({ apiBase: config.getApiBase() });
        this.check();
    },

    check() {
        if (!auth.getUserToken()) {
            wx.reLaunch({ url: '/pages/login/login' });
            return;
        }
        this.setData({ status: 'loading' });
        api.call('me', {}, { timeout: 6000 })
            .then((data) => {
                app.globalData.siteName = data.site_name || app.globalData.siteName;
                app.globalData.announcement = data.announcement || '';
                app.globalData.devMode = !!data.dev_mode;

                if (!data.user) {
                    auth.clearUser();
                    wx.reLaunch({ url: '/pages/login/login' });
                    return;
                }
                auth.setUserInfo(data.user);
                app.globalData.userInfo = data.user;
                if (data.user.need_profile) {
                    wx.reLaunch({ url: '/pages/profile-complete/profile-complete' });
                } else {
                    wx.switchTab({ url: '/pages/board/board' });
                }
            })
            .catch((err) => {
                this.setData({ status: 'error', errorText: api.errMsg(err) });
            });
    },

    onBaseInput(e) {
        this.setData({ apiBase: e.detail.value });
    },

    saveBase() {
        config.setApiBase(this.data.apiBase);
        wx.showToast({ title: '已保存', icon: 'success' });
        this.check();
    },

    goLogin() {
        wx.reLaunch({ url: '/pages/login/login' });
    },
});

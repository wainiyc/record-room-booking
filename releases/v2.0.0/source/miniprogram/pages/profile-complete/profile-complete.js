'use strict';

const api = require('../../utils/api');
const auth = require('../../utils/auth');
const app = getApp();

Page({
    data: {
        name: '',
        phone: '',
        errorText: '',
        loading: false,
    },

    onLoad() {
        const info = auth.getUserInfo();
        if (info) {
            this.setData({ name: info.name || '', phone: info.phone || '' });
        }
        if (!auth.getUserToken()) {
            wx.reLaunch({ url: '/pages/login/login' });
        }
    },

    onName(e) {
        this.setData({ name: e.detail.value });
    },
    onPhone(e) {
        this.setData({ phone: e.detail.value });
    },

    async submit() {
        const name = (this.data.name || '').trim();
        const phone = (this.data.phone || '').trim();
        if (!name) {
            this.setData({ errorText: '请填写姓名' });
            return;
        }
        if (!/^1[3-9]\d{9}$/.test(phone)) {
            this.setData({ errorText: '请输入正确的 11 位手机号' });
            return;
        }
        if (this.data.loading) return;

        this.setData({ loading: true, errorText: '' });
        try {
            const data = await api.call('profile', { name, phone });
            const user = data.user || { name, phone, need_profile: false };
            auth.setUserInfo(user);
            app.globalData.userInfo = user;
            app.markDirty('board');
            app.markDirty('mine');
            wx.showToast({ title: '资料已保存', icon: 'success' });
            setTimeout(() => {
                wx.switchTab({ url: '/pages/board/board' });
            }, 600);
        } catch (err) {
            this.setData({ errorText: api.errMsg(err) });
        } finally {
            this.setData({ loading: false });
        }
    },
});

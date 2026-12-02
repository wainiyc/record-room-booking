'use strict';

const api = require('../../utils/api');
const auth = require('../../utils/auth');

Page({
    data: {
        username: '',
        password: '',
        errorText: '',
        loading: false,
    },

    onUsername(e) { this.setData({ username: e.detail.value }); },
    onPassword(e) { this.setData({ password: e.detail.value }); },
    goBack() { wx.navigateBack(); },

    async submit() {
        const username = (this.data.username || '').trim();
        const password = this.data.password || '';
        if (!username || !password) {
            this.setData({ errorText: '请输入管理员账号和密码' });
            return;
        }
        if (this.data.loading) return;
        this.setData({ loading: true, errorText: '' });
        try {
            const data = await api.call('adminLogin', { username, password });
            auth.setAdminToken(data.token);
            auth.setAdminInfo(data.admin);
            wx.reLaunch({ url: '/pages/admin/admin' });
        } catch (err) {
            this.setData({ errorText: api.errMsg(err) });
        } finally {
            this.setData({ loading: false });
        }
    },
});

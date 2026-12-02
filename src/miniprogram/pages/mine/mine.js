'use strict';

const api = require('../../utils/api');
const auth = require('../../utils/auth');
const dt = require('../../utils/datetime');
const app = getApp();

Page({
    data: {
        list: [],
        total: 0,
        viewState: 'loading',
        errorText: '',
    },

    onShow() {
        const info = auth.getUserInfo();
        if (!auth.getUserToken() || !info) {
            wx.reLaunch({ url: '/pages/login/login' });
            return;
        }
        if (info.need_profile) {
            wx.reLaunch({ url: '/pages/profile-complete/profile-complete' });
            return;
        }
        if (app.takeDirty('mine') || this.data.viewState !== 'ready') this.load();
    },

    onPullDownRefresh() {
        this.load().finally(() => wx.stopPullDownRefresh());
    },

    load() {
        this.setData({ viewState: 'loading', errorText: '' });
        return api.call('mine')
            .then((data) => {
                const list = (data.list || []).map((item) => Object.assign({}, item, {
                    timeText: dt.range(item.start_time, item.end_time),
                }));
                this.setData({
                    list,
                    total: data.total || list.length,
                    viewState: list.length ? 'ready' : 'empty',
                });
            })
            .catch((err) => this.setData({ viewState: 'error', errorText: api.errMsg(err) }));
    },

    viewDetail(e) {
        wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id });
    },

    editItem(e) {
        wx.navigateTo({ url: '/pages/book/book?id=' + e.currentTarget.dataset.id });
    },

    cancelItem(e) {
        const id = e.currentTarget.dataset.id;
        wx.showModal({
            title: '取消预约',
            content: '确定取消这条预约吗？取消后该时段将释放给其他人。',
            confirmColor: '#ef4444',
            success: (r) => {
                if (!r.confirm) return;
                wx.showLoading({ title: '处理中' });
                api.call('cancel', { id })
                    .then(() => {
                        app.markDirty('board');
                        app.markDirty('mine');
                        wx.showToast({ title: '已取消', icon: 'success' });
                        this.load();
                    })
                    .catch((err) => wx.showToast({ title: api.errMsg(err), icon: 'none' }))
                    .finally(() => wx.hideLoading());
            },
        });
    },

    goBook() {
        wx.navigateTo({ url: '/pages/book/book' });
    },
});

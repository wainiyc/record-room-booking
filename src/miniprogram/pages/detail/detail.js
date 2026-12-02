'use strict';

const api = require('../../utils/api');
const dt = require('../../utils/datetime');
const app = getApp();

Page({
    data: {
        id: 0,
        r: null,
        viewState: 'loading',
        errorText: '',
    },

    onLoad(options) {
        this.setData({ id: Number(options && options.id ? options.id : 0) });
    },

    onShow() {
        if (!this.data.id) {
            this.setData({ viewState: 'error', errorText: '缺少预约 ID' });
            return;
        }
        this.load();
    },

    load() {
        this.setData({ viewState: 'loading', errorText: '' });
        return api.call('detail', { id: this.data.id })
            .then((data) => {
                const r = Object.assign({}, data.reservation || {}, {
                    timeText: dt.range(
                        (data.reservation || {}).start_time,
                        (data.reservation || {}).end_time
                    ),
                });
                this.setData({ r, viewState: 'ready' });
            })
            .catch((err) => this.setData({ viewState: 'error', errorText: api.errMsg(err) }));
    },

    editItem() {
        wx.navigateTo({ url: '/pages/book/book?id=' + this.data.id });
    },

    cancelItem() {
        wx.showModal({
            title: '取消预约',
            content: '确定取消这条预约吗？取消后该时段将释放给其他人。',
            confirmColor: '#ef4444',
            success: (res) => {
                if (!res.confirm) return;
                api.call('cancel', { id: this.data.id })
                    .then(() => {
                        app.markDirty('board');
                        app.markDirty('mine');
                        wx.showToast({ title: '已取消', icon: 'success' });
                        this.load();
                    })
                    .catch((err) => wx.showToast({ title: api.errMsg(err), icon: 'none' }));
            },
        });
    },
});

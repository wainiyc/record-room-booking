'use strict';

const api = require('../../utils/api');
const dt = require('../../utils/datetime');
const app = getApp();

Page({
    data: {
        isEdit: false,
        editId: 0,
        minDate: '',
        startDate: '',
        startTime: '',
        endDate: '',
        endTime: '',
        purposes: ['录课', '开会', '教研', '其他'],
        purposeIndex: 0,
        purpose: '录课',
        showExtra: false,
        extra: '',
        errorText: '',
        conflict: null,
        loading: false,
    },

    onLoad(options) {
        const defaults = dt.defaultBooking();
        const date = options && options.date ? options.date : '';
        let startDate = defaults.startDate;
        if (date && date >= dt.todayStr()) startDate = date;
        this.setData({
            minDate: dt.todayStr(),
            startDate,
            startTime: defaults.startTime,
            endDate: startDate,
            endTime: defaults.endTime,
        });

        if (options && options.id) {
            const id = Number(options.id);
            if (id > 0) {
                this.setData({ isEdit: true, editId: id });
                wx.setNavigationBarTitle({ title: '修改预约' });
                this.loadDetail(id);
            }
        }
    },

    loadDetail(id) {
        wx.showLoading({ title: '加载中' });
        api.call('detail', { id })
            .then((data) => {
                const r = data.reservation || {};
                const a = dt.fromSql(r.start_time);
                const b = dt.fromSql(r.end_time);
                const idx = Math.max(0, this.data.purposes.indexOf(r.purpose));
                this.setData({
                    startDate: a.date,
                    startTime: a.time,
                    endDate: b.date,
                    endTime: b.time,
                    purposeIndex: idx,
                    purpose: this.data.purposes[idx],
                    showExtra: this.data.purposes[idx] === '其他',
                    extra: r.purpose_extra || '',
                });
            })
            .catch((err) => this.setData({ errorText: api.errMsg(err) }))
            .finally(() => wx.hideLoading());
    },

    onStartDate(e) { this.setData({ startDate: e.detail.value }); },
    onStartTime(e) { this.setData({ startTime: e.detail.value }); },
    onEndDate(e) { this.setData({ endDate: e.detail.value }); },
    onEndTime(e) { this.setData({ endTime: e.detail.value }); },
    onExtra(e) { this.setData({ extra: e.detail.value }); },
    onPurpose(e) {
        const i = Number(e.detail.value);
        this.setData({
            purposeIndex: i,
            purpose: this.data.purposes[i],
            showExtra: this.data.purposes[i] === '其他',
        });
    },

    goBack() { wx.navigateBack(); },

    async submit() {
        if (this.data.loading) return;
        const start = dt.toSql(this.data.startDate, this.data.startTime);
        const end = dt.toSql(this.data.endDate, this.data.endTime);
        const extra = (this.data.extra || '').trim();

        if (end <= start) {
            this.setData({ errorText: '结束时间必须晚于开始时间' });
            return;
        }
        if (this.data.purpose === '其他' && !extra) {
            this.setData({ errorText: '用途选择「其他」时，必须填写补充说明' });
            return;
        }

        const payload = {
            start_time: start,
            end_time: end,
            purpose: this.data.purpose,
            purpose_extra: extra,
        };
        if (this.data.isEdit) payload.id = this.data.editId;

        this.setData({ loading: true, errorText: '', conflict: null });
        try {
            const data = await api.call('save', payload);
            app.markDirty('board');
            app.markDirty('mine');
            wx.showToast({ title: data.is_update ? '已保存修改' : '预约成功', icon: 'success' });
            setTimeout(() => wx.navigateBack(), 700);
        } catch (err) {
            const c = err && err.code === 409 && err.data && err.data.conflict ? err.data.conflict : null;
            if (c) {
                const isMaint = c.type === 'maintenance';
                this.setData({
                    errorText: api.errMsg(err),
                    conflict: {
                        id: c.id || 0,
                        timeText: dt.range(c.start_time, c.end_time),
                        nameText: isMaint ? '维护：' + (c.title || '') : (c.user_name || '') + '  ' + (c.phone || ''),
                        purposeText: isMaint ? '' : '用途：' + (c.purpose || '') + (c.purpose_extra ? '（' + c.purpose_extra + '）' : ''),
                        remark: c.remark || '',
                        canView: !isMaint && c.id > 0,
                        canCancel: !isMaint && !!c.mine && !!c.can_cancel,
                    },
                });
            } else {
                this.setData({ errorText: api.errMsg(err) });
                if (err && err.code === 428) {
                    setTimeout(() => wx.reLaunch({ url: '/pages/profile-complete/profile-complete' }), 900);
                }
            }
        } finally {
            this.setData({ loading: false });
        }
    },

    viewConflict() {
        const id = this.data.conflict && this.data.conflict.id;
        if (id) wx.navigateTo({ url: '/pages/detail/detail?id=' + id });
    },

    async cancelConflict() {
        const id = this.data.conflict && this.data.conflict.id;
        if (!id) return;
        try {
            await api.call('cancel', { id, reason: '因时间冲突自行取消' });
            app.markDirty('board');
            app.markDirty('mine');
            this.setData({ conflict: null, errorText: '' });
            wx.showToast({ title: '已取消，可重新提交', icon: 'success' });
        } catch (err) {
            wx.showToast({ title: api.errMsg(err), icon: 'none' });
        }
    },
});

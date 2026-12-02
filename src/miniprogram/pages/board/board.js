'use strict';

const api = require('../../utils/api');
const auth = require('../../utils/auth');
const dt = require('../../utils/datetime');
const app = getApp();

function buildDays(offset) {
    const base = dt.addDays(dt.todayStr(), offset * 7);
    const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return Array.from({ length: 7 }, (_, i) => {
        const date = dt.addDays(base, i);
        const parts = date.split('-').map(Number);
        const wd = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
        return {
            date,
            day: Number(date.slice(8)),
            weekday: names[wd],
            isToday: date === dt.todayStr(),
        };
    });
}

Page({
    data: {
        siteName: '录播教室预约管理系统',
        userName: '',
        announcement: '',
        days: [],
        selectedDate: '',
        selectedLabel: '',
        weekOffset: 0,
        weekRange: '',
        events: [],
        viewState: 'loading',
        errorText: '',
    },

    onLoad() {
        const days = buildDays(0);
        this.setData({
            days,
            selectedDate: dt.todayStr(),
            siteName: app.globalData.siteName || '录播教室预约管理系统',
            announcement: app.globalData.announcement || '',
        });
        this.updateLabels();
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
        this.setData({
            userName: info.name || '微信用户',
            siteName: app.globalData.siteName || '录播教室预约管理系统',
            announcement: app.globalData.announcement || '',
        });
        if (app.takeDirty('board') || this.data.viewState !== 'ready') this.load();
    },

    onPullDownRefresh() {
        this.load().finally(() => wx.stopPullDownRefresh());
    },

    updateLabels() {
        const days = this.data.days;
        if (!days.length) return;
        const first = days[0].date;
        const last = days[6].date;
        const sel = this.data.selectedDate;
        this.setData({
            weekRange: first.slice(5) + ' ~ ' + last.slice(5),
            selectedLabel: Number(sel.slice(5, 7)) + '月' + Number(sel.slice(8, 10)) + '日 ' + dt.weekdayCn(sel),
        });
    },

    load() {
        this.setData({ viewState: 'loading', errorText: '' });
        const from = this.data.selectedDate + ' 00:00:00';
        const to = dt.addDays(this.data.selectedDate, 1) + ' 00:00:00';
        return api.call('calendar', { from, to })
            .then((data) => {
                const events = (data.events || []).map((e) => {
                    const p = e.extendedProps || {};
                    const isMaintenance = p.type === 'maintenance';
                    return {
                        id: e.id,
                        rid: p.rid || 0,
                        isMaintenance,
                        title: isMaintenance ? '维护：' + e.title.replace(/^维护：/, '') : e.title,
                        badge: isMaintenance ? '维护' : (p.mine ? '我的' : (p.closed ? '已结束' : '他人')),
                        mine: !!p.mine,
                        timeText: dt.range(e.start, e.end),
                        purpose: p.purpose ? p.purpose + (p.extra ? '（' + p.extra + '）' : '') : '',
                        remark: p.remark || '',
                    };
                });
                app.globalData.announcement = data.announcement || app.globalData.announcement;
                this.setData({
                    events,
                    viewState: events.length ? 'ready' : 'empty',
                });
            })
            .catch((err) => {
                this.setData({ viewState: 'error', errorText: api.errMsg(err) });
            });
    },

    onSelectDate(e) {
        const date = e.currentTarget.dataset.date;
        if (!date || date === this.data.selectedDate) return;
        this.setData({ selectedDate: date });
        this.updateLabels();
        this.load();
    },

    prevWeek() {
        const offset = this.data.weekOffset - 1;
        const days = buildDays(offset);
        this.setData({ weekOffset: offset, days, selectedDate: days[0].date });
        this.updateLabels();
        this.load();
    },

    nextWeek() {
        const offset = this.data.weekOffset + 1;
        const days = buildDays(offset);
        this.setData({ weekOffset: offset, days, selectedDate: days[0].date });
        this.updateLabels();
        this.load();
    },

    onEventTap(e) {
        const ds = e.currentTarget.dataset;
        if (ds.maint) {
            wx.showToast({ title: ds.remark || '该时段为维护期，不可预约', icon: 'none', duration: 2500 });
            return;
        }
        wx.navigateTo({ url: '/pages/detail/detail?id=' + ds.rid });
    },

    goBook() {
        wx.navigateTo({ url: '/pages/book/book?date=' + this.data.selectedDate });
    },
});

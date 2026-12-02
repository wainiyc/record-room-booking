'use strict';

const auth = require('./utils/auth');

App({
    globalData: {
        siteName: '录播教室预约管理系统',
        announcement: '',
        devMode: false,
        userInfo: null,
        dirty: { board: true, mine: true, admin: true },
    },

    onLaunch() {
        const info = auth.getUserInfo();
        if (info && info.name) this.globalData.userInfo = info;
    },

    /** 标记某个列表需要刷新（预约成功 / 取消 / 修改后调用） */
    markDirty(name) {
        this.globalData.dirty[name] = true;
    },

    /** 取出并清除刷新标记 */
    takeDirty(name) {
        const value = !!this.globalData.dirty[name];
        this.globalData.dirty[name] = false;
        return value;
    },
});

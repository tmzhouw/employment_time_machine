const config = require('./config');

App({
  globalData: {
    appName: config.APP_NAME,
    orgName: config.ORG_NAME,
    user: null,
  },

  onLaunch() {
    try {
      const cachedUser = wx.getStorageSync('etm_mp_user');
      if (cachedUser) {
        this.globalData.user = cachedUser;
      }
    } catch (e) {
      // ignore storage read error
    }
    this.checkForUpdate();
  },

  checkForUpdate() {
    if (!wx.canIUse || !wx.canIUse('getUpdateManager')) return;
    try {
      const updateManager = wx.getUpdateManager();
      updateManager.onUpdateReady(() => {
        wx.showModal({
          title: '发现新版本',
          content: '新版本已准备就绪，是否立即重启以完成更新？',
          confirmText: '立即重启',
          cancelText: '稍后',
          confirmColor: '#1E3A8A',
          success(res) {
            if (res.confirm) {
              updateManager.applyUpdate();
            }
          },
        });
      });
      updateManager.onUpdateFailed(() => {
        wx.showToast({ title: '新版本下载失败，请稍后重试', icon: 'none' });
      });
    } catch (e) {
      // ignore update manager error
    }
  },
});

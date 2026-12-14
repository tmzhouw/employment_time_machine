const {
  getToken,
  getStoredUser,
  saveSession,
  updateStoredUser,
  clearSession,
  routeToLogin,
  routeByUserRole,
  request,
  haptic,
  hideHomeButton,
} = require('../../utils/request');

Page({
  data: {
    forced: false,
    user: {},
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
    showCurrent: false,
    showNew: false,
    showConfirm: false,
    focusField: '',
    submitting: false,
    errorMsg: '',
  },

  onLoad(options) {
    const token = getToken();
    const user = getStoredUser();
    if (!token || !user || !user.role) {
      routeToLogin('silentChecked=1&skipSilent=1&tab=password');
      return;
    }

    const forced =
      (options && options.forced === '1') || Boolean(user.mustChangePassword);

    if (forced) {
      wx.setNavigationBarTitle({ title: '首次登录改密' });
      hideHomeButton();
    }

    this.setData({
      forced,
      user,
    });
  },

  onShow() {
    if (this.data.forced) hideHomeButton();
  },

  onInput(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({
      [field]: e.detail.value,
      errorMsg: '',
    });
  },

  onFocusNext(e) {
    const next = e.currentTarget.dataset.next;
    if (!next) return;
    this.setData({ focusField: '' }, () => {
      this.setData({ focusField: next });
    });
  },

  onFieldBlur() {
    if (this.data.focusField) {
      this.setData({ focusField: '' });
    }
  },

  toggleVisibility(e) {
    const key = e.currentTarget.dataset.key;
    if (!key) return;
    haptic('light');
    this.setData({ [key]: !this.data[key] });
  },

  validateForm() {
    const { forced, currentPassword, newPassword, confirmPassword } = this.data;
    if (!forced && !currentPassword) {
      return '请输入当前登录密码';
    }
    if (!newPassword || newPassword.length < 6) {
      return '新密码长度不能少于 6 位';
    }
    if (!forced && currentPassword === newPassword) {
      return '新密码不能与当前密码相同';
    }
    if (newPassword !== confirmPassword) {
      return '两次输入的新密码不一致，请核对';
    }
    return '';
  },

  async handleSubmit() {
    if (this.data.submitting) return;
    const err = this.validateForm();
    if (err) {
      this.setData({ errorMsg: err });
      return;
    }

    this.setData({ submitting: true, errorMsg: '' });
    try {
      const payload = {
        newPassword: this.data.newPassword,
      };
      if (!this.data.forced) {
        payload.currentPassword = this.data.currentPassword;
      }

      const res = await request({
        path: '/api/mp/auth/password',
        method: 'POST',
        data: payload,
      });

      haptic('light');

      // 若后端已返回全新会话 Token，无缝续期当前设备；若连接的是旧版后端（仅吊销未签发新 Token），平滑引导重新登录避免 401 报错
      if (res && res.token) {
        const updatedUser = updateStoredUser({ mustChangePassword: false });
        saveSession(res.token, updatedUser);
        wx.showToast({
          title: '密码修改成功',
          icon: 'success',
        });

        setTimeout(() => {
          if (this.data.forced) {
            routeByUserRole(updatedUser || getStoredUser());
          } else {
            wx.navigateBack({
              delta: 1,
              fail: () => {
                routeByUserRole(updatedUser || getStoredUser());
              },
            });
          }
        }, 380);
      } else {
        clearSession();
        wx.showToast({
          title: '密码已更新，请重新登录',
          icon: 'none',
        });
        setTimeout(() => {
          routeToLogin('silentChecked=1&skipSilent=1&tab=password');
        }, 380);
      }
    } catch (e) {
      this.setData({
        errorMsg: (e && e.message) || '修改密码失败，请核对后重试',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  handleSwitchAccount() {
    haptic('light');
    wx.showModal({
      title: '切换其他账号',
      content: '确定退出当前账号并返回登录页吗？',
      confirmText: '退出登录',
      confirmColor: '#1E3A8A',
      success: (res) => {
        if (!res.confirm) return;
        clearSession();
        routeToLogin('silentChecked=1&skipSilent=1&tab=password');
      },
    });
  },
});

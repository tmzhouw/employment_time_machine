const config = require('../../config');
const {
  getToken,
  getStoredUser,
  saveSession,
  routeByUserRole,
  getWxLoginCode,
  request,
  haptic,
  hideHomeButton,
} = require('../../utils/request');

function getMiniProgramEnvVersion() {
  try {
    if (typeof wx.getAccountInfoSync === 'function') {
      const info = wx.getAccountInfoSync();
      return (info && info.miniProgram && info.miniProgram.envVersion) || 'release';
    }
  } catch (e) {
    // fallback to release for safety
  }
  return 'release';
}

function svgIconUri(inner) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#64748B" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const INPUT_ICONS = {
  user: svgIconUri(
    '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'
  ),
  lock: svgIconUri(
    '<rect x="4.5" y="11" width="15" height="9.5" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>'
  ),
};

Page({
  data: {
    appName: config.APP_NAME,
    orgName: config.ORG_NAME,
    userIcon: INPUT_ICONS.user,
    lockIcon: INPUT_ICONS.lock,
    checkingSilent: false,
    wechatConfigured: false,
    isDevOrTrial: false,
    loginTab: 'password',
    username: '',
    password: '',
    showPassword: false,
    focusPassword: false,
    bindWeChat: true,
    submitting: false,
    errorMsg: '',
    needPrivacyAuth: false,
    privacyContractName: '《天门用工监测隐私保护指引》',
    showPrivacyModal: false,
  },

  onLoad(options) {
    hideHomeButton();
    const opts = options || {};
    const existingToken = getToken();
    const existingUser = getStoredUser();
    if (existingToken && existingUser && existingUser.role) {
      routeByUserRole(existingUser);
      return;
    }

    const envVersion = getMiniProgramEnvVersion();
    const isDevOrTrial = envVersion === 'develop' || envVersion === 'trial';
    this.setData({ isDevOrTrial });

    this.initPrivacyCompliance();

    const silentChecked = opts.silentChecked === '1' || opts.silentChecked === 'true';
    const skipSilent = opts.skipSilent === '1';

    if (silentChecked || skipSilent) {
      if (opts.wechat === '1') {
        this.setData({
          checkingSilent: false,
          wechatConfigured: true,
          loginTab: 'quick',
        });
      } else if (opts.wechat === '0') {
        this.setData({
          checkingSilent: false,
          wechatConfigured: false,
          loginTab: 'password',
        });
      } else {
        this.setData({ checkingSilent: false });
        this.fetchAuthMetaQuietly();
      }
      return;
    }

    this.trySilentWeChatLogin();
  },

  onShow() {
    hideHomeButton();
  },

  onUnload() {
    this._privacyResolve = null;
  },

  initPrivacyCompliance() {
    try {
      if (typeof wx.getPrivacySetting === 'function') {
        wx.getPrivacySetting({
          success: (res) => {
            if (res) {
              this.setData({
                needPrivacyAuth: Boolean(res.needAuthorization),
                privacyContractName:
                  res.privacyContractName || '《天门用工监测隐私保护指引》',
              });
            }
          },
        });
      }
      if (typeof wx.onNeedPrivacyAuthorization === 'function') {
        wx.onNeedPrivacyAuthorization((resolve) => {
          this._privacyResolve = resolve;
          this.setData({
            needPrivacyAuth: true,
            showPrivacyModal: true,
          });
        });
      }
    } catch (e) {
      // ignore on unsupported base libraries
    }
  },

  openPrivacyContract() {
    haptic('light');
    if (typeof wx.openPrivacyContract === 'function') {
      wx.openPrivacyContract({
        fail: () => {
          wx.showToast({
            title: '请先在微信端完成隐私指引配置',
            icon: 'none',
          });
        },
      });
    } else {
      wx.showModal({
        title: '隐私保护说明',
        content:
          '本小程序由天门市劳动就业管理局运营，仅在您授权后收集必要手机号与身份凭证用于企业用工直报与政务监测身份核验。',
        showCancel: false,
        confirmColor: '#1E3A8A',
      });
    }
  },

  handleAgreePrivacy() {
    haptic('light');
    this.setData({
      needPrivacyAuth: false,
      showPrivacyModal: false,
    });
    if (typeof this._privacyResolve === 'function') {
      const resolve = this._privacyResolve;
      this._privacyResolve = null;
      resolve({ buttonId: 'agree-privacy-btn', event: 'agree' });
    }
  },

  handleDeclinePrivacy() {
    this.setData({
      showPrivacyModal: false,
      errorMsg: '未同意隐私保护指引无法使用手机号快捷授权，可改用账号密码登录',
    });
    if (typeof this._privacyResolve === 'function') {
      const resolve = this._privacyResolve;
      this._privacyResolve = null;
      resolve({ event: 'disagree' });
    }
  },

  async fetchAuthMetaQuietly() {
    try {
      const meta = await request({
        path: '/api/mp/auth/login',
        method: 'GET',
        skipAuthRedirect: true,
        timeout: 8000,
      });
      const wechatConfigured = Boolean(meta && meta.wechatConfigured);
      this.setData({
        wechatConfigured,
        loginTab: wechatConfigured ? 'quick' : 'password',
      });
    } catch (e) {
      this.setData({
        wechatConfigured: false,
        loginTab: 'password',
      });
    }
  },

  async trySilentWeChatLogin() {
    this.setData({ checkingSilent: true, errorMsg: '' });
    try {
      const meta = await request({
        path: '/api/mp/auth/login',
        method: 'GET',
        skipAuthRedirect: true,
        timeout: 8000,
      });
      const wechatConfigured = Boolean(meta && meta.wechatConfigured);
      if (!wechatConfigured) {
        this.setData({
          wechatConfigured: false,
          loginTab: 'password',
          checkingSilent: false,
        });
        return;
      }

      const wxCode = await getWxLoginCode();
      if (!wxCode) {
        this.setData({
          wechatConfigured: true,
          loginTab: 'quick',
          checkingSilent: false,
        });
        return;
      }

      const res = await request({
        path: '/api/mp/auth/login',
        method: 'POST',
        data: { mode: 'wechat_silent', wxCode },
        skipAuthRedirect: true,
      });

      if (res && res.authenticated && res.token && res.user) {
        const userToSave = Object.assign({}, res.user, { wechatBound: true });
        saveSession(res.token, userToSave);
        haptic('light');
        routeByUserRole(userToSave);
        return;
      }

      this.setData({
        wechatConfigured: true,
        loginTab: 'quick',
        checkingSilent: false,
      });
    } catch (err) {
      this.setData({
        checkingSilent: false,
        wechatConfigured: false,
        loginTab: 'password',
        errorMsg: (err && err.message) || '',
      });
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.loginTab) return;
    if (tab === 'quick' && !this.data.wechatConfigured && !this.data.isDevOrTrial) {
      return;
    }
    haptic('light');
    this.setData({ loginTab: tab, errorMsg: '' });
  },

  onUsernameInput(e) {
    this.setData({ username: e.detail.value, errorMsg: '' });
  },

  onUsernameConfirm() {
    this.setData({ focusPassword: false }, () => {
      this.setData({ focusPassword: true });
    });
  },

  onPasswordInput(e) {
    this.setData({ password: e.detail.value, errorMsg: '' });
  },

  onPasswordBlur() {
    if (this.data.focusPassword) {
      this.setData({ focusPassword: false });
    }
  },

  toggleShowPassword() {
    haptic('light');
    this.setData({ showPassword: !this.data.showPassword });
  },

  toggleBindWeChat() {
    haptic('light');
    this.setData({ bindWeChat: !this.data.bindWeChat });
  },

  async handleWeChatPhoneLogin(e) {
    const detail = (e && e.detail) || {};
    if (!detail.code) {
      if (detail.errMsg && detail.errMsg.indexOf('deny') !== -1) {
        this.setData({
          errorMsg: '您已取消手机号授权，也可切换至账号密码登录',
        });
      }
      return;
    }

    this.setData({ submitting: true, errorMsg: '' });
    try {
      const wxCode = await getWxLoginCode();
      const res = await request({
        path: '/api/mp/auth/login',
        method: 'POST',
        data: {
          mode: 'wechat_phone',
          phoneCode: detail.code,
          wxCode,
        },
        skipAuthRedirect: true,
      });

      if (res && res.authenticated && res.token && res.user) {
        const userToSave = Object.assign({}, res.user, { wechatBound: true });
        saveSession(res.token, userToSave);
        haptic('light');
        wx.showToast({ title: '登录成功', icon: 'success' });
        setTimeout(() => {
          routeByUserRole(userToSave);
        }, 250);
      }
    } catch (err) {
      this.setData({
        errorMsg: (err && err.message) || '手机号免密登录失败，请改用账号密码登录',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  async handlePasswordLogin() {
    if (this.data.submitting) return;
    const username = (this.data.username || '').trim();
    const password = this.data.password || '';
    if (!username || !password) {
      this.setData({ errorMsg: '请输入完整的登录账号和密码' });
      return;
    }

    this.setData({ submitting: true, errorMsg: '' });
    try {
      const wxCode =
        this.data.wechatConfigured && this.data.bindWeChat
          ? await getWxLoginCode()
          : '';
      const res = await request({
        path: '/api/mp/auth/login',
        method: 'POST',
        data: {
          mode: 'password',
          username,
          password,
          wxCode,
          bindWeChat: this.data.bindWeChat,
        },
        skipAuthRedirect: true,
      });

      if (res && res.authenticated && res.token && res.user) {
        const userToSave = Object.assign({}, res.user, {
          wechatBound:
            typeof res.wechatBound === 'boolean' ? res.wechatBound : undefined,
        });
        saveSession(res.token, userToSave);
        haptic('light');
        wx.showToast({ title: '登录成功', icon: 'success' });
        setTimeout(() => {
          routeByUserRole(userToSave);
        }, 250);
      }
    } catch (err) {
      this.setData({
        errorMsg: (err && err.message) || '登录失败，请核对账号密码后重试',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },
});

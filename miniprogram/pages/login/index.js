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
const { getNavMetrics } = require('../../utils/nav');

const INITIAL_NAV = getNavMetrics();
const INITIAL_HERO_PAD_TOP = INITIAL_NAV.navTop + INITIAL_NAV.navHeight + 10;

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

const ENV_VERSION = getMiniProgramEnvVersion();
const INITIAL_IS_DEV_OR_TRIAL =
  ENV_VERSION === 'develop' || ENV_VERSION === 'trial';
const PRIVACY_STORAGE_KEY = 'etm_mp_privacy_ok';

function sanitizePrivacyTitle(raw) {
  const s = String(raw || '').trim();
  if (!s || /wxid_|测试号/i.test(s) || s.length > 18) {
    return '《用户隐私保护指引》';
  }
  return s;
}

function getStoredPrivacyAgreed() {
  try {
    return wx.getStorageSync(PRIVACY_STORAGE_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function saveStoredPrivacyAgreed(agreed) {
  try {
    if (agreed) {
      wx.setStorageSync(PRIVACY_STORAGE_KEY, '1');
    } else {
      wx.removeStorageSync(PRIVACY_STORAGE_KEY);
    }
  } catch (e) {
    // ignore storage write failure
  }
}

Page({
  data: {
    appName: config.PLATFORM_FULL_NAME || config.APP_NAME,
    orgName: config.ORG_NAME,
    heroPadTop: INITIAL_HERO_PAD_TOP,
    userIcon: INPUT_ICONS.user,
    lockIcon: INPUT_ICONS.lock,
    checkingSilent: false,
    wechatConfigured: false,
    wechatBoundHint: false,
    isDevOrTrial: INITIAL_IS_DEV_OR_TRIAL,
    loginTab: 'password',
    username: '',
    password: '',
    showPassword: false,
    focusPassword: false,
    bindWeChat: true,
    agreedPrivacy: getStoredPrivacyAgreed(),
    submitting: false,
    errorMsg: '',
    needPrivacyAuth: false,
    privacyContractName: '《用户隐私保护指引》',
    displayPrivacyName: '《用户隐私保护指引》',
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

    this.initPrivacyCompliance();

    const silentChecked = opts.silentChecked === '1' || opts.silentChecked === 'true';
    const skipSilent = opts.skipSilent === '1';

    if (silentChecked || skipSilent) {
      const preferPwd = opts.tab === 'password';
      const boundHint = opts.bound === '1';
      if (opts.wechat === '1') {
        this.setData({
          checkingSilent: false,
          wechatConfigured: true,
          wechatBoundHint: boundHint,
          loginTab: preferPwd && !boundHint ? 'password' : 'quick',
        });
      } else if (opts.wechat === '0') {
        this.setData({
          checkingSilent: false,
          wechatConfigured: false,
          wechatBoundHint: false,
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
    this._pendingPasswordLogin = false;
    this._pendingBoundLogin = false;
  },

  initPrivacyCompliance() {
    try {
      if (typeof wx.getPrivacySetting === 'function') {
        wx.getPrivacySetting({
          success: (res) => {
            if (res) {
              const rawName = res.privacyContractName || '《用户隐私保护指引》';
              const needAuth = Boolean(res.needAuthorization);
              const patch = {
                needPrivacyAuth: needAuth,
                privacyContractName: rawName,
                displayPrivacyName: sanitizePrivacyTitle(rawName),
              };
              if (needAuth) {
                patch.agreedPrivacy = false;
              }
              this.setData(patch);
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

  toggleAgreePrivacy() {
    haptic('light');
    const next = !this.data.agreedPrivacy;
    saveStoredPrivacyAgreed(next);
    this.setData({
      agreedPrivacy: next,
      errorMsg: '',
    });
  },

  promptPrivacyForQuick() {
    haptic('light');
    this._pendingPasswordLogin = false;
    this.setData({
      showPrivacyModal: true,
      errorMsg: '',
    });
  },

  openPrivacyContract() {
    haptic('light');
    if (typeof wx.openPrivacyContract === 'function') {
      wx.openPrivacyContract({
        fail: () => {
          wx.showModal({
            title: '用户隐私保护说明',
            content:
              '本小程序仅在您授权或登录后处理必要的身份凭证、手机号与企业月度用工报送数据，严格保障信息安全。',
            showCancel: false,
            confirmColor: '#1E3A8A',
          });
        },
      });
    } else {
      wx.showModal({
        title: '用户隐私保护说明',
        content:
          '本小程序仅在您授权或登录后处理必要的身份凭证、手机号与企业月度用工报送数据，严格保障信息安全。',
        showCancel: false,
        confirmColor: '#1E3A8A',
      });
    }
  },

  handleAgreePrivacy() {
    haptic('light');
    saveStoredPrivacyAgreed(true);
    const shouldResumePwd = Boolean(this._pendingPasswordLogin);
    const shouldResumeBound = Boolean(this._pendingBoundLogin);
    this._pendingPasswordLogin = false;
    this._pendingBoundLogin = false;
    this.setData({
      agreedPrivacy: true,
      needPrivacyAuth: false,
      showPrivacyModal: false,
      errorMsg: '',
    });
    if (typeof this._privacyResolve === 'function') {
      const resolve = this._privacyResolve;
      this._privacyResolve = null;
      resolve({ buttonId: 'agree-privacy-btn', event: 'agree' });
    }
    if (shouldResumeBound) {
      this.handleWeChatBoundLogin();
    } else if (shouldResumePwd) {
      this.handlePasswordLogin();
    }
  },

  handleDeclinePrivacy() {
    this._pendingPasswordLogin = false;
    this._pendingBoundLogin = false;
    this.setData({
      showPrivacyModal: false,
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

  async handleWeChatBoundLogin() {
    if (this.data.submitting) return;
    if (!this.data.agreedPrivacy) {
      this._pendingBoundLogin = true;
      this.setData({ showPrivacyModal: true, errorMsg: '' });
      return;
    }

    this.setData({ submitting: true, errorMsg: '' });
    let navigated = false;
    try {
      const wxCode = await getWxLoginCode();
      if (!wxCode) {
        this.setData({ errorMsg: '获取微信凭证失败，请重试或改用账号密码登录' });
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
        navigated = true;
        haptic('light');
        routeByUserRole(userToSave);
        return;
      }
      this.setData({
        wechatBoundHint: false,
        loginTab: 'password',
        errorMsg: '当前微信号尚未绑定账号，请先使用账号密码登录完成绑定',
      });
    } catch (err) {
      this.setData({
        errorMsg: (err && err.message) || '微信免密登录失败，请改用账号密码登录',
      });
    } finally {
      if (!navigated) {
        this.setData({ submitting: false });
      }
    }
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
    let navigated = false;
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
        navigated = true;
        haptic('light');
        if (typeof wx.hideKeyboard === 'function') {
          try {
            wx.hideKeyboard();
          } catch (e) {
            // ignore
          }
        }
        routeByUserRole(userToSave);
        return;
      }
    } catch (err) {
      this.setData({
        errorMsg: (err && err.message) || '手机号免密登录失败，请改用账号密码登录',
      });
    } finally {
      if (!navigated) {
        this.setData({ submitting: false });
      }
    }
  },

  async handlePasswordLogin() {
    if (this.data.submitting) return;
    const username = (this.data.username || '').trim();
    const password = this.data.password || '';
    if (!username || !password) {
      this.setData({ errorMsg: '请输入账号和登录密码' });
      return;
    }

    if (typeof wx.hideKeyboard === 'function') {
      try {
        wx.hideKeyboard();
      } catch (e) {
        // ignore
      }
    }

    if (!this.data.agreedPrivacy) {
      this._pendingPasswordLogin = true;
      this.setData({ showPrivacyModal: true, errorMsg: '' });
      return;
    }

    this.setData({ submitting: true, errorMsg: '' });
    let navigated = false;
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
        navigated = true;
        haptic('light');
        routeByUserRole(userToSave);
        return;
      }
    } catch (err) {
      this.setData({
        errorMsg: (err && err.message) || '登录失败，请核对账号密码后重试',
      });
    } finally {
      if (!navigated) {
        this.setData({ submitting: false });
      }
    }
  },
});

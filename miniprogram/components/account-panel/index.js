const config = require('../../config');
const {
  request,
  clearSession,
  routeToLogin,
  updateStoredUser,
  getWxLoginCode,
  haptic,
} = require('../../utils/request');
const cache = require('../../utils/cache');

const ROLE_LABEL_MAP = {
  ENTERPRISE: '企业联络员',
  SUPER_ADMIN: '市级总管',
  TOWN_ADMIN: '乡镇就业专干',
  GOV_VIEWER: '政务决策查阅',
};

function makeSvgUri(inner) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1E3A8A" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    inner +
    '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

const WECHAT_ICON = makeSvgUri(
  '<path d="M8.5 13.5c-3 0-5.5-2-5.5-4.6S5.5 4.3 8.5 4.3s5.5 2 5.5 4.6"/>' +
    '<path d="M15 9.5c3.3 0 6 2.2 6 4.9 0 1.4-.7 2.6-1.9 3.5l.5 2-2.2-1.1c-.8.3-1.6.4-2.4.4-3.3 0-6-2.2-6-4.9s2.7-4.8 6-4.8z"/>'
);

const LOCK_ICON = makeSvgUri(
  '<rect x="4" y="11" width="16" height="10" rx="2"/>' +
    '<path d="M8 11V7a4 4 0 0 1 8 0v4"/>'
);

function getAppVersionLabel() {
  try {
    if (typeof wx.getAccountInfoSync === 'function') {
      const info = wx.getAccountInfoSync();
      const mp = (info && info.miniProgram) || {};
      if (mp.version) return 'v' + mp.version;
      if (mp.envVersion === 'develop') return '开发版 v2.0';
      if (mp.envVersion === 'trial') return '体验版 v2.0';
    }
  } catch (e) {
    // ignore
  }
  return 'v2.0';
}

Component({
  options: {
    styleIsolation: 'apply-shared',
  },

  properties: {
    user: {
      type: Object,
      value: {},
    },
    company: {
      type: Object,
      value: null,
    },
  },

  data: {
    orgName: config.ORG_NAME,
    platformName: config.PLATFORM_FULL_NAME || config.APP_NAME,
    versionLabel: getAppVersionLabel(),
    wechatIcon: WECHAT_ICON,
    lockIcon: LOCK_ICON,
    isEnterprise: false,
    roleLabel: '系统用户',
    rolePillClass: 'acct-role-gov',
    avatarChar: '天',
    displayName: '未登录账号',
    orgTitle: '天门市劳动就业管理局',
    orgMeta: '',
    contactPerson: '',
    wechatBound: false,
    wechatConfigured: false,
    binding: false,
    busy: false,
  },

  observers: {
    'user, company': function (user, company) {
      this.syncProfileView(user, company);
    },
  },

  lifetimes: {
    attached() {
      this.syncProfileView(this.properties.user, this.properties.company);
      this.fetchBindStatus();
    },
  },

  pageLifetimes: {
    show() {
      this.fetchBindStatus();
    },
  },

  methods: {
    syncProfileView(rawUser, rawCompany) {
      const user = rawUser || {};
      const company = rawCompany || null;
      const role = user.role || '';
      const isEnterprise = role === 'ENTERPRISE';

      const roleLabel = user.roleLabel || ROLE_LABEL_MAP[role] || '认证用户';
      let rolePillClass = 'acct-role-gov';
      if (isEnterprise) {
        rolePillClass = 'acct-role-ent';
      } else if (role === 'SUPER_ADMIN') {
        rolePillClass = 'acct-role-super';
      }

      const displayName = user.username || '已登录用户';
      let orgTitle = '';
      let orgMeta = '';
      let contactPerson = '';

      if (isEnterprise) {
        orgTitle =
          (company && company.name) || user.companyName || '重点监测企业';
        const parts = [];
        if (company && company.town) parts.push(company.town);
        else if (user.town) parts.push(user.town);
        if (company && company.industry) parts.push(company.industry);
        orgMeta = parts.join(' · ') || '重点监测企业';
        contactPerson = (company && company.contactPerson) || '';
      } else {
        if (role === 'TOWN_ADMIN') {
          orgTitle = user.town ? user.town + '就业服务站' : config.ORG_NAME;
          orgMeta = '本辖区月报审核与催报';
        } else if (role === 'SUPER_ADMIN') {
          orgTitle = config.ORG_NAME;
          orgMeta = '全市统筹与月报审核';
        } else {
          orgTitle = config.ORG_NAME;
          orgMeta = '用工简报与分析报告查阅';
        }
      }

      let avatarChar = '天';
      if (isEnterprise && orgTitle) {
        avatarChar = orgTitle.slice(0, 1);
      } else if (role === 'SUPER_ADMIN') {
        avatarChar = '市';
      } else if (role === 'TOWN_ADMIN') {
        avatarChar = '镇';
      } else if (role === 'GOV_VIEWER') {
        avatarChar = '政';
      }

      const nextData = {
        isEnterprise,
        roleLabel,
        rolePillClass,
        avatarChar,
        displayName,
        orgTitle,
        orgMeta,
        contactPerson,
      };
      if (typeof user.wechatBound === 'boolean') {
        nextData.wechatBound = user.wechatBound;
      }
      this.setData(nextData);
    },

    async fetchBindStatus() {
      try {
        const res = await request({
          path: '/api/mp/auth/bind',
          method: 'GET',
          skipAuthRedirect: true,
          timeout: 6000,
        });
        if (res && typeof res === 'object') {
          const bound = Boolean(res.wechatBound);
          this.setData({
            wechatBound: bound,
            wechatConfigured: Boolean(res.wechatConfigured),
          });
          if (typeof updateStoredUser === 'function') {
            updateStoredUser({ wechatBound: bound });
          }
          return;
        }
      } catch (e) {
        // 本地旧容器尚未包含 /api/mp/auth/bind 时，回退读取 /api/mp/auth/login 的真实配置状态
      }
      try {
        const meta = await request({
          path: '/api/mp/auth/login',
          method: 'GET',
          skipAuthRedirect: true,
          timeout: 6000,
        });
        if (meta && typeof meta === 'object') {
          this.setData({
            wechatConfigured: Boolean(meta.wechatConfigured),
          });
        }
      } catch (e2) {
        // ignore
      }
    },

    onTapWeChatRow() {
      if (this.data.busy || this.data.binding) return;
      if (this.data.wechatBound) {
        this.handleUnbindWeChat();
      } else {
        this.handleBindWeChat();
      }
    },

    async handleBindWeChat() {
      if (this.data.binding || this.data.busy) return;
      haptic('light');

      if (this.data.wechatConfigured === false) {
        wx.showModal({
          title: '暂未开启微信免密',
          content:
            '当前服务端尚未配置正式小程序 AppID 密钥，配置完成后点击此处即可一键绑定当前微信号。',
          showCancel: false,
          confirmColor: '#1E3A8A',
        });
        return;
      }

      this.setData({ binding: true });
      try {
        const wxCode = await getWxLoginCode();
        if (!wxCode) {
          wx.showToast({ title: '获取微信凭证失败，请重试', icon: 'none' });
          return;
        }
        const res = await request({
          path: '/api/mp/auth/bind',
          method: 'POST',
          data: { wxCode },
          timeout: 10000,
        });
        if (res && res.wechatBound) {
          this.setData({ wechatBound: true });
          if (typeof updateStoredUser === 'function') {
            updateStoredUser({ wechatBound: true });
          }
          haptic('light');
          wx.showToast({ title: '已绑定当前微信', icon: 'success' });
        }
      } catch (err) {
        const msg =
          (err && err.message) || '绑定失败，请稍后重试';
        wx.showModal({
          title: '无法绑定微信',
          content: msg,
          showCancel: false,
          confirmColor: '#1E3A8A',
        });
      } finally {
        this.setData({ binding: false });
      }
    },

    goChangePassword() {
      haptic('light');
      wx.navigateTo({
        url: '/pages/password/index',
      });
    },

    handleLogout() {
      if (this.data.busy) return;
      haptic('light');
      this.performSignOut(false);
    },

    handleUnbindWeChat() {
      if (this.data.busy) return;
      haptic('medium');
      wx.showModal({
        title: '解除微信免密绑定',
        content:
          '解除后下次打开需重新验证账号密码，同时将安全退出当前登录，确认解除吗？',
        confirmText: '确认解除',
        confirmColor: '#E11D48',
        success: (res) => {
          if (res.confirm) {
            this.performSignOut(true);
          }
        },
      });
    },

    async performSignOut(unbindWeChat) {
      this.setData({ busy: true });
      const wechatFlag = this.data.wechatConfigured ? '1' : '0';
      const stillBound =
        !unbindWeChat && this.data.wechatConfigured && this.data.wechatBound;
      try {
        await request({
          path: '/api/mp/auth/unbind',
          method: 'POST',
          data: { unbindWeChat },
          skipAuthRedirect: true,
          timeout: 8000,
        });
      } catch (e) {
        // 即使网络异常也继续清理本地会话，防止卡死无法退出
      } finally {
        clearSession();
        if (typeof cache.clearUserCache === 'function') {
          cache.clearUserCache();
        } else if (typeof cache.clearByPrefix === 'function') {
          cache.clearByPrefix('etm_mp_gov_');
          cache.clearByPrefix('etm_mp_ent_');
        }
        const loginQuery = stillBound
          ? 'silentChecked=1&skipSilent=1&wechat=1&bound=1'
          : 'silentChecked=1&skipSilent=1&wechat=' + wechatFlag + '&tab=password';
        routeToLogin(loginQuery);
      }
    },
  },
});

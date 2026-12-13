const config = require('../../config');
const { request, clearSession, haptic } = require('../../utils/request');
const cache = require('../../utils/cache');

const ROLE_LABEL_MAP = {
  ENTERPRISE: '企业直报联络员',
  SUPER_ADMIN: '市级总管',
  TOWN_ADMIN: '乡镇就业专干',
  GOV_VIEWER: '政务决策查阅',
};

function getAppVersionLabel() {
  try {
    if (typeof wx.getAccountInfoSync === 'function') {
      const info = wx.getAccountInfoSync();
      const mp = (info && info.miniProgram) || {};
      if (mp.version) return `v${mp.version}`;
      if (mp.envVersion === 'develop') return '开发版 v2.0';
      if (mp.envVersion === 'trial') return '体验版 v2.0';
    }
  } catch (e) {
    // ignore
  }
  return 'v2.0 原生版';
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
    platformName: config.PLATFORM_FULL_NAME,
    versionLabel: getAppVersionLabel(),
    isEnterprise: false,
    roleLabel: '系统用户',
    roleBadgeClass: 'badge-blue',
    avatarChar: '用',
    displayName: '未登录账号',
    orgTitle: '天门市劳动就业管理局',
    orgMeta: '',
    contactPerson: '',
    wechatStatusText: '微信免密可用',
    wechatBadgeClass: 'badge-slate',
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
    },
  },

  methods: {
    syncProfileView(rawUser, rawCompany) {
      const user = rawUser || {};
      const company = rawCompany || null;
      const role = user.role || '';
      const isEnterprise = role === 'ENTERPRISE';

      const roleLabel = user.roleLabel || ROLE_LABEL_MAP[role] || '认证用户';
      let roleBadgeClass = 'badge-blue';
      if (isEnterprise) {
        roleBadgeClass = 'badge-emerald';
      } else if (role === 'SUPER_ADMIN') {
        roleBadgeClass = 'badge-amber';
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
        if (company && company.policyTag) parts.push(company.policyTag);
        orgMeta = parts.join(' · ') || '重点工业企业月度直报单位';
        contactPerson = (company && company.contactPerson) || '';
      } else {
        orgTitle = user.town
          ? `${user.town}就业服务辖区`
          : '天门市全市监测辖区';
        if (role === 'SUPER_ADMIN') {
          orgMeta = '全市用工监测统筹 · 月报审核与调度管理';
        } else if (role === 'TOWN_ADMIN') {
          orgMeta = '本乡镇企业月报审核 · 未报催报调度';
        } else {
          orgMeta = '全市重点企业用工简报与公文报告查阅';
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

      let wechatStatusText = '支持微信免密登录';
      let wechatBadgeClass = 'badge-slate';
      if (user.wechatBound === true) {
        wechatStatusText = '已绑定本微信';
        wechatBadgeClass = 'badge-emerald';
      } else if (user.wechatBound === false) {
        wechatStatusText = '暂未绑定微信';
        wechatBadgeClass = 'badge-slate';
      }

      this.setData({
        isEnterprise,
        roleLabel,
        roleBadgeClass,
        avatarChar,
        displayName,
        orgTitle,
        orgMeta,
        contactPerson,
        wechatStatusText,
        wechatBadgeClass,
      });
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
      wx.showModal({
        title: '退出当前账号',
        content: '退出后需重新验证登录，当前账号的微信免密绑定状态将保留。',
        confirmText: '确认退出',
        confirmColor: '#1E3A8A',
        success: (res) => {
          if (res.confirm) {
            this.performSignOut(false);
          }
        },
      });
    },

    handleUnbindWeChat() {
      if (this.data.busy) return;
      haptic('medium');
      wx.showModal({
        title: '解绑本微信并退出',
        content:
          '解绑后，下次打开小程序将不再自动免密进入，须重新验证账号或手机号。确定要解绑当前微信号吗？',
        confirmText: '确认解绑',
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
        if (typeof cache.clearByPrefix === 'function') {
          cache.clearByPrefix('etm_mp_gov_');
        } else if (typeof cache.removeCache === 'function') {
          cache.removeCache('etm_mp_gov_brief');
        }
        if (typeof cache.removeCache === 'function') {
          cache.removeCache('etm_mp_ent_report');
        }
        this.setData({ busy: false });
        wx.showToast({
          title: unbindWeChat ? '已解绑并退出' : '已安全退出',
          icon: 'success',
        });
        setTimeout(() => {
          wx.reLaunch({
            url: '/pages/login/index?silentChecked=1&skipSilent=1',
          });
        }, 350);
      }
    },
  },
});

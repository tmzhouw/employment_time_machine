const {
  getToken,
  getStoredUser,
  routeToLogin,
  routeByUserRole,
  request,
  haptic,
  hideHomeButton,
} = require('../../../utils/request');
const { getCache, setCache, removeCache } = require('../../../utils/cache');
const { buildEnterpriseTabs, USER_ICON_WHITE } = require('../../../utils/tab-icons');
const { getNavMetrics } = require('../../../utils/nav');

const TABS = buildEnterpriseTabs();

const REPORT_CACHE_KEY = 'etm_mp_ent_report';

const CORE_FIELD_ORDER = [
  'recruitedNew',
  'resignedTotal',
  'shortageGeneral',
  'shortageTech',
  'shortageMgmt',
  'plannedRecruitment',
  'salaryGeneral',
  'salaryTech',
  'salaryMgmt',
];

function toInt(v) {
  const n = parseInt(String(v === '' || v === null || v === undefined ? '0' : v), 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formatStatusMeta(status) {
  switch (status) {
    case 'APPROVED':
      return { text: '已审核归档', badgeClass: 'badge-emerald' };
    case 'SUBMITTED':
      return { text: '已提交待审', badgeClass: 'badge-blue' };
    case 'REJECTED':
      return { text: '已退回修改', badgeClass: 'badge-rose' };
    default:
      return { text: '待填报', badgeClass: 'badge-amber' };
  }
}

function formatDateTimeLabel(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatHistoryList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList.slice(0, 12).map((item) => {
    const statusMeta = formatStatusMeta(item.status);
    const sGeneral = toInt(item.shortageGeneral);
    const sTech = toInt(item.shortageTech);
    const sMgmt = toInt(item.shortageMgmt);
    const salGeneral = toInt(item.salaryGeneral);
    const salTech = toInt(item.salaryTech);
    const salMgmt = toInt(item.salaryMgmt);
    return {
      reportMonth: item.reportMonth || '',
      monthLabel: item.monthLabel || '—',
      employeesTotal: toInt(item.employeesTotal),
      recruitedNew: toInt(item.recruitedNew),
      resignedTotal: toInt(item.resignedTotal),
      shortageTotal: toInt(item.shortageTotal),
      plannedRecruitment: toInt(item.plannedRecruitment),
      shortageGeneral: sGeneral,
      shortageTech: sTech,
      shortageMgmt: sMgmt,
      salaryGeneral: salGeneral,
      salaryTech: salTech,
      salaryMgmt: salMgmt,
      salaryGeneralText: salGeneral > 0 ? `¥${salGeneral}/月` : '未填',
      salaryTechText: salTech > 0 ? `¥${salTech}/月` : '未填',
      salaryMgmtText: salMgmt > 0 ? `¥${salMgmt}/月` : '未填',
      status: item.status || 'SUBMITTED',
      statusText: statusMeta.text,
      statusBadgeClass: statusMeta.badgeClass,
      rejectReason: item.rejectReason || '',
      updatedAtLabel: formatDateTimeLabel(item.updatedAt),
    };
  });
}

function getDraftKey(companyId, reportMonth) {
  if (!companyId || !reportMonth) return '';
  return `etm_mp_draft_${companyId}_${reportMonth}`;
}

const INITIAL_NAV = getNavMetrics();

Page({
  data: {
    activeTab: 'report',
    tabs: TABS,
    userIconWhite: USER_ICON_WHITE,
    navTop: INITIAL_NAV.navTop,
    navHeight: INITIAL_NAV.navHeight,
    rightSafePx: INITIAL_NAV.rightSafePx,
    user: {},
    company: null,
    companyMetaLine: '',

    // 加载与缓存态
    loading: true,
    hasLoadedOnce: false,
    loadError: '',
    cacheTimeLabel: '',
    submitting: false,

    // 当期上下文
    reportMonth: '',
    displayMonth: '',
    baseEmployees: 0,
    hasHistoricalBase: true,
    alreadySubmitted: false,
    currentStatus: 'PENDING',
    statusText: '待填报',
    statusBadgeClass: 'badge-amber',
    rejectReason: '',
    draftRestored: false,
    justSubmitted: false,

    // 表单字段（仅待填报 / 退回重报态使用）
    manualBase: '',
    recruitedNew: '',
    resignedTotal: '',
    shortageGeneral: '',
    shortageTech: '',
    shortageMgmt: '',
    plannedRecruitment: '',
    salaryGeneral: '',
    salaryTech: '',
    salaryMgmt: '',

    // 焦点串联
    focusField: '',

    // 实时核算与校验
    currentTotal: 0,
    isNegativeError: false,
    negativeErrorText: '',
    shortageTotal: 0,
    fluctuationWarning: false,
    fluctuationPct: 0,
    salaryUnitWarning: false,
    hasPrevSalary: false,

    // 已提交态电子回执只读数据
    receipt: {
      baseEmployees: 0,
      employeesTotal: 0,
      recruitedNew: 0,
      resignedTotal: 0,
      shortageGeneral: 0,
      shortageTech: 0,
      shortageMgmt: 0,
      shortageTotal: 0,
      plannedRecruitment: 0,
      salaryGeneralText: '未填',
      salaryTechText: '未填',
      salaryMgmtText: '未填',
      updatedAtLabel: '',
    },

    // 近 12 期回执列表
    history: [],
    expandedMonths: {},
  },

  onLoad() {
    hideHomeButton();
    const nav = getNavMetrics();
    this.setData({
      navTop: nav.navTop,
      navHeight: nav.navHeight,
      rightSafePx: nav.rightSafePx,
    });

    const token = getToken();
    const user = getStoredUser();
    if (!token || !user || !user.role) {
      routeToLogin('silentChecked=1&skipSilent=1&tab=password');
      return;
    }

    this._userEdited = false;
    this._draftRestoredOnce = false;
    this._draftTimer = null;
    this._prevSalary = null;

    this.setData({ user });

    // 尝试 SWR 本地缓存秒开（仅在有缓存时先呈现只读元数据与回执，不覆盖未加载完成的输入）
    const cached = getCache(REPORT_CACHE_KEY);
    if (cached && cached.data) {
      this.applyServerData(cached.data, {
        fromCache: true,
        timeLabel: cached.timeLabel || '',
      });
    }

    this.loadReportContext({ silent: Boolean(cached && cached.data) });
  },

  onShow() {
    hideHomeButton();
    const token = getToken();
    const latestUser = getStoredUser();
    if (!token || !latestUser || !latestUser.role) {
      routeToLogin('silentChecked=1&skipSilent=1&tab=password');
      return;
    }
    if (latestUser.role !== 'ENTERPRISE') {
      routeByUserRole(latestUser);
      return;
    }
    if (this._sessionCleared) {
      this._restoreForNewSession(latestUser);
      return;
    }
    this.setData({ user: latestUser });
  },

  _onSessionCleared() {
    this._sessionCleared = true;
    this._userEdited = false;
    this._draftRestoredOnce = false;
    this._prevSalary = null;
    if (this._draftTimer) {
      clearTimeout(this._draftTimer);
      this._draftTimer = null;
    }
    this.setData({
      loading: true,
      hasLoadedOnce: false,
      loadError: '',
      user: {},
      company: null,
      history: [],
      expandedMonths: {},
    });
  },

  _restoreForNewSession(nextUser) {
    const user = nextUser || getStoredUser() || {};
    this._sessionCleared = false;
    this._userEdited = false;
    this._draftRestoredOnce = false;
    this._prevSalary = null;
    this.setData({
      activeTab: 'report',
      loading: true,
      hasLoadedOnce: false,
      loadError: '',
      alreadySubmitted: false,
      justSubmitted: false,
      user,
      company: null,
      history: [],
      expandedMonths: {},
      recruitedNew: '',
      resignedTotal: '',
      shortageGeneral: '',
      shortageTech: '',
      shortageMgmt: '',
      plannedRecruitment: '',
      salaryGeneral: '',
      salaryTech: '',
      salaryMgmt: '',
      focusField: '',
    });
    const cached = getCache(REPORT_CACHE_KEY);
    if (cached && cached.data) {
      this.applyServerData(cached.data, {
        fromCache: true,
        timeLabel: cached.timeLabel || '',
      });
    }
    this.loadReportContext({ silent: Boolean(cached && cached.data) });
  },

  onUnload() {
    if (this._draftTimer) {
      clearTimeout(this._draftTimer);
      this._draftTimer = null;
    }
  },

  onPullDownRefresh() {
    this.loadReportContext({ silent: false, forceRefresh: true }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.activeTab) return;
    haptic('light');
    this.setData({ activeTab: tab, focusField: '' });
  },

  goHistoryTab() {
    haptic('light');
    this.setData({ activeTab: 'history', focusField: '' });
  },

  goReportTab() {
    haptic('light');
    this.setData({ activeTab: 'report' });
  },

  goAccount() {
    haptic('light');
    wx.navigateTo({
      url: '/pages/account/index',
    });
  },

  async loadReportContext(opts) {
    const options = opts || {};
    if (!options.silent && !this.data.hasLoadedOnce) {
      this.setData({ loading: true, loadError: '' });
    }

    try {
      const data = await request({
        path: '/api/mp/enterprise/report',
        method: 'GET',
      });

      setCache(REPORT_CACHE_KEY, data);
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const timeLabel = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

      this.applyServerData(data, {
        fromCache: false,
        timeLabel,
        forceResetForm: Boolean(options.forceResetForm),
      });
    } catch (err) {
      const msg = (err && err.message) || '数据加载失败，请检查网络后重试';
      if (!this.data.hasLoadedOnce) {
        this.setData({
          loading: false,
          loadError: msg,
        });
      } else {
        this.setData({ loading: false });
        wx.showToast({ title: msg, icon: 'none' });
      }
    }
  },

  applyServerData(data, meta) {
    const opts = meta || {};
    const company = data.company || {};
    const metaParts = [company.town, company.industry, company.policyTag].filter(
      Boolean
    );
    const reportMonth = data.reportMonth || '';
    const displayMonth = data.displayMonth || '';
    const baseEmployees = Number(data.baseEmployees) || 0;
    const hasHistoricalBase = Boolean(data.hasHistoricalBase);
    const alreadySubmitted = Boolean(data.alreadySubmitted);
    const currentStatus = data.currentStatus || 'PENDING';
    const statusMeta = formatStatusMeta(currentStatus);
    const rejectReason = data.rejectReason || '';
    const history = formatHistoryList(data.history || []);
    const fv = data.currentFormValues || null;

    // 构造已提交态只读回执
    const latestHistory =
      history.find((h) => h.reportMonth === reportMonth) || history[0] || null;
    const receiptShortageG = fv
      ? toInt(fv.shortageGeneral)
      : latestHistory
      ? latestHistory.shortageGeneral
      : 0;
    const receiptShortageT = fv
      ? toInt(fv.shortageTech)
      : latestHistory
      ? latestHistory.shortageTech
      : 0;
    const receiptShortageM = fv
      ? toInt(fv.shortageMgmt)
      : latestHistory
      ? latestHistory.shortageMgmt
      : 0;
    const receiptSalG = fv
      ? toInt(fv.salaryGeneral)
      : latestHistory
      ? latestHistory.salaryGeneral
      : 0;
    const receiptSalT = fv
      ? toInt(fv.salaryTech)
      : latestHistory
      ? latestHistory.salaryTech
      : 0;
    const receiptSalM = fv
      ? toInt(fv.salaryMgmt)
      : latestHistory
      ? latestHistory.salaryMgmt
      : 0;

    const receipt = {
      baseEmployees,
      employeesTotal: fv
        ? toInt(fv.employeesTotal)
        : latestHistory
        ? latestHistory.employeesTotal
        : baseEmployees,
      recruitedNew: fv
        ? toInt(fv.recruitedNew)
        : latestHistory
        ? latestHistory.recruitedNew
        : 0,
      resignedTotal: fv
        ? toInt(fv.resignedTotal)
        : latestHistory
        ? latestHistory.resignedTotal
        : 0,
      shortageGeneral: receiptShortageG,
      shortageTech: receiptShortageT,
      shortageMgmt: receiptShortageM,
      shortageTotal: receiptShortageG + receiptShortageT + receiptShortageM,
      plannedRecruitment: fv
        ? toInt(fv.plannedRecruitment)
        : latestHistory
        ? latestHistory.plannedRecruitment
        : 0,
      salaryGeneralText: receiptSalG > 0 ? `¥${receiptSalG} / 月` : '未填',
      salaryTechText: receiptSalT > 0 ? `¥${receiptSalT} / 月` : '未填',
      salaryMgmtText: receiptSalM > 0 ? `¥${receiptSalM} / 月` : '未填',
      updatedAtLabel: (latestHistory && latestHistory.updatedAtLabel) || '',
    };

    const prevSalSource =
      history.find(
        (h) =>
          h.reportMonth !== reportMonth &&
          (h.salaryGeneral > 0 || h.salaryTech > 0 || h.salaryMgmt > 0)
      ) || null;
    this._prevSalary = prevSalSource
      ? {
          salaryGeneral:
            prevSalSource.salaryGeneral > 0 ? String(prevSalSource.salaryGeneral) : '',
          salaryTech:
            prevSalSource.salaryTech > 0 ? String(prevSalSource.salaryTech) : '',
          salaryMgmt:
            prevSalSource.salaryMgmt > 0 ? String(prevSalSource.salaryMgmt) : '',
        }
      : null;

    const nextState = {
      loading: false,
      hasLoadedOnce: true,
      loadError: '',
      cacheTimeLabel: opts.timeLabel || this.data.cacheTimeLabel,
      company,
      companyMetaLine: metaParts.join(' · '),
      reportMonth,
      displayMonth,
      baseEmployees,
      hasHistoricalBase,
      alreadySubmitted,
      currentStatus,
      statusText: statusMeta.text,
      statusBadgeClass: statusMeta.badgeClass,
      rejectReason,
      receipt,
      history,
      hasPrevSalary: Boolean(this._prevSalary),
    };

    const draftKey = getDraftKey(company.id, reportMonth);

    // 若服务端已确认提交，清理遗留草稿
    if (alreadySubmitted && draftKey) {
      removeCache(draftKey);
      nextState.draftRestored = false;
      this._userEdited = false;
    }

    // 仅在未提交态且用户尚未主动输入（或强制重置）时初始化表单 / 恢复草稿
    const shouldHydrateForm =
      !alreadySubmitted && (!this._userEdited || opts.forceResetForm);

    if (shouldHydrateForm) {
      const savedDraft = draftKey ? getCache(draftKey) : null;
      const draftData = savedDraft && savedDraft.data;
      if (draftData && typeof draftData === 'object' && !opts.forceResetForm) {
        Object.assign(nextState, {
          manualBase:
            draftData.manualBase !== undefined
              ? String(draftData.manualBase)
              : hasHistoricalBase
              ? String(baseEmployees)
              : '',
          recruitedNew: String(draftData.recruitedNew || ''),
          resignedTotal: String(draftData.resignedTotal || ''),
          shortageGeneral: String(draftData.shortageGeneral || ''),
          shortageTech: String(draftData.shortageTech || ''),
          shortageMgmt: String(draftData.shortageMgmt || ''),
          plannedRecruitment: String(draftData.plannedRecruitment || ''),
          salaryGeneral: String(draftData.salaryGeneral || ''),
          salaryTech: String(draftData.salaryTech || ''),
          salaryMgmt: String(draftData.salaryMgmt || ''),
          draftRestored: true,
        });
        if (!this._draftRestoredOnce && !opts.fromCache) {
          this._draftRestoredOnce = true;
          wx.showToast({
            title: '已恢复上次未提交草稿',
            icon: 'none',
            duration: 2000,
          });
        }
      } else if (fv) {
        Object.assign(nextState, {
          manualBase: hasHistoricalBase ? String(baseEmployees) : '',
          recruitedNew: fv.recruitedNew != null ? String(fv.recruitedNew) : '',
          resignedTotal: fv.resignedTotal != null ? String(fv.resignedTotal) : '',
          shortageGeneral: fv.shortageGeneral != null ? String(fv.shortageGeneral) : '',
          shortageTech: fv.shortageTech != null ? String(fv.shortageTech) : '',
          shortageMgmt: fv.shortageMgmt != null ? String(fv.shortageMgmt) : '',
          plannedRecruitment:
            fv.plannedRecruitment != null ? String(fv.plannedRecruitment) : '',
          salaryGeneral: fv.salaryGeneral ? String(fv.salaryGeneral) : '',
          salaryTech: fv.salaryTech ? String(fv.salaryTech) : '',
          salaryMgmt: fv.salaryMgmt ? String(fv.salaryMgmt) : '',
          draftRestored: false,
        });
      } else {
        Object.assign(nextState, {
          manualBase: hasHistoricalBase ? String(baseEmployees) : '',
          recruitedNew: '',
          resignedTotal: '',
          shortageGeneral: '',
          shortageTech: '',
          shortageMgmt: '',
          plannedRecruitment: '',
          salaryGeneral: '',
          salaryTech: '',
          salaryMgmt: '',
          draftRestored: false,
        });
      }
    }

    this.setData(nextState, () => {
      if (!alreadySubmitted) {
        this.recalculateTotals();
      }
    });
  },

  retryLoad() {
    haptic('light');
    this.loadReportContext({ silent: false });
  },

  onCellTap(e) {
    if (this.data.loading || this.data.alreadySubmitted) return;
    const field =
      e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.field;
    if (!field || this.data.focusField === field) return;
    this.setData({ focusField: field });
  },

  fillPrevSalary() {
    if (!this._prevSalary || this.data.loading || this.data.alreadySubmitted) return;
    haptic('light');
    this._userEdited = true;
    this.setData(
      {
        salaryGeneral: this._prevSalary.salaryGeneral,
        salaryTech: this._prevSalary.salaryTech,
        salaryMgmt: this._prevSalary.salaryMgmt,
      },
      () => {
        this.recalculateTotals();
        this.scheduleDraftSave();
        wx.showToast({
          title: '已填入上期参考月薪',
          icon: 'none',
          duration: 1500,
        });
      }
    );
  },

  scrollToFlowCard() {
    haptic('light');
    wx.pageScrollTo({ scrollTop: 0, duration: 220 });
    if (this.data.focusField !== 'resignedTotal') {
      this.setData({ focusField: 'resignedTotal' });
    }
  },

  onFieldInput(e) {
    if (this.data.loading || this.data.alreadySubmitted) return;
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    const cleaned = String(e.detail.value || '').replace(/[^\d]/g, '').slice(0, 7);
    this._userEdited = true;

    this.setData({ [field]: cleaned }, () => {
      this.recalculateTotals();
      this.scheduleDraftSave();
    });
  },

  onFieldFocus(e) {
    const field = e.currentTarget.dataset.field;
    if (field && this.data.focusField !== field) {
      this.setData({ focusField: field });
    }
  },

  onFieldBlur(e) {
    const field = e.currentTarget.dataset.field;
    if (field && this.data.focusField === field) {
      this.setData({ focusField: '' });
    }
  },

  onFieldConfirm(e) {
    const currentField = e.currentTarget.dataset.field;
    if (!currentField) return;
    const order = this.data.hasHistoricalBase
      ? CORE_FIELD_ORDER
      : ['manualBase'].concat(CORE_FIELD_ORDER);
    const idx = order.indexOf(currentField);
    if (idx === -1 || idx === order.length - 1) {
      this.setData({ focusField: '' });
      return;
    }
    const nextField = order[idx + 1];
    this.setData({ focusField: '' }, () => {
      this.setData({ focusField: nextField });
    });
  },

  recalculateTotals() {
    const base = this.data.hasHistoricalBase
      ? toInt(this.data.baseEmployees)
      : toInt(this.data.manualBase);
    const add = toInt(this.data.recruitedNew);
    const sub = toInt(this.data.resignedTotal);
    const rawTotal = base + add - sub;

    const isNegativeError = rawTotal < 0;
    const negativeErrorText = isNegativeError
      ? `本月离职人数不能超过上月在岗与新招之和（超出 ${Math.abs(rawTotal)} 人）`
      : '';

    const currentTotal = isNegativeError ? rawTotal : rawTotal;
    const shortageTotal =
      toInt(this.data.shortageGeneral) +
      toInt(this.data.shortageTech) +
      toInt(this.data.shortageMgmt);

    let fluctuationWarning = false;
    let fluctuationPct = 0;
    if (!isNegativeError && base > 0) {
      const diffRatio = Math.abs(currentTotal - base) / base;
      if (diffRatio >= 0.3) {
        fluctuationWarning = true;
        fluctuationPct = Math.round(diffRatio * 100);
      }
    }

    const salGeneral = toInt(this.data.salaryGeneral);
    const salTech = toInt(this.data.salaryTech);
    const salMgmt = toInt(this.data.salaryMgmt);
    const salaryUnitWarning =
      (salGeneral > 0 && salGeneral < 500) ||
      (salTech > 0 && salTech < 500) ||
      (salMgmt > 0 && salMgmt < 500);

    this.setData({
      currentTotal,
      isNegativeError,
      negativeErrorText,
      shortageTotal,
      fluctuationWarning,
      fluctuationPct,
      salaryUnitWarning,
    });
  },

  scheduleDraftSave() {
    if (this._draftTimer) {
      clearTimeout(this._draftTimer);
    }
    const companyId = this.data.company && this.data.company.id;
    const reportMonth = this.data.reportMonth;
    const draftKey = getDraftKey(companyId, reportMonth);
    if (!draftKey || this.data.alreadySubmitted) return;

    this._draftTimer = setTimeout(() => {
      this._draftTimer = null;
      const d = this.data;
      setCache(draftKey, {
        manualBase: d.manualBase,
        recruitedNew: d.recruitedNew,
        resignedTotal: d.resignedTotal,
        shortageGeneral: d.shortageGeneral,
        shortageTech: d.shortageTech,
        shortageMgmt: d.shortageMgmt,
        plannedRecruitment: d.plannedRecruitment,
        salaryGeneral: d.salaryGeneral,
        salaryTech: d.salaryTech,
        salaryMgmt: d.salaryMgmt,
      });
    }, 400);
  },

  clearSavedDraft() {
    haptic('light');
    const companyId = this.data.company && this.data.company.id;
    const draftKey = getDraftKey(companyId, this.data.reportMonth);
    if (draftKey) {
      removeCache(draftKey);
    }
    this._userEdited = false;
    this.setData(
      {
        manualBase: this.data.hasHistoricalBase
          ? String(this.data.baseEmployees)
          : '',
        recruitedNew: '',
        resignedTotal: '',
        shortageGeneral: '',
        shortageTech: '',
        shortageMgmt: '',
        plannedRecruitment: '',
        salaryGeneral: '',
        salaryTech: '',
        salaryMgmt: '',
        draftRestored: false,
      },
      () => {
        this.recalculateTotals();
        wx.showToast({ title: '已清空本地草稿', icon: 'none' });
      }
    );
  },

  handleSubmit() {
    if (
      this.data.submitting ||
      this.data.alreadySubmitted ||
      this.data.loading ||
      this.data.isNegativeError
    ) {
      if (this.data.isNegativeError) {
        haptic('medium');
        wx.showToast({
          title: '请先修正离职人数后再提交',
          icon: 'none',
        });
      }
      return;
    }

    haptic('light');
    const summaryLines = [
      `月末在岗 ${this.data.currentTotal} 人（新招 ${toInt(
        this.data.recruitedNew
      )} 人 / 流失 ${toInt(this.data.resignedTotal)} 人）`,
      `急缺合计 ${this.data.shortageTotal} 人，下月计划招募 ${toInt(
        this.data.plannedRecruitment
      )} 人。`,
    ];
    if (this.data.fluctuationWarning) {
      summaryLines.push(
        `提示：较上月在岗波动 ${this.data.fluctuationPct}%，请确认数据准确无误。`
      );
    }
    summaryLines.push('提交后将进入政务审核归档流程。');

    wx.showModal({
      title: `确认提交 ${this.data.displayMonth} 月报`,
      content: summaryLines.join('\n'),
      confirmText: '确认提交',
      confirmColor: '#1E3A8A',
      success: (res) => {
        if (res.confirm) {
          this.doSubmitReport();
        }
      },
    });
  },

  async doSubmitReport() {
    this.setData({ submitting: true, focusField: '' });
    try {
      await request({
        path: '/api/mp/enterprise/report',
        method: 'POST',
        data: {
          reportMonth: this.data.reportMonth,
          employeesTotal: this.data.currentTotal,
          recruitedNew: toInt(this.data.recruitedNew),
          resignedTotal: toInt(this.data.resignedTotal),
          shortageGeneral: toInt(this.data.shortageGeneral),
          shortageTech: toInt(this.data.shortageTech),
          shortageMgmt: toInt(this.data.shortageMgmt),
          plannedRecruitment: toInt(this.data.plannedRecruitment),
          salaryGeneral: toInt(this.data.salaryGeneral),
          salaryTech: toInt(this.data.salaryTech),
          salaryMgmt: toInt(this.data.salaryMgmt),
        },
      });

      // 清除草稿
      if (this._draftTimer) {
        clearTimeout(this._draftTimer);
        this._draftTimer = null;
      }
      const companyId = this.data.company && this.data.company.id;
      const draftKey = getDraftKey(companyId, this.data.reportMonth);
      if (draftKey) {
        removeCache(draftKey);
      }

      this._userEdited = false;
      haptic('light');
      wx.showToast({ title: '月报提交成功', icon: 'success' });
      this.setData({
        justSubmitted: true,
        draftRestored: false,
        rejectReason: '',
      });
      await this.loadReportContext({ silent: true, forceResetForm: true });
    } catch (err) {
      wx.showModal({
        title: '提交失败',
        content: (err && err.message) || '网络异常，您的填写已自动暂存草稿，请稍后重试',
        showCancel: false,
        confirmColor: '#1E3A8A',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  toggleHistoryItem(e) {
    const month = e.currentTarget.dataset.month;
    if (!month) return;
    haptic('light');
    const nextMap = Object.assign({}, this.data.expandedMonths || {});
    if (nextMap[month]) {
      delete nextMap[month];
    } else {
      nextMap[month] = true;
    }
    this.setData({ expandedMonths: nextMap });
  },
});

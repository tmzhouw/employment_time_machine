const requestLib = require('../../utils/request');
const cache = require('../../utils/cache');
const tabIcons = require('../../utils/tab-icons');
const { getNavMetrics } = require('../../utils/nav');

const DEFAULT_NAV = getNavMetrics();

const request = requestLib.request;
const USER_ICON =
  tabIcons.USER_ICON_WHITE ||
  (typeof tabIcons.makeTabIcon === 'function' && tabIcons.ICON_PATHS
    ? tabIcons.makeTabIcon(tabIcons.ICON_PATHS.mine, '#FFFFFF')
    : '');
const safeHaptic = (type) => {
  if (typeof requestLib.haptic === 'function') {
    requestLib.haptic(type || 'light');
    return;
  }
  // 触感反馈已全局关闭（utils/request.js haptic 为静默空实现）
};

const PAGE_SIZE = 20;

const SCALE_OPTIONS = [
  { key: 'all', label: '全部规模' },
  { key: 'small', label: '<100人' },
  { key: 'medium', label: '100-500人' },
  { key: 'large', label: '>500人' },
];

const SHORTAGE_OPTIONS = [
  { key: 'all', label: '全部缺工度' },
  { key: 'low', label: '轻度 <5%' },
  { key: 'medium', label: '中度 5-15%' },
  { key: 'high', label: '严重 >15%' },
];

const SORT_OPTIONS = [
  { key: 'employees', label: '按在岗' },
  { key: 'shortage', label: '按缺工' },
  { key: 'turnover', label: '按流失率' },
];

function fmtNum(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString ? num.toLocaleString('en-US') : String(num);
}

function buildQuery(params) {
  const parts = [];
  Object.keys(params || {}).forEach((key) => {
    const val = params[key];
    if (val !== undefined && val !== null && val !== '') {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);
    }
  });
  return parts.length ? `?${parts.join('&')}` : '';
}

function normalizeStatus(rawStatus) {
  const status = String(rawStatus || '').trim().toUpperCase();
  if (status === 'APPROVED' || status === '已审定' || status === '已通过') {
    return { label: '已审定', badgeClass: 'badge-emerald' };
  }
  if (status === 'SUBMITTED' || status === 'PENDING_REVIEW' || status === '待审核') {
    return { label: '待审核', badgeClass: 'badge-blue' };
  }
  if (status === 'REJECTED' || status === '已退回') {
    return { label: '已退回', badgeClass: 'badge-rose' };
  }
  if (
    status === 'PENDING' ||
    status === 'UNSUBMITTED' ||
    status === 'DRAFT' ||
    status === 'NONE' ||
    status === '未报' ||
    status === '当月未报' ||
    !status
  ) {
    return { label: '当月未报', badgeClass: 'badge-amber' };
  }
  return { label: String(rawStatus), badgeClass: 'badge-slate' };
}

function formatMonthLabel(monthStr) {
  const raw = String(monthStr || '').trim();
  if (!raw) return '暂无数据';
  const match = raw.match(/^(\d{4})-(\d{1,2})/);
  if (match) {
    return `${match[1]}年${Number(match[2])}月`;
  }
  return raw;
}

function formatUpdatedAt(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  const match = str.match(/(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/);
  if (match) {
    return `${match[2]}-${match[3]} ${match[4]}:${match[5]}`;
  }
  return str.slice(0, 16);
}

function normalizeAdminSummary(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const total = Math.max(0, Number(raw.total) || 0);
  const submitted = Math.max(0, Number(raw.submitted) || 0);
  const pending = Math.max(0, Number(raw.pending) || 0);
  const pendingReviewCount = Math.max(0, Number(raw.pendingReviewCount) || 0);

  let completionPct = 0;
  let completionLabel = '0%';
  if (raw.completionRate !== undefined && raw.completionRate !== null && raw.completionRate !== '') {
    const parsed = parseFloat(String(raw.completionRate).replace('%', ''));
    if (Number.isFinite(parsed)) {
      completionPct = Math.max(0, Math.min(100, parsed));
      completionLabel =
        Number.isInteger(completionPct) ? `${completionPct}%` : `${completionPct.toFixed(1)}%`;
    }
  } else if (total > 0) {
    completionPct = Math.max(0, Math.min(100, (submitted / total) * 100));
    completionLabel =
      Number.isInteger(completionPct) ? `${completionPct}%` : `${completionPct.toFixed(1)}%`;
  }

  const rawNames = Array.isArray(raw.unsubmittedNames)
    ? raw.unsubmittedNames
    : Array.isArray(raw.unsubmittedList)
      ? raw.unsubmittedList
      : [];
  const unsubmittedNames = rawNames
    .map((entry) => {
      if (typeof entry === 'string') return entry.trim();
      if (entry && typeof entry === 'object') {
        return String(entry.name || entry.companyName || '').trim();
      }
      return '';
    })
    .filter(Boolean);

  return {
    reportMonth: raw.reportMonth || '',
    monthLabel: raw.monthLabel || formatMonthLabel(raw.reportMonth) || '本月',
    total,
    submitted,
    pending,
    pendingReviewCount,
    completionPct,
    completionLabel,
    unsubmittedNames,
  };
}

function normalizeEnterpriseItem(raw) {
  const item = raw || {};
  const companyId = item.companyId || item.id || '';
  const name = item.name || item.companyName || '未命名企业';
  const employeesTotal = Number(item.employeesTotal) || 0;
  const shortageTotal = Number(item.shortageTotal) || 0;
  const recruitedNew = Number(item.recruitedNew) || 0;
  const resignedTotal = Number(item.resignedTotal) || 0;
  const rawTurnover = Number(item.turnoverRate);
  const turnoverRate = Number.isFinite(rawTurnover)
    ? rawTurnover
    : employeesTotal > 0
      ? (resignedTotal / employeesTotal) * 100
      : 0;
  const statusInfo = normalizeStatus(item.currentReportStatus);
  const town = item.town || '未归属乡镇';
  const industry = item.industry || '未分类行业';

  return {
    companyId: String(companyId),
    name,
    town,
    industry,
    policyTag: item.policyTag || '',
    employeesTotal,
    employeesFormatted: fmtNum(employeesTotal),
    shortageTotal,
    shortageFormatted: fmtNum(shortageTotal),
    hasShortage: shortageTotal > 0,
    recruitedNew,
    recruitedFormatted: fmtNum(recruitedNew),
    resignedTotal,
    resignedFormatted: fmtNum(resignedTotal),
    turnoverRate,
    turnoverLabel: `${turnoverRate.toFixed(1)}%`,
    highTurnover: turnoverRate > 10,
    latestMonth: item.latestMonth || '',
    latestMonthLabel: formatMonthLabel(item.latestMonth),
    currentReportMonth: item.currentReportMonth || '',
    statusLabel: statusInfo.label,
    statusBadgeClass: statusInfo.badgeClass,
  };
}

function normalizePendingReview(raw) {
  const item = raw || {};
  const companyId = String(item.companyId || item.id || '');
  const companyName = item.companyName || item.name || '未命名企业';
  const employeesTotal = Number(item.employeesTotal) || 0;
  const prevEmployees = Number(item.prevEmployees) || 0;
  const recruitedNew = Number(item.recruitedNew) || 0;
  const resignedTotal = Number(item.resignedTotal) || 0;
  const shortageTotal = Number(item.shortageTotal) || 0;

  let fluctuationPct = Number(item.fluctuationPct);
  if (!Number.isFinite(fluctuationPct)) {
    if (prevEmployees > 0) {
      fluctuationPct = ((employeesTotal - prevEmployees) / prevEmployees) * 100;
    } else {
      fluctuationPct = 0;
    }
  }
  const roundedFluct = Math.round(fluctuationPct * 10) / 10;
  const absFluct = Math.abs(roundedFluct);
  const isHighFluctuation = absFluct >= 30;
  const fluctSign = roundedFluct > 0 ? '+' : '';
  const fluctuationLabel = `${fluctSign}${roundedFluct}%`;
  const diff = employeesTotal - prevEmployees;
  const diffLabel = diff > 0 ? `+${fmtNum(diff)}` : diff < 0 ? `${fmtNum(diff)}` : '持平';

  return {
    key: `${companyId}_${item.reportMonth || ''}`,
    companyId,
    companyName,
    town: item.town || '未归属乡镇',
    industry: item.industry || '未分类行业',
    reportMonth: item.reportMonth || '',
    monthLabel: item.monthLabel || formatMonthLabel(item.reportMonth),
    employeesTotal,
    employeesFormatted: fmtNum(employeesTotal),
    prevEmployees,
    prevEmployeesFormatted: fmtNum(prevEmployees),
    recruitedNew,
    recruitedFormatted: fmtNum(recruitedNew),
    resignedTotal,
    resignedFormatted: fmtNum(resignedTotal),
    shortageTotal,
    shortageFormatted: fmtNum(shortageTotal),
    hasShortage: shortageTotal > 0,
    fluctuationPct: roundedFluct,
    fluctuationLabel,
    diffLabel,
    isHighFluctuation,
    fluctuationBadgeClass: isHighFluctuation
      ? 'badge-amber'
      : roundedFluct > 0
        ? 'badge-emerald'
        : roundedFluct < 0
          ? 'badge-rose'
          : 'badge-slate',
    updatedAtLabel: formatUpdatedAt(item.updatedAt),
  };
}

Component({
  options: {
    styleIsolation: 'apply-shared',
  },

  properties: {
    active: {
      type: Boolean,
      value: false,
      observer(isActive) {
        if (isActive && this._attached && !this._hasLoaded && !this._loading) {
          this.loadData({ reset: true });
        }
      },
    },
    user: {
      type: Object,
      value: {},
    },
    mode: {
      type: String,
      value: 'dispatch',
      observer(nextMode) {
        const isLib = nextMode === 'library';
        const nextTab = isLib ? 'all' : (this.data.activeTab || 'pending_review');
        this.setData({
          isLibraryMode: isLib,
          activeTab: nextTab,
        });
      },
    },
  },

  data: {
    userIcon: USER_ICON,
    navTop: DEFAULT_NAV.navTop,
    navHeight: DEFAULT_NAV.navHeight,
    rightSafePx: DEFAULT_NAV.rightSafePx,
    isLibraryMode: false,
    loading: false,
    loadingMore: false,
    errorMsg: '',
    hasLoadedOnce: false,

    canReview: false,
    adminSummary: null,
    showAdminWorkbench: false,

    activeTab: 'pending_review', // 'pending_review' | 'unsubmitted' | 'all'
    keyword: '',

    townOptions: ['全部乡镇'],
    townValues: [''],
    townIndex: 0,
    selectedTown: '',
    townLocked: false,

    industryOptions: ['全部行业'],
    industryValues: [''],
    industryIndex: 0,
    selectedIndustry: '',

    // 高级筛选（规模 / 缺工程度 / 排序）
    scaleOptions: SCALE_OPTIONS,
    shortageOptions: SHORTAGE_OPTIONS,
    sortOptions: SORT_OPTIONS,
    selectedScale: 'all',
    selectedShortage: 'all',
    sortKey: 'employees',
    sortDir: 'desc',
    advancedOpen: false,
    advancedActiveCount: 0,

    // 当前筛选联动汇总 4 卡
    filterSummary: null,

    items: [],
    pendingReviews: [],
    total: 0,
    page: 1,
    hasMore: false,

    reviewingKey: '',
    copyingNotice: false,
  },

  lifetimes: {
    attached() {
      this._attached = true;
      this._hasLoaded = false;
      this._loading = false;
      this._searchTimer = null;
      this._requestSeq = this._requestSeq || 0;

      const nav = typeof getNavMetrics === 'function' ? getNavMetrics() : DEFAULT_NAV;
      const isLib = this.data.mode === 'library';
      this.setData({
        navTop: nav.navTop,
        navHeight: nav.navHeight,
        rightSafePx: nav.rightSafePx,
        isLibraryMode: isLib,
        activeTab: isLib ? 'all' : 'pending_review',
      });

      if (this.data.active && !this._hasLoaded) {
        this.loadData({ reset: true });
      }
    },

    detached() {
      this._attached = false;
      if (this._searchTimer) {
        clearTimeout(this._searchTimer);
        this._searchTimer = null;
      }
    },
  },

  methods: {
    refresh() {
      this._legacyScopeItems = null;
      this._legacyScopeTs = 0;
      return this.loadData({ reset: true, silentLoading: this.data.hasLoadedOnce });
    },

    async _ensureLegacyScopeItems() {
      const now = Date.now();
      if (this._legacyScopeItems && this._legacyScopeTs && now - this._legacyScopeTs < 60000) {
        return this._legacyScopeItems;
      }
      if (this._legacyScopePromise) {
        return this._legacyScopePromise;
      }
      this._legacyScopePromise = (async () => {
        try {
          const first = await request({
            path: '/api/mp/gov/enterprises?tab=all&page=1&pageSize=50',
            method: 'GET',
          });
          const firstItems = Array.isArray(first && first.items) ? first.items : [];
          const total = Number(first && first.total) || firstItems.length;
          const totalPages = Math.min(12, Math.ceil(total / 50));
          let all = firstItems.slice();
          if (totalPages > 1) {
            const tasks = [];
            for (let p = 2; p <= totalPages; p += 1) {
              tasks.push(
                request({
                  path: `/api/mp/gov/enterprises?tab=all&page=${p}&pageSize=50`,
                  method: 'GET',
                })
              );
            }
            const rest = await Promise.all(tasks);
            for (let i = 0; i < rest.length; i += 1) {
              const pageItems = Array.isArray(rest[i] && rest[i].items) ? rest[i].items : [];
              all = all.concat(pageItems);
            }
          }
          this._legacyScopeItems = all;
          this._legacyScopeTs = Date.now();
          return all;
        } catch (_e) {
          return null;
        } finally {
          this._legacyScopePromise = null;
        }
      })();
      return this._legacyScopePromise;
    },

    async loadData(opts) {
      const options = opts || {};
      const reset = options.reset !== false;
      const silentLoading = Boolean(options.silentLoading);
      const nextPage = reset ? 1 : (this.data.page || 1) + 1;

      if (!reset && (this.data.loadingMore || !this.data.hasMore)) {
        return;
      }

      const seq = ++this._requestSeq;
      this._loading = true;

      if (reset) {
        this.setData({
          loading: !silentLoading,
          errorMsg: '',
        });
      } else {
        this.setData({
          loadingMore: true,
        });
      }

      const isLib = this.data.mode === 'library';
      const activeTab = isLib ? 'all' : (this.data.activeTab || 'pending_review');
      const isReviewTab = !isLib && activeTab === 'pending_review';
      const query = buildQuery({
        q: isReviewTab ? '' : (this.data.keyword || '').trim(),
        town: isReviewTab ? '' : (this.data.selectedTown || ''),
        industry: isReviewTab ? '' : (this.data.selectedIndustry || ''),
        scale: isReviewTab ? '' : (this.data.selectedScale !== 'all' ? this.data.selectedScale : ''),
        shortage: isReviewTab ? '' : (this.data.selectedShortage !== 'all' ? this.data.selectedShortage : ''),
        sortKey: isReviewTab ? '' : (this.data.sortKey || 'employees'),
        sortDir: isReviewTab ? '' : (this.data.sortDir || 'desc'),
        tab: activeTab,
        page: nextPage,
        pageSize: PAGE_SIZE,
      });

      try {
        const res = await request({
          path: `/api/mp/gov/enterprises${query}`,
          method: 'GET',
        });

        if (seq !== this._requestSeq) {
          return;
        }

        const filterOptions = (res && res.filterOptions) || {};
        const isBackendFaceted = Boolean(filterOptions.faceted);
        let rawTowns = Array.isArray(filterOptions.towns) ? filterOptions.towns.filter(Boolean) : [];
        let rawIndustries = Array.isArray(filterOptions.industries)
          ? filterOptions.industries.filter(Boolean)
          : [];
        let townCounts = (filterOptions && filterOptions.townCounts) || {};
        let industryCounts = (filterOptions && filterOptions.industryCounts) || {};

        const qVal = isReviewTab ? '' : (this.data.keyword || '').trim();
        const townVal = isReviewTab ? '' : (this.data.selectedTown || '');
        const indVal = isReviewTab ? '' : (this.data.selectedIndustry || '');
        const scaleVal = isReviewTab ? 'all' : (this.data.selectedScale || 'all');
        const shortageVal = isReviewTab ? 'all' : (this.data.selectedShortage || 'all');
        const hasCrossForTown = Boolean(
          indVal || qVal || scaleVal !== 'all' || shortageVal !== 'all' || activeTab !== 'all'
        );
        const hasCrossForIndustry = Boolean(
          townVal || qVal || scaleVal !== 'all' || shortageVal !== 'all' || activeTab !== 'all'
        );

        let canShowTownCounts = isBackendFaceted || !hasCrossForTown;
        let canShowIndustryCounts = isBackendFaceted || !hasCrossForIndustry;
        let townTotal =
          typeof filterOptions.townTotal === 'number'
            ? filterOptions.townTotal
            : Object.keys(townCounts).reduce((acc, k) => acc + (Number(townCounts[k]) || 0), 0);
        let industryTotal =
          typeof filterOptions.industryTotal === 'number'
            ? filterOptions.industryTotal
            : Object.keys(industryCounts).reduce((acc, k) => acc + (Number(industryCounts[k]) || 0), 0);

        // 兼容未重建的旧版后端容器：当存在交叉筛选且后端尚未返回 faceted:true 时，基于辖区全量快照在客户端即时计算分面联动家数
        if (!isBackendFaceted && (hasCrossForTown || hasCrossForIndustry)) {
          const legacyAll = await this._ensureLegacyScopeItems();
          if (seq !== this._requestSeq) {
            return;
          }
          if (Array.isArray(legacyAll) && legacyAll.length > 0) {
            const kwLower = qVal.toLowerCase();
            const nextTownCounts = {};
            const nextIndCounts = {};
            const baseIndOrder = rawIndustries.slice();
            const scopeTownSet = {};
            const scopeIndSet = {};
            let nextTownTotal = 0;
            let nextIndTotal = 0;

            for (let i = 0; i < legacyAll.length; i += 1) {
              const it = legacyAll[i] || {};
              const itemTown = !it.town || it.town === '未划分乡镇' ? '其他' : it.town;
              const itemInd = !it.industry || it.industry === '未分类' ? '其他' : it.industry;
              scopeTownSet[itemTown] = true;
              scopeIndSet[itemInd] = true;

              if (kwLower && String(it.name || '').toLowerCase().indexOf(kwLower) === -1) {
                continue;
              }
              const st = it.currentReportStatus || 'PENDING';
              if (activeTab === 'pending_review' && st !== 'SUBMITTED') continue;
              if (activeTab === 'unsubmitted' && (st === 'APPROVED' || st === 'SUBMITTED')) continue;

              const emp = Number(it.employeesTotal) || 0;
              const sh = Number(it.shortageTotal) || 0;
              if (scaleVal === 'small' && emp >= 100) continue;
              if (scaleVal === 'medium' && (emp < 100 || emp >= 500)) continue;
              if (scaleVal === 'large' && emp < 500) continue;
              if (shortageVal !== 'all') {
                const rate = emp > 0 ? (sh / emp) * 100 : 0;
                if (shortageVal === 'low' && rate >= 5) continue;
                if (shortageVal === 'medium' && (rate < 5 || rate >= 15)) continue;
                if (shortageVal === 'high' && rate < 15) continue;
              }

              const passTown = !townVal || itemTown === townVal;
              const passInd = !indVal || itemInd === indVal;

              if (passInd) {
                nextTownTotal += 1;
                nextTownCounts[itemTown] = (nextTownCounts[itemTown] || 0) + 1;
              }
              if (passTown) {
                nextIndTotal += 1;
                nextIndCounts[itemInd] = (nextIndCounts[itemInd] || 0) + 1;
              }
            }

            rawTowns = Object.keys(scopeTownSet)
              .filter((t) => (nextTownCounts[t] || 0) > 0 || (townVal && t === townVal))
              .sort((a, b) => {
                if (a === '其他') return 1;
                if (b === '其他') return -1;
                const diff = (nextTownCounts[b] || 0) - (nextTownCounts[a] || 0);
                return diff !== 0 ? diff : a.localeCompare(b, 'zh-CN');
              });

            rawIndustries = Object.keys(scopeIndSet)
              .filter((ind) => (nextIndCounts[ind] || 0) > 0 || (indVal && ind === indVal))
              .sort((a, b) => {
                if (a === '其他') return 1;
                if (b === '其他') return -1;
                const idxA = baseIndOrder.indexOf(a);
                const idxB = baseIndOrder.indexOf(b);
                const ordA = idxA === -1 ? baseIndOrder.length : idxA;
                const ordB = idxB === -1 ? baseIndOrder.length : idxB;
                return ordA !== ordB ? ordA - ordB : a.localeCompare(b, 'zh-CN');
              });

            townCounts = {};
            for (let i = 0; i < rawTowns.length; i += 1) {
              const t = rawTowns[i];
              townCounts[t] = nextTownCounts[t] || 0;
            }
            industryCounts = {};
            for (let i = 0; i < rawIndustries.length; i += 1) {
              const ind = rawIndustries[i];
              industryCounts[ind] = nextIndCounts[ind] || 0;
            }
            townTotal = nextTownTotal;
            industryTotal = nextIndTotal;
            canShowTownCounts = true;
            canShowIndustryCounts = true;
          }
        }

        const user = this.data.user || {};
        const townLocked = user.role === 'TOWN_ADMIN' && Boolean(user.town);
        let selectedTown = this.data.selectedTown;
        let selectedIndustry = this.data.selectedIndustry;

        if (!townLocked && selectedTown && rawTowns.indexOf(selectedTown) === -1) {
          rawTowns = [selectedTown].concat(rawTowns);
          if (townCounts[selectedTown] === undefined) {
            townCounts[selectedTown] = 0;
          }
        }
        if (selectedIndustry && rawIndustries.indexOf(selectedIndustry) === -1) {
          rawIndustries = [selectedIndustry].concat(rawIndustries);
          if (industryCounts[selectedIndustry] === undefined) {
            industryCounts[selectedIndustry] = 0;
          }
        }

        const allTownOptionLabel =
          canShowTownCounts && Number.isFinite(townTotal)
            ? `全部乡镇（${townTotal}家）`
            : '全部乡镇';
        const allIndustryOptionLabel =
          canShowIndustryCounts && Number.isFinite(industryTotal)
            ? `全部行业（${industryTotal}家）`
            : '全部行业';

        const townValues = townLocked ? [''] : [''].concat(rawTowns);
        const townOptions = townLocked
          ? [user.town]
          : [allTownOptionLabel].concat(
              rawTowns.map((t) =>
                canShowTownCounts && townCounts[t] !== undefined ? `${t}（${townCounts[t]}家）` : t
              )
            );
        const industryValues = [''].concat(rawIndustries);
        const industryOptions = [allIndustryOptionLabel].concat(
          rawIndustries.map((ind) =>
            canShowIndustryCounts && industryCounts[ind] !== undefined
              ? `${ind}（${industryCounts[ind]}家）`
              : ind
          )
        );

        let townIndex = 0;
        if (townLocked) {
          townIndex = 0;
          selectedTown = '';
        } else if (selectedTown) {
          const idx = townValues.indexOf(selectedTown);
          if (idx >= 0) {
            townIndex = idx;
          } else {
            townIndex = 0;
            selectedTown = '';
          }
        }

        let industryIndex = 0;
        if (selectedIndustry) {
          const idx = industryValues.indexOf(selectedIndustry);
          if (idx >= 0) {
            industryIndex = idx;
          } else {
            industryIndex = 0;
            selectedIndustry = '';
          }
        }

        const adminSummary = normalizeAdminSummary(res && res.adminSummary);
        const canReview = Boolean(res && res.canReview);
        const showAdminWorkbench = !isLib && Boolean(canReview || adminSummary);
        // Non-admin user in dispatch mode falls back cleanly to 'all'
        const resolvedTab = isLib
          ? 'all'
          : (!showAdminWorkbench && activeTab === 'pending_review' ? 'all' : activeTab);

        const rawItems = Array.isArray(res && res.items) ? res.items : [];
        const normalizedItems = rawItems.map(normalizeEnterpriseItem);
        const mergedItems = reset ? normalizedItems : (this.data.items || []).concat(normalizedItems);

        const rawReviews = Array.isArray(res && res.pendingReviews) ? res.pendingReviews : [];
        const pendingReviews = rawReviews.map(normalizePendingReview);

        const total = Number(res && res.total);
        const finalTotal = Number.isFinite(total) ? total : mergedItems.length;

        const rawFS = res && res.filterSummary;
        let filterSummary = null;
        if (rawFS && typeof rawFS === 'object') {
          const avgTurn = Number(rawFS.avgTurnoverRate) || 0;
          filterSummary = {
            totalCount: Number(rawFS.totalCount) || finalTotal,
            totalEmployeesFormatted: fmtNum(rawFS.totalEmployees),
            totalShortage: Number(rawFS.totalShortage) || 0,
            totalShortageFormatted: fmtNum(rawFS.totalShortage),
            avgTurnoverLabel: `${avgTurn.toFixed(1)}%`,
            highTurnover: avgTurn > 10,
          };
        } else if (isLib) {
          const sumEmp = mergedItems.reduce((s, it) => s + it.employeesTotal, 0);
          const sumSh = mergedItems.reduce((s, it) => s + it.shortageTotal, 0);
          const avgTurn = mergedItems.length
            ? mergedItems.reduce((s, it) => s + it.turnoverRate, 0) / mergedItems.length
            : 0;
          filterSummary = {
            totalCount: finalTotal,
            totalEmployeesFormatted: fmtNum(sumEmp),
            totalShortage: sumSh,
            totalShortageFormatted: fmtNum(sumSh),
            avgTurnoverLabel: `${avgTurn.toFixed(1)}%`,
            highTurnover: avgTurn > 10,
          };
        }

        if (adminSummary) {
          this.triggerEvent('reviewchanged', {
            pendingReviewCount: adminSummary.pendingReviewCount,
            pending: adminSummary.pending,
          });
        }

        this._hasLoaded = true;
        this.setData({
          loading: false,
          loadingMore: false,
          errorMsg: '',
          hasLoadedOnce: true,
          isLibraryMode: isLib,
          activeTab: resolvedTab,
          canReview,
          adminSummary,
          showAdminWorkbench,
          townOptions,
          townValues,
          townIndex,
          selectedTown,
          townLocked,
          industryOptions,
          industryValues,
          industryIndex,
          selectedIndustry,
          filterSummary,
          items: mergedItems,
          pendingReviews,
          total: finalTotal,
          page: Number(res && res.page) || nextPage,
          hasMore: Boolean(res && res.hasMore),
        });
      } catch (err) {
        if (seq !== this._requestSeq) {
          return;
        }
        const message = (err && err.message) || '加载企业列表失败，请稍后重试';
        if (reset && !this.data.hasLoadedOnce) {
          this.setData({
            loading: false,
            loadingMore: false,
            errorMsg: message,
          });
        } else {
          this.setData({
            loading: false,
            loadingMore: false,
          });
          wx.showToast({
            title: message,
            icon: 'none',
          });
        }
      } finally {
        if (seq === this._requestSeq) {
          this._loading = false;
        }
      }
    },

    onGoAccount() {
      wx.navigateTo({
        url: '/pages/account/index',
      });
    },

    onRetryTap() {
      safeHaptic('light');
      this.loadData({ reset: true });
    },

    onSwitchTab(e) {
      const tab = e.currentTarget.dataset.tab;
      if (!tab || tab === this.data.activeTab) return;
      safeHaptic('light');
      this.setData({ activeTab: tab });
      this.loadData({ reset: true });
    },

    onKeywordInput(e) {
      const value = (e.detail && e.detail.value) || '';
      this.setData({ keyword: value });
      if (this._searchTimer) {
        clearTimeout(this._searchTimer);
      }
      this._searchTimer = setTimeout(() => {
        this.loadData({ reset: true });
      }, 360);
    },

    onSearchConfirm(e) {
      if (this._searchTimer) {
        clearTimeout(this._searchTimer);
        this._searchTimer = null;
      }
      const value = e.detail && e.detail.value !== undefined ? e.detail.value : this.data.keyword;
      this.setData({ keyword: value });
      this.loadData({ reset: true });
    },

    onClearKeyword() {
      if (this._searchTimer) {
        clearTimeout(this._searchTimer);
        this._searchTimer = null;
      }
      safeHaptic('light');
      this.setData({ keyword: '' });
      this.loadData({ reset: true });
    },

    onTownChange(e) {
      if (this.data.townLocked) return;
      const idx = Number(e.detail && e.detail.value) || 0;
      const picked = idx === 0 ? '' : (this.data.townValues[idx] || '');
      if (picked === this.data.selectedTown && idx === this.data.townIndex) return;
      safeHaptic('light');
      this.setData({
        townIndex: idx,
        selectedTown: picked,
      });
      this.loadData({ reset: true });
    },

    onIndustryChange(e) {
      const idx = Number(e.detail && e.detail.value) || 0;
      const picked = idx === 0 ? '' : (this.data.industryValues[idx] || '');
      if (picked === this.data.selectedIndustry && idx === this.data.industryIndex) return;
      safeHaptic('light');
      this.setData({
        industryIndex: idx,
        selectedIndustry: picked,
      });
      this.loadData({ reset: true });
    },

    onToggleAdvanced() {
      this.setData({ advancedOpen: !this.data.advancedOpen });
    },

    onSelectScale(e) {
      const key = e.currentTarget.dataset.key || 'all';
      if (key === this.data.selectedScale) return;
      const nextCount =
        (key !== 'all' ? 1 : 0) +
        (this.data.selectedShortage !== 'all' ? 1 : 0) +
        (this.data.sortKey !== 'employees' || this.data.sortDir !== 'desc' ? 1 : 0);
      this.setData({ selectedScale: key, advancedActiveCount: nextCount });
      this.loadData({ reset: true });
    },

    onSelectShortage(e) {
      const key = e.currentTarget.dataset.key || 'all';
      if (key === this.data.selectedShortage) return;
      const nextCount =
        (this.data.selectedScale !== 'all' ? 1 : 0) +
        (key !== 'all' ? 1 : 0) +
        (this.data.sortKey !== 'employees' || this.data.sortDir !== 'desc' ? 1 : 0);
      this.setData({ selectedShortage: key, advancedActiveCount: nextCount });
      this.loadData({ reset: true });
    },

    onSelectSort(e) {
      const key = e.currentTarget.dataset.key || 'employees';
      let nextDir = 'desc';
      if (key === this.data.sortKey) {
        nextDir = this.data.sortDir === 'desc' ? 'asc' : 'desc';
      }
      const nextCount =
        (this.data.selectedScale !== 'all' ? 1 : 0) +
        (this.data.selectedShortage !== 'all' ? 1 : 0) +
        (key !== 'employees' || nextDir !== 'desc' ? 1 : 0);
      this.setData({ sortKey: key, sortDir: nextDir, advancedActiveCount: nextCount });
      this.loadData({ reset: true });
    },

    onResetFilters() {
      if (this._searchTimer) {
        clearTimeout(this._searchTimer);
        this._searchTimer = null;
      }
      safeHaptic('light');
      this.setData({
        keyword: '',
        townIndex: 0,
        selectedTown: '',
        industryIndex: 0,
        selectedIndustry: '',
        selectedScale: 'all',
        selectedShortage: 'all',
        sortKey: 'employees',
        sortDir: 'desc',
        advancedActiveCount: 0,
      });
      this.loadData({ reset: true });
    },

    onLoadMore() {
      if (this.data.loadingMore || !this.data.hasMore) return;
      safeHaptic('light');
      this.loadData({ reset: false });
    },

    async onCopyUnsubmittedNotice() {
      const summary = this.data.adminSummary;
      if (!summary || summary.pending <= 0) {
        wx.showToast({ title: '当月所有企业已完成填报', icon: 'none' });
        return;
      }
      if (this.data.copyingNotice) return;

      this.setData({ copyingNotice: true });

      try {
        let names = Array.isArray(summary.unsubmittedNames) ? summary.unsubmittedNames.slice() : [];

        // Fallback: if adminSummary didn't include names, fetch first page of unsubmitted tab
        if (names.length === 0) {
          try {
            const extraRes = await request({
              path: `/api/mp/gov/enterprises${buildQuery({ tab: 'unsubmitted', page: 1, pageSize: 50 })}`,
              method: 'GET',
            });
            const extraItems = Array.isArray(extraRes && extraRes.items) ? extraRes.items : [];
            names = extraItems.map((it) => it && (it.name || it.companyName)).filter(Boolean);
          } catch (e) {
            // fallback gracefully to count-only reminder
          }
        }

        const monthLabel = summary.monthLabel || '本月';
        const pendingCount = summary.pending;
        const lines = [];
        lines.push(`【天门用工监测月报提醒】截至目前，${monthLabel}尚有 ${pendingCount} 家企业未完成用工直报：`);
        if (names.length > 0) {
          names.forEach((companyName, idx) => {
            lines.push(`${idx + 1}. ${companyName}`);
          });
          if (pendingCount > names.length) {
            lines.push(`……等共 ${pendingCount} 家企业`);
          }
        }
        lines.push('请相关企业联络员打开「天门用工监测」小程序尽快填报。');

        const noticeText = lines.join('\n');

        wx.setClipboardData({
          data: noticeText,
          success: () => {
            safeHaptic('light');
            wx.showToast({
              title: '已复制微信群催报通知',
              icon: 'success',
            });
          },
          fail: () => {
            wx.showToast({
              title: '复制失败，请稍后重试',
              icon: 'none',
            });
          },
        });
      } finally {
        this.setData({ copyingNotice: false });
      }
    },

    onApproveTap(e) {
      const companyId = e.currentTarget.dataset.companyId;
      const reportMonth = e.currentTarget.dataset.reportMonth;
      const companyName = e.currentTarget.dataset.companyName || '该企业';
      const monthLabel = e.currentTarget.dataset.monthLabel || reportMonth || '本期';
      const key = `${companyId}_${reportMonth}`;

      if (!companyId || !reportMonth || this.data.reviewingKey) return;
      safeHaptic('light');

      wx.showModal({
        title: '确认审核通过',
        content: `确认审定通过「${companyName}」${monthLabel}用工月报？`,
        confirmText: '审核通过',
        confirmColor: '#1E3A8A',
        cancelText: '取消',
        success: (res) => {
          if (res.confirm) {
            this.submitReview({
              key,
              companyId,
              reportMonth,
              action: 'APPROVE',
            });
          }
        },
      });
    },

    onRejectTap(e) {
      const companyId = e.currentTarget.dataset.companyId;
      const reportMonth = e.currentTarget.dataset.reportMonth;
      const companyName = e.currentTarget.dataset.companyName || '该企业';
      const key = `${companyId}_${reportMonth}`;

      if (!companyId || !reportMonth || this.data.reviewingKey) return;
      safeHaptic('light');

      wx.showModal({
        title: `退回重报 · ${companyName}`,
        editable: true,
        placeholderText: '请输入退回修改原因（如：离职人数异常，请核实）',
        confirmText: '确认退回',
        confirmColor: '#E11D48',
        cancelText: '取消',
        success: (res) => {
          if (!res.confirm) return;
          const reason = String(res.content || '').trim();
          if (!reason) {
            wx.showToast({
              title: '请填写退回修改原因',
              icon: 'none',
            });
            return;
          }
          this.submitReview({
            key,
            companyId,
            reportMonth,
            action: 'REJECT',
            reason,
          });
        },
      });
    },

    async submitReview(payload) {
      this.setData({ reviewingKey: payload.key });
      try {
        const body = {
          companyId: payload.companyId,
          reportMonth: payload.reportMonth,
          action: payload.action,
        };
        if (payload.reason) {
          body.reason = payload.reason;
        }

        await request({
          path: '/api/mp/gov/review',
          method: 'POST',
          data: body,
        });

        this._legacyScopeItems = null;
        this._legacyScopeTs = 0;
        try {
          if (cache && typeof cache.clearByPrefix === 'function') {
            cache.clearByPrefix('etm_mp_gov_');
          }
        } catch (e) {
          // ignore cache clear failure
        }

        safeHaptic('light');
        wx.showToast({
          title: payload.action === 'APPROVE' ? '已审核通过' : '已退回企业重报',
          icon: 'success',
        });

        await this.loadData({ reset: true, silentLoading: true });
      } catch (err) {
        wx.showToast({
          title: (err && err.message) || '审核操作失败，请重试',
          icon: 'none',
        });
      } finally {
        this.setData({ reviewingKey: '' });
      }
    },

    onOpenArchive(e) {
      const companyId = e.currentTarget.dataset.companyId || '';
      const name = e.currentTarget.dataset.name || '';
      if (!companyId && !name) return;
      safeHaptic('light');
      const query = buildQuery({
        companyId,
        name,
      });
      wx.navigateTo({
        url: `/pages/gov/archive/index${query}`,
      });
    },
  },
});

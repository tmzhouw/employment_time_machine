const { request, getStoredUser, haptic } = require('../../utils/request');
const { getCache, setCache, touchCache } = require('../../utils/cache');
const svgCharts = require('../../utils/svg-charts');
const { USER_ICON_WHITE } = require('../../utils/tab-icons');
const { getNavMetrics } = require('../../utils/nav');

const DEFAULT_CACHE_KEY = 'etm_mp_gov_brief';
const MAX_TREND_SVG_CACHE = 96;
const _trendSvgCache = new Map();

const RANK_TABS = [
  { key: 'shortage', label: '缺工', tone: 'dark' },
  { key: 'turnover', label: '流失', tone: 'dark' },
  { key: 'growth', label: '增长', tone: 'emerald' },
];

const TREND_MODES = [
  { key: 'scissor', label: '剪刀差' },
  { key: 'flow', label: '招流' },
];

const DIST_TABS = [
  { key: 'industry', label: '产业' },
  { key: 'town', label: '乡镇' },
];

function fmtNum(val) {
  const num = Number(val);
  if (!isFinite(num)) return '0';
  const rounded = Math.round(num);
  const sign = rounded < 0 ? '-' : '';
  return sign + String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fmtSigned(val) {
  const num = Number(val);
  if (!isFinite(num)) return '0';
  if (num > 0) return '+' + fmtNum(num);
  return fmtNum(num);
}

function formatNowHHmm() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseMonthInfo(raw) {
  const str = String(raw || '').trim();
  const ym4 = str.match(/(\d{4})[-/年.](\d{1,2})/);
  if (ym4) {
    const year = ym4[1];
    const monthNum = parseInt(ym4[2], 10);
    return {
      year,
      shortLabel: `${monthNum}月`,
      fullLabel: `${year}年${monthNum}月`,
    };
  }
  const ym2 = str.match(/^(\d{2})\/(\d{1,2})\s*月?$/);
  if (ym2) {
    const year = `20${ym2[1]}`;
    const monthNum = parseInt(ym2[2], 10);
    return {
      year,
      shortLabel: `${ym2[1]}/${monthNum}月`,
      fullLabel: `${year}年${monthNum}月`,
    };
  }
  const mOnly = str.match(/(\d{1,2})\s*月?/);
  if (mOnly) {
    const monthNum = parseInt(mOnly[1], 10);
    return {
      year: '',
      shortLabel: `${monthNum}月`,
      fullLabel: `${monthNum}月`,
    };
  }
  return {
    year: '',
    shortLabel: str || '—',
    fullLabel: str || '—',
  };
}

function getPolicyTagMeta(tag) {
  const t = String(tag || '').trim();
  if (t.indexOf('一主') !== -1) {
    return { badgeClass: 'badge-blue', barClass: 'gov-bar-fill' };
  }
  if (t.indexOf('两新') !== -1) {
    return { badgeClass: 'badge-amber', barClass: 'gov-bar-fill gov-bar-fill-amber' };
  }
  if (t.indexOf('三支撑') !== -1) {
    return { badgeClass: 'badge-emerald', barClass: 'gov-bar-fill gov-bar-fill-emerald' };
  }
  return { badgeClass: 'badge-slate', barClass: 'gov-bar-fill' };
}

function splitMetricPair(label) {
  const str = String(label || '').trim();
  const m = str.match(/^(.+?)\s*[（(]([^）)]+)[）)]$/);
  if (m) {
    return { primary: m[1].trim(), secondary: m[2].trim() };
  }
  return { primary: str, secondary: '' };
}

function compactPeopleUnit(str) {
  return String(str || '').replace(/\s+人$/, '人');
}

function normalizeRankingList(list, type) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 5).map((item, idx) => {
    const rank = Number(item.rank) || idx + 1;
    const policyTag = item.policyTag || '';
    const policyMeta = getPolicyTagMeta(policyTag);

    let primaryMetric = '';
    let secondaryMetric = '';
    let secondaryTone = 'muted';

    if (type === 'turnover') {
      const hasRaw =
        item.resigned !== undefined && item.resigned !== null;
      if (hasRaw) {
        primaryMetric = `流失 ${fmtNum(item.resigned)}人`;
      } else {
        const pair = splitMetricPair(item.metricLabel);
        primaryMetric = compactPeopleUnit(pair.primary || '流失 0人');
      }
      if (item.recruited !== undefined && item.recruited !== null) {
        secondaryMetric = `新招 +${fmtNum(item.recruited)}人`;
      } else {
        const pair = splitMetricPair(item.metricLabel);
        secondaryMetric = pair.secondary ? `占比 ${pair.secondary}` : '';
        const pctVal = parseFloat(String(pair.secondary || ''));
        if (isFinite(pctVal) && pctVal >= 15) {
          secondaryTone = 'amber';
        }
      }
    } else if (type === 'shortage') {
      const pair = splitMetricPair(item.metricLabel);
      primaryMetric = compactPeopleUnit(
        pair.primary || `急缺 ${fmtNum(item.shortage || 0)}人`
      );
      secondaryMetric = pair.secondary ? `缺工率 ${pair.secondary}` : '';
      const pctVal = parseFloat(String(pair.secondary || ''));
      if (isFinite(pctVal) && pctVal >= 10) {
        secondaryTone = 'amber';
      }
    } else {
      const pair = splitMetricPair(item.metricLabel);
      const rawPri = compactPeopleUnit(
        pair.primary || fmtSigned(item.netGrowth || 0) + '人'
      );
      primaryMetric =
        rawPri.indexOf('净增') === 0 ? rawPri : `净增 ${rawPri}`;
      secondaryMetric = pair.secondary || '';
    }

    const subParts = [];
    if (item.town) subParts.push(item.town);
    if (item.industry) subParts.push(item.industry);
    return {
      rank,
      isTop3: rank <= 3,
      companyId: item.companyId || item.id || '',
      name: item.name || '未命名企业',
      policyTag,
      policyBadgeClass: policyMeta.badgeClass,
      subLabel: subParts.join(' · ') || '重点监测企业',
      primaryMetric,
      secondaryMetric,
      secondaryTone,
    };
  });
}

function renderTrendSvg(trends, mode, highlightIndex) {
  if (!Array.isArray(trends) || trends.length === 0) return '';
  if (typeof svgCharts.buildDualAxisChart !== 'function') return '';

  const categories = trends.map((t) => t.shortLabel);
  if (mode === 'flow') {
    return svgCharts.buildDualAxisChart({
      categories,
      leftSeries: [
        {
          name: '在岗职工数',
          color: '#2563EB',
          type: 'line',
          data: trends.map((t) => t.employees),
        },
      ],
      rightSeries: [
        {
          name: '当月新招',
          color: '#059669',
          type: 'bar',
          data: trends.map((t) => t.recruited),
        },
        {
          name: '当月流失',
          color: '#F59E0B',
          type: 'bar',
          data: trends.map((t) => t.resigned),
        },
      ],
      leftUnit: '在岗(人)',
      rightUnit: '新招/流失',
      highlightIndex,
      smooth: true,
      hideNonHighlightDots: true,
      integerTicks: true,
      height: 245,
    });
  }

  return svgCharts.buildDualAxisChart({
    categories,
    leftSeries: [
      {
        name: '在岗职工数',
        color: '#2563EB',
        type: 'area',
        data: trends.map((t) => t.employees),
      },
    ],
    rightSeries: [
      {
        name: '当月缺工数',
        color: '#EF4444',
        type: 'line',
        data: trends.map((t) => t.shortage),
      },
    ],
    leftUnit: '在岗(人)',
    rightUnit: '缺工(人)',
    highlightIndex,
    smooth: true,
    hideNonHighlightDots: true,
    integerTicks: true,
    height: 245,
  });
}

function buildTrendsSignature(trends, year, town) {
  if (!Array.isArray(trends) || trends.length === 0) return '';
  const parts = [];
  for (let i = 0; i < trends.length; i += 1) {
    const t = trends[i];
    parts.push(`${t.month}:${t.employees},${t.shortage},${t.recruited},${t.resigned}`);
  }
  return `${year || ''}|${town || ''}|${parts.join(';')}`;
}

function getCachedTrendSvg(trends, mode, highlightIndex, signature) {
  if (!Array.isArray(trends) || trends.length === 0) return '';
  const sig = signature || buildTrendsSignature(trends, '', '');
  const cacheKey = `${sig}|${mode || 'scissor'}|${highlightIndex}`;
  if (_trendSvgCache.has(cacheKey)) {
    const hit = _trendSvgCache.get(cacheKey);
    _trendSvgCache.delete(cacheKey);
    _trendSvgCache.set(cacheKey, hit);
    return hit;
  }
  const uri = renderTrendSvg(trends, mode, highlightIndex);
  if (uri) {
    _trendSvgCache.set(cacheKey, uri);
    if (_trendSvgCache.size > MAX_TREND_SVG_CACHE) {
      const oldestKey = _trendSvgCache.keys().next().value;
      if (oldestKey !== undefined) {
        _trendSvgCache.delete(oldestKey);
      }
    }
  }
  return uri;
}

function pickTrendReadout(item) {
  if (!item) return null;
  return {
    shortLabel: item.shortLabel || '',
    employeesFmt: item.employeesFmt || '0',
    shortageFmt: item.shortageFmt || '0',
    shortageRateStr: item.shortageRateStr || '0.00%',
    netPositive: Boolean(item.netPositive),
    netFmt: item.netFmt || '0',
  };
}

function buildFilterCacheKey(year, town) {
  if (!year && (!town || town === '全部')) return DEFAULT_CACHE_KEY;
  return `${DEFAULT_CACHE_KEY}_${year || 'default'}_${town || 'all'}`;
}

const ROLE_LABEL_MAP = {
  SUPER_ADMIN: '市级总管',
  TOWN_ADMIN: '乡镇专干',
  GOV_VIEWER: '决策查阅',
  ENTERPRISE: '企业联络员',
};

function normalizeBriefUser(rawUser) {
  if (!rawUser || typeof rawUser !== 'object') return {};
  const role = rawUser.role || '';
  const roleLabel = rawUser.roleLabel || ROLE_LABEL_MAP[role] || '';
  return roleLabel ? Object.assign({}, rawUser, { roleLabel }) : Object.assign({}, rawUser);
}

function getBriefUserSignature(u) {
  if (!u || typeof u !== 'object') return '';
  return `${u.id || ''}|${u.username || ''}|${u.role || ''}|${u.town || ''}`;
}

const INITIAL_NAV = getNavMetrics();

Component({
  options: {
    styleIsolation: 'apply-shared',
  },

  properties: {
    active: {
      type: Boolean,
      value: true,
    },
    sessionUser: {
      type: Object,
      value: {},
      observer(nextUser) {
        if (!nextUser || typeof nextUser !== 'object' || (!nextUser.role && !nextUser.username)) {
          return;
        }
        const normalized = normalizeBriefUser(nextUser);
        const nextSig = getBriefUserSignature(normalized);
        if (!this._userSig) {
          this._userSig = nextSig;
        }
        if (!this.data.user || !this.data.user.roleLabel || this.data.user.username !== normalized.username) {
          this.setData({ user: normalized });
        }
      },
    },
  },

  data: {
    navTop: INITIAL_NAV.navTop,
    navHeight: INITIAL_NAV.navHeight,
    rightSafePx: INITIAL_NAV.rightSafePx,
    userIcon: USER_ICON_WHITE || '',
    loading: true,
    refreshing: false,
    switchingFilter: false,
    hasCache: false,
    errorMsg: '',
    updatedTimeLabel: '',

    // 单行双下拉筛选条（左乡镇含企业数 + 右年份）
    yearOptions: [],
    yearLabels: [],
    yearIndex: 0,
    defaultYear: '',
    activeYear: '',
    townOptions: ['全部'],
    townLabels: ['全市'],
    townIndex: 0,
    activeTown: '全部',
    activeTownLabel: '全市',
    townLocked: false,
    canResetFilter: false,

    user: {},
    scopeLabel: '全市',
    periodLabel: '',
    latestMonthStr: '',
    isFallback: false,
    skippedMonthStr: '',
    latestMonthRatePct: 0,
    hasData: true,

    kpis: null,

    trendModes: TREND_MODES,
    trendMode: 'scissor',
    trends: [],
    selectedTrendIndex: 0,
    selectedTrend: null,
    trendSvgUrl: '',

    rankTabs: RANK_TABS,
    activeRankTab: 'shortage',
    activeRankTone: 'dark',
    rankings: {
      shortage: [],
      turnover: [],
      growth: [],
    },
    activeRankList: [],

    distTabs: DIST_TABS,
    distTab: 'industry',
    topIndustryBars: [],
    topTownBars: [],
    activeDistList: [],
  },

  lifetimes: {
    attached() {
      this._attached = true;
      this._reqSeq = 0;
      this._trendsRaw = [];
      this._trendSig = '';
      this._briefReadyEmitted = false;
      let nav = INITIAL_NAV;
      try {
        nav = getNavMetrics() || INITIAL_NAV;
      } catch (e) {
        nav = INITIAL_NAV;
      }
      const propUser = this.properties && this.properties.sessionUser;
      const rawUser =
        (getStoredUser() && getStoredUser().role ? getStoredUser() : null) ||
        (propUser && propUser.role ? propUser : null) ||
        getStoredUser() ||
        {};
      const cachedUser = normalizeBriefUser(rawUser);
      this._userSig = getBriefUserSignature(cachedUser);
      const isTownAdmin = cachedUser.role === 'TOWN_ADMIN' && Boolean(cachedUser.town);
      const initPatch = {
        user: cachedUser,
      };
      if (
        nav.navTop !== this.data.navTop ||
        nav.navHeight !== this.data.navHeight ||
        nav.rightSafePx !== this.data.rightSafePx
      ) {
        initPatch.navTop = nav.navTop;
        initPatch.navHeight = nav.navHeight;
        initPatch.rightSafePx = nav.rightSafePx;
      }
      if (isTownAdmin) {
        initPatch.scopeLabel = cachedUser.town;
        initPatch.activeTown = cachedUser.town;
        initPatch.activeTownLabel = cachedUser.town;
        initPatch.townLocked = true;
      }
      this.setData(initPatch);

      const cached = getCache(DEFAULT_CACHE_KEY);
      if (cached && cached.data) {
        this._applyBriefPayload(cached.data, cached.timeLabel || '');
        this.setData({ loading: false, hasCache: true, errorMsg: '' });
        if (cached.data.user) {
          this.triggerEvent('userloaded', { user: cached.data.user });
        }
        this._emitBriefReady();
        this.fetchBrief({ silent: true, year: '', town: '' });
      } else {
        this.fetchBrief({ silent: false, year: '', town: '' });
      }
    },
    detached() {
      this._attached = false;
    },
  },

  methods: {
    _emitBriefReady() {
      if (this._briefReadyEmitted) return;
      this._briefReadyEmitted = true;
      this.triggerEvent('briefready');
    },
    reloadForUser(nextUser) {
      const normalized = normalizeBriefUser(nextUser || getStoredUser() || {});
      this._userSig = getBriefUserSignature(normalized);
      this._briefReadyEmitted = false;
      const isTownAdmin = normalized.role === 'TOWN_ADMIN' && Boolean(normalized.town);
      this.setData({
        user: normalized,
        scopeLabel: isTownAdmin ? normalized.town : '全市',
        activeTown: isTownAdmin ? normalized.town : '全部',
        activeTownLabel: isTownAdmin ? normalized.town : '全市',
        townLocked: isTownAdmin,
        activeYear: '',
        canResetFilter: false,
        kpis: null,
        hasCache: false,
        loading: true,
        errorMsg: '',
      });
      return this.fetchBrief({ silent: false, year: '', town: '' });
    },
    refresh() {
      return this.fetchBrief({
        silent: false,
        year: this.data.activeYear,
        town: this.data.townLocked ? '' : this.data.activeTown,
      });
    },

    onRetryTap() {
      haptic('light');
      this.fetchBrief({
        silent: false,
        year: this.data.activeYear,
        town: this.data.townLocked ? '' : this.data.activeTown,
      });
    },

    onYearPickerChange(e) {
      const idx = Number(e.detail && e.detail.value);
      const years = this.data.yearOptions || [];
      if (!isFinite(idx) || idx < 0 || idx >= years.length) return;
      const nextYear = years[idx];
      if (nextYear === this.data.activeYear) return;

      haptic('light');
      const nextTown = this.data.townLocked ? '' : this.data.activeTown;
      const canResetFilter =
        (Boolean(this.data.defaultYear) && nextYear !== this.data.defaultYear) ||
        (!this.data.townLocked && this.data.activeTown !== '全部');

      this.setData({ yearIndex: idx, activeYear: nextYear, canResetFilter });

      const cacheKey = buildFilterCacheKey(nextYear, nextTown);
      const cached = getCache(cacheKey);
      if (cached && cached.data) {
        this._applyBriefPayload(cached.data, cached.timeLabel || '');
        this.fetchBrief({ silent: true, year: nextYear, town: nextTown });
      } else {
        this.fetchBrief({ silent: false, switching: true, year: nextYear, town: nextTown });
      }
    },

    onTownPickerChange(e) {
      if (this.data.townLocked) return;
      const idx = Number(e.detail && e.detail.value);
      const towns = this.data.townOptions || [];
      const labels = this.data.townLabels || [];
      if (!isFinite(idx) || idx < 0 || idx >= towns.length) return;
      const nextTown = towns[idx];
      if (nextTown === this.data.activeTown) return;

      haptic('light');
      const curYear = this.data.activeYear;
      const canResetFilter =
        (Boolean(this.data.defaultYear) && curYear !== this.data.defaultYear) ||
        nextTown !== '全部';

      this.setData({
        townIndex: idx,
        activeTown: nextTown,
        activeTownLabel: labels[idx] || (nextTown === '全部' ? '全市' : nextTown),
        canResetFilter,
      });

      const cacheKey = buildFilterCacheKey(curYear, nextTown);
      const cached = getCache(cacheKey);
      if (cached && cached.data) {
        this._applyBriefPayload(cached.data, cached.timeLabel || '');
        this.fetchBrief({ silent: true, year: curYear, town: nextTown });
      } else {
        this.fetchBrief({ silent: false, switching: true, year: curYear, town: nextTown });
      }
    },

    onResetLatestFilter() {
      if (!this.data.canResetFilter) return;
      haptic('light');
      const targetYear = this.data.defaultYear || (this.data.yearOptions && this.data.yearOptions[0]) || '';
      const targetYearIdx = Math.max(0, (this.data.yearOptions || []).indexOf(targetYear));
      const targetTown = this.data.townLocked ? this.data.activeTown : '全部';

      this.setData({
        yearIndex: targetYearIdx,
        activeYear: targetYear,
        townIndex: 0,
        activeTown: targetTown,
        activeTownLabel: this.data.townLocked
          ? this.data.activeTownLabel
          : (this.data.townLabels && this.data.townLabels[0]) || '全市',
        canResetFilter: false,
      });

      const cached = getCache(DEFAULT_CACHE_KEY);
      if (cached && cached.data) {
        this._applyBriefPayload(cached.data, cached.timeLabel || '');
        this.fetchBrief({ silent: true, year: targetYear, town: this.data.townLocked ? '' : '全部' });
      } else {
        this.fetchBrief({ silent: false, switching: true, year: targetYear, town: this.data.townLocked ? '' : '全部' });
      }
    },

    fetchBrief(opts) {
      const silent = Boolean(opts && opts.silent);
      const switching = Boolean(opts && opts.switching);
      const year = (opts && opts.year) || '';
      const town = (opts && opts.town) || '';
      const reqId = ++this._reqSeq;

      if (switching && (this.data.hasCache || this.data.kpis)) {
        this.setData({ switchingFilter: true, errorMsg: '' });
      } else if (silent) {
        this.setData({ refreshing: true });
      } else if (!this.data.hasCache && !this.data.kpis) {
        this.setData({ loading: true, errorMsg: '' });
      } else {
        this.setData({ refreshing: true, errorMsg: '' });
      }

      const query = [];
      if (year) query.push(`year=${encodeURIComponent(year)}`);
      if (town && town !== '全部') query.push(`town=${encodeURIComponent(town)}`);
      const path = `/api/mp/gov/brief${query.length ? '?' + query.join('&') : ''}`;

      const isDefaultQuery = !year && (!town || town === '全部');
      const reqCacheKey = buildFilterCacheKey(year, town);
      const cachedEntry = getCache(reqCacheKey);
      const reqEtag = cachedEntry && cachedEntry.data && cachedEntry.etag ? cachedEntry.etag : '';

      return request({
        path,
        method: 'GET',
        etag: reqEtag,
        withMeta: true,
      })
        .then((resp) => {
          if (reqId !== this._reqSeq) return resp && resp.data ? resp.data : null;

          const nowLabel = formatNowHHmm();
          if (resp && resp.__notModified) {
            const refreshed = touchCache(reqCacheKey, resp.etag);
            if (isDefaultQuery && reqCacheKey !== DEFAULT_CACHE_KEY) {
              touchCache(DEFAULT_CACHE_KEY, resp.etag);
            }
            const reusedData = (refreshed && refreshed.data) || (cachedEntry && cachedEntry.data) || null;
            if (!this.data.kpis && reusedData) {
              this._applyBriefPayload(reusedData, nowLabel);
            }
            this.setData({
              loading: false,
              refreshing: false,
              switchingFilter: false,
              hasCache: true,
              errorMsg: '',
              updatedTimeLabel: nowLabel,
            });
            this._emitBriefReady();
            return reusedData;
          }

          const res = resp && resp.data ? resp.data : resp;
          const nextEtag = (resp && resp.etag) || '';

          if (isDefaultQuery) {
            setCache(DEFAULT_CACHE_KEY, res, nextEtag);
          }
          const fm = (res && res.filterMeta) || {};
          const resolvedYear = fm.activeYear || year;
          const resolvedTown = fm.activeTown || town || '全部';
          setCache(buildFilterCacheKey(resolvedYear, resolvedTown), res, nextEtag);

          this._applyBriefPayload(res, nowLabel);
          this.setData({
            loading: false,
            refreshing: false,
            switchingFilter: false,
            hasCache: true,
            errorMsg: '',
          });
          if (res && res.user) {
            this.triggerEvent('userloaded', { user: res.user });
          }
          this._emitBriefReady();
          return res;
        })
        .catch((err) => {
          if (reqId !== this._reqSeq) return null;
          const msg = (err && err.message) || '简报数据加载失败，请稍后重试';
          if (this.data.hasCache || this.data.kpis) {
            this.setData({ loading: false, refreshing: false, switchingFilter: false });
            if (!silent) {
              wx.showToast({ title: msg, icon: 'none' });
            }
          } else {
            this.setData({
              loading: false,
              refreshing: false,
              switchingFilter: false,
              errorMsg: msg,
            });
          }
          return null;
        });
    },

    _applyBriefPayload(data, timeLabel) {
      if (!data || typeof data !== 'object') return;

      // Filter metadata（支持 defaultYear 与 townCounts，年份按降序最新在最左）
      const fm = data.filterMeta || {};
      const yearOptions =
        Array.isArray(fm.years) && fm.years.length > 0
          ? fm.years
              .map(String)
              .slice()
              .sort((a, b) => Number(b) - Number(a))
          : this.data.yearOptions;
      const yearLabels = yearOptions.map((y) => `${y}年`);
      const defaultYear = fm.defaultYear
        ? String(fm.defaultYear)
        : this.data.defaultYear || yearOptions[0] || '';
      const activeYear = fm.activeYear
        ? String(fm.activeYear)
        : this.data.activeYear || defaultYear || '';
      const yearIndex = Math.max(0, yearOptions.indexOf(activeYear));

      const townLocked = Boolean(fm.townLocked);
      const townCounts = (fm.townCounts && typeof fm.townCounts === 'object') ? fm.townCounts : {};
      let townOptions =
        Array.isArray(fm.towns) && fm.towns.length > 0
          ? fm.towns.map(String)
          : this.data.townOptions;
      if (!townLocked && townOptions.indexOf('全部') === -1) {
        townOptions = ['全部'].concat(townOptions);
      }

      const summedTownTotal = Object.keys(townCounts).reduce((acc, key) => {
        if (key === '全部') return acc;
        return acc + (Number(townCounts[key]) || 0);
      }, 0);
      const activeTown = fm.activeTown
        ? String(fm.activeTown)
        : this.data.activeTown || townOptions[0] || '全部';

      const townLabels = townOptions.map((t) => {
        if (t === '全部') {
          const totalC =
            townCounts['全部'] ||
            summedTownTotal ||
            (activeTown === '全部' && data.kpis ? data.kpis.totalEnterprises : 0);
          return totalC ? `全市 · ${totalC}家` : '全市';
        }
        const cnt = townCounts[t];
        return cnt !== undefined && cnt !== null ? `${t} · ${cnt}家` : t;
      });
      const townIndex = Math.max(0, townOptions.indexOf(activeTown));
      const activeTownLabel =
        townLabels[townIndex] || (activeTown === '全部' ? '全市' : activeTown);
      const canResetFilter =
        (Boolean(defaultYear) && activeYear !== defaultYear) ||
        (!townLocked && activeTown !== '全部');

      // KPIs
      const rawKpis = data.kpis || null;
      const kpis = rawKpis
        ? Object.assign({}, rawKpis, {
            totalEnterprisesFmt: fmtNum(rawKpis.totalEnterprises),
            avgEmploymentFormatted:
              rawKpis.avgEmploymentFormatted || fmtNum(rawKpis.avgEmployment),
            hasShortage: (Number(rawKpis.shortageCount) || 0) > 0,
            shortageCountFormatted:
              rawKpis.shortageCountFormatted ||
              (rawKpis.shortageCount !== undefined && rawKpis.shortageCount !== null
                ? fmtNum(rawKpis.shortageCount)
                : '0'),
            shortageRate: rawKpis.shortageRate || '0.0%',
            growthRate: rawKpis.growthRate || '—',
            hasGrowthRate: Boolean(rawKpis.growthRate && rawKpis.growthRate !== '—'),
            growthPositive: rawKpis.growthPositive !== false,
            recruitedFormatted:
              rawKpis.recruitedFormatted || fmtNum(rawKpis.cumulativeRecruited),
            resignedFormatted:
              rawKpis.resignedFormatted || fmtNum(rawKpis.cumulativeResigned),
            netGrowthPositive: (Number(rawKpis.netGrowth) || 0) >= 0,
            netGrowthFormatted:
              rawKpis.netGrowthFormatted || fmtSigned(rawKpis.netGrowth),
            turnoverRate: rawKpis.turnoverRate || '0.0%',
          })
        : null;

      // Admin progress -> 点亮底部「调度」Tab 红点 / 待审数字角标
      if (data.adminProgress && typeof data.adminProgress === 'object') {
        const ap = data.adminProgress;
        const pendingReviewCount =
          ap.pendingReviewCount !== undefined
            ? Number(ap.pendingReviewCount) || 0
            : Number(ap.awaitingAudit) || 0;
        const pending = Number(ap.pending) || 0;
        this.triggerEvent('dispatchbadge', { pendingReviewCount, pending });
      }

      // Trends + Dual-Axis SVG Chart with highlightIndex & monthly shortage rate
      const rawTrends = Array.isArray(data.trends) ? data.trends : [];
      const trends = rawTrends.map((t, idx) => {
        const info = parseMonthInfo(t.month);
        const emp = Number(t.employees) || 0;
        const sh = Number(t.shortage) || 0;
        const rec = Number(t.recruited) || 0;
        const res = Number(t.resigned) || 0;
        const net = rec - res;
        const denom = emp + sh;
        const shortageRateStr = denom > 0 ? `${((sh / denom) * 100).toFixed(2)}%` : '0.00%';
        return {
          idx,
          month: t.month || '',
          shortLabel: info.shortLabel,
          fullLabel: info.fullLabel,
          employees: emp,
          shortage: sh,
          recruited: rec,
          resigned: res,
          netPositive: net >= 0,
          netFmt: fmtSigned(net),
          employeesFmt: fmtNum(emp),
          shortageFmt: fmtNum(sh),
          recruitedFmt: fmtNum(rec),
          resignedFmt: fmtNum(res),
          shortageRateStr,
        };
      });
      const defaultIdx = trends.length > 0 ? trends.length - 1 : 0;
      const selectedTrend = pickTrendReadout(trends[defaultIdx]);
      const trendMode = this.data.trendMode || 'scissor';
      this._trendsRaw = trends;
      this._trendSig = buildTrendsSignature(trends, activeYear, activeTown);
      const trendSvgUrl = getCachedTrendSvg(trends, trendMode, defaultIdx, this._trendSig);
      const compactTrends = trends.map((t) => ({
        month: t.month,
        shortLabel: t.shortLabel,
      }));

      // Rankings
      const rawRankings = data.rankings || {};
      const rankings = {
        shortage: normalizeRankingList(
          Array.isArray(rawRankings.shortage) ? rawRankings.shortage : data.topShortage,
          'shortage'
        ),
        turnover: normalizeRankingList(rawRankings.turnover, 'turnover'),
        growth: normalizeRankingList(rawRankings.growth, 'growth'),
      };
      const curTab = this.data.activeRankTab || 'shortage';

      // Compact TOP 5 Industry Bars（严格按在岗人数从高到低排序）
      const rawInds = Array.isArray(data.industryStats) ? data.industryStats : [];
      const top5Inds = rawInds
        .slice()
        .sort((a, b) => (Number(b.employees) || 0) - (Number(a.employees) || 0))
        .slice(0, 5);
      const maxIndEmp = top5Inds.reduce((m, item) => Math.max(m, Number(item.employees) || 0), 0);
      const topIndustryBars = top5Inds.map((item, idx) => {
        const emp = Number(item.employees) || 0;
        const sh = Number(item.shortage) || 0;
        const shRate = emp + sh > 0 ? sh / (emp + sh) : 0;
        return {
          rank: idx + 1,
          isTop3: idx < 3,
          name: item.name || '未分类',
          employeesFmt: fmtNum(emp),
          shortage: sh,
          shortageFmt: fmtNum(sh),
          shortageHigh: sh > 0 && shRate >= 0.02,
          barPct: maxIndEmp > 0 && emp > 0 ? Math.max(8, Math.round((emp / maxIndEmp) * 100)) : 0,
        };
      });

      // Compact TOP 5 Town Bars（严格按在岗人数从高到低排序）
      const rawTowns = Array.isArray(data.townStats) ? data.townStats : [];
      const top5Towns = rawTowns
        .slice()
        .sort((a, b) => (Number(b.employees) || 0) - (Number(a.employees) || 0))
        .slice(0, 5);
      const maxTownEmp = top5Towns.reduce((m, item) => Math.max(m, Number(item.employees) || 0), 0);
      const topTownBars = top5Towns.map((item, idx) => {
        const emp = Number(item.employees) || 0;
        const sh = Number(item.shortage) || 0;
        const shRate = emp + sh > 0 ? sh / (emp + sh) : 0;
        return {
          rank: idx + 1,
          isTop3: idx < 3,
          name: item.name || '未分类',
          employeesFmt: fmtNum(emp),
          shortage: sh,
          shortageFmt: fmtNum(sh),
          shortageHigh: sh > 0 && shRate >= 0.02,
          barPct: maxTownEmp > 0 && emp > 0 ? Math.max(8, Math.round((emp / maxTownEmp) * 100)) : 0,
        };
      });

      const curDistTab =
        this.data.distTab === 'town' && topTownBars.length > 0
          ? 'town'
          : topIndustryBars.length > 0
            ? 'industry'
            : 'town';
      const activeDistList = curDistTab === 'town' ? topTownBars : topIndustryBars;

      this.setData({
        yearOptions,
        yearLabels,
        yearIndex,
        defaultYear,
        activeYear,
        townOptions,
        townLabels,
        townIndex,
        activeTown,
        activeTownLabel,
        townLocked,
        canResetFilter,

        user: data.user || this.data.user,
        scopeLabel: data.scopeLabel || '全市',
        periodLabel: data.periodLabel || '',
        latestMonthStr: data.latestMonthStr || '',
        isFallback: Boolean(data.isFallback),
        skippedMonthStr: data.skippedMonthStr || '',
        latestMonthRatePct: data.latestMonthRatePct || 0,
        hasData: data.hasData !== false,
        updatedTimeLabel: timeLabel || this.data.updatedTimeLabel,
        kpis,
        trends: compactTrends,
        selectedTrendIndex: defaultIdx,
        selectedTrend,
        trendSvgUrl,
        rankings,
        activeRankList: rankings[curTab] || [],
        distTab: curDistTab,
        topIndustryBars,
        topTownBars,
        activeDistList,
      });
    },

    onOpenAccount() {
      haptic('light');
      wx.navigateTo({ url: '/pages/account/index' });
    },

    onOpenEnterpriseDispatch() {
      haptic('light');
      this.triggerEvent('switchtab', { tab: 'dispatch' });
    },

    onJumpPanorama(e) {
      const subTab = (e.currentTarget.dataset && e.currentTarget.dataset.subtab) || '';
      haptic('light');
      this.triggerEvent('switchtab', { tab: 'panorama', subTab });
    },

    onSelectDistTab(e) {
      const key = e.currentTarget.dataset.key;
      if (!key || key === this.data.distTab) return;
      haptic('light');
      const list = key === 'town' ? this.data.topTownBars : this.data.topIndustryBars;
      this.setData({
        distTab: key,
        activeDistList: list || [],
      });
    },

    onJumpDistDetail() {
      haptic('light');
      const subTab = this.data.distTab === 'town' ? 'geography' : 'industry';
      this.triggerEvent('switchtab', { tab: 'panorama', subTab });
    },

    onSelectTrendMode(e) {
      const key = e.currentTarget.dataset.key;
      if (!key || key === this.data.trendMode) return;
      haptic('light');
      const trends = this._trendsRaw || [];
      const trendSvgUrl = getCachedTrendSvg(trends, key, this.data.selectedTrendIndex, this._trendSig);
      this.setData({ trendMode: key, trendSvgUrl });
    },

    onSelectTrendMonth(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const trends = this._trendsRaw || [];
      if (!isFinite(idx) || idx < 0 || idx >= trends.length) return;
      if (idx === this.data.selectedTrendIndex) return;

      haptic('light');
      const trendSvgUrl = getCachedTrendSvg(trends, this.data.trendMode, idx, this._trendSig);
      this.setData({
        selectedTrendIndex: idx,
        selectedTrend: pickTrendReadout(trends[idx]),
        trendSvgUrl,
      });
    },

    onSelectRankTab(e) {
      const key = e.currentTarget.dataset.key;
      if (!key || key === this.data.activeRankTab) return;

      haptic('light');
      const tabObj = RANK_TABS.find((t) => t.key === key) || RANK_TABS[0];
      const list = (this.data.rankings && this.data.rankings[key]) || [];
      this.setData({
        activeRankTab: key,
        activeRankTone: tabObj.tone,
        activeRankList: list,
      });
    },

    onOpenArchive(e) {
      const companyId = e.currentTarget.dataset.id || '';
      const name = e.currentTarget.dataset.name || '';
      if (!companyId && !name) return;

      haptic('light');
      const query = [];
      if (companyId) query.push(`companyId=${encodeURIComponent(companyId)}`);
      if (name) query.push(`name=${encodeURIComponent(name)}`);
      wx.navigateTo({
        url: `/pages/gov/archive/index?${query.join('&')}`,
      });
    },
  },
});

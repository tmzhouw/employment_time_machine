const { request, haptic } = require('../../utils/request');
const { getCache, setCache, touchCache } = require('../../utils/cache');
const svgCharts = require('../../utils/svg-charts');
const { USER_ICON_WHITE } = require('../../utils/tab-icons');
const { getNavMetrics } = require('../../utils/nav');

const DEFAULT_CACHE_KEY = 'etm_mp_gov_report_v3';

const DIST_COLORS = [
  '#1e3a5f',
  '#2c5282',
  '#3182ce',
  '#4299e1',
  '#63b3ed',
  '#90cdf4',
  '#bee3f8',
  '#cbd5e1',
];

const TALENT_COLORS = ['#1e3a5f', '#2c5282', '#3182ce', '#4299e1', '#63b3ed'];

const CATEGORY_COLORS = {
  一主: '#1e3a5f',
  两新: '#2c5282',
  三支撑: '#4299e1',
  其他: '#94a3b8',
};

const QUARTER_SHORT = {
  Q1: '一季度',
  Q2: '二季度',
  Q3: '三季度',
  Q4: '四季度',
};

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

function fmtSignedPct(val) {
  const num = Number(val);
  if (!isFinite(num)) return '0%';
  const fixed = Number.isInteger(num) ? String(num) : num.toFixed(1);
  return (num > 0 ? '+' : '') + fixed + '%';
}

function formatNowHHmm() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatDateTime(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return String(raw);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

function buildPeriodCacheKey(year, period) {
  if (!year && !period) return DEFAULT_CACHE_KEY;
  return `${DEFAULT_CACHE_KEY}_${year || 'latest'}_${period || 'default'}`;
}

function extractSectionParagraphs(sections, keys) {
  if (!Array.isArray(sections)) return [];
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i] || {};
    const id = String(sec.id || '').toLowerCase();
    const title = String(sec.title || '');
    for (let k = 0; k < keys.length; k++) {
      const kw = keys[k];
      if (id.indexOf(kw) !== -1 || title.indexOf(kw) !== -1) {
        return Array.isArray(sec.paragraphs) ? sec.paragraphs : [];
      }
    }
  }
  return [];
}

function splitPeriodOptions(rawOpts) {
  const list = Array.isArray(rawOpts) ? rawOpts : [];
  const quarterOptions = [];
  let annualOption = null;
  const extraOptions = [];

  list.forEach((opt) => {
    const val = String(opt.value || opt.key || '');
    const available = opt.available !== false;
    const isComplete = opt.isComplete !== false;
    const statusBadge = opt.statusBadge || '';
    const subLabel = opt.subLabel || '';
    const item = {
      value: val,
      label: opt.label || opt.shortLabel || val,
      shortLabel: QUARTER_SHORT[val] || opt.shortLabel || opt.label || val,
      subLabel,
      available,
      isComplete,
      statusBadge,
      subText: statusBadge && !isComplete ? statusBadge : subLabel,
      subIsAmber: Boolean(statusBadge && !isComplete),
    };

    if (val === 'annual' || val.indexOf('YEAR') !== -1 || item.label.indexOf('年度') !== -1 || item.label.indexOf('全年') !== -1) {
      annualOption = item;
    } else if (/^Q[1-4]$/.test(val) || val.indexOf('_Q') !== -1 || item.label.indexOf('季度') !== -1) {
      quarterOptions.push(item);
    } else {
      extraOptions.push(item);
    }
  });

  return { quarterOptions, annualOption, extraOptions };
}

Component({
  options: {
    styleIsolation: 'apply-shared',
  },

  properties: {
    active: {
      type: Boolean,
      value: false,
      observer(val) {
        if (val && this._attached && !this._hasLoadedOnce) {
          this._hasLoadedOnce = true;
          this.initLoad();
        }
      },
    },
  },

  data: {
    navTop: getNavMetrics().navTop,
    navHeight: getNavMetrics().navHeight,
    rightSafePx: getNavMetrics().rightSafePx,
    userIcon: USER_ICON_WHITE || '',
    loading: true,
    switching: false,
    hasData: false,
    errorMsg: '',
    updatedTimeLabel: '',

    years: [],
    activeYear: '',
    activePeriod: '',
    quarterOptions: [],
    annualOption: null,
    extraOptions: [],

    orgName: '天门市劳动就业管理局',
    reportDateLabel: '',
    titleScope: '',
    header: null,
    abstractText: '',

    // 摘要富文本结构（古铜金 .data-highlight）
    summaryRich: null,

    // 第一章：总体概况 & 季度对比表
    overview: null,
    overviewParas: [],
    quarterlyRows: [],

    // 第二章：月度趋势双图 + 月份点选明细条
    lineTrendSvg: '',
    barTrendSvg: '',
    trendMonths: [],
    selectedTrendIdx: 0,
    selectedTrendPoint: null,
    trendPeakInfo: null,
    trendParas: [],

    // 第三章：行业分布圆环图 + 详情表
    distDonutSvg: '',
    distRows: [],
    distTop1: null,
    distTop2: null,
    distParas: [],

    // 第四章：“一主两新三支撑”产业专卡
    industryIntro: '',
    industryCards: [],

    // 第五章：区域分布横向柱图 + 详情表
    townChartSvg: '',
    townRows: [],
    townTop1: null,
    townTop2: null,
    townParas: [],

    // 第六章：人才需求圆环图 + 统计表 + 计划招募
    talentDonutSvg: '',
    talentRows: [],
    talentTotalShortageFmt: '0',
    hasTalentSalary: false,
    plannedRecruitmentFmt: '',
    talentParas: [],

    // 第七章：结论与建议（GB/T 9704 白纸首行缩进公文直排，严格只读）
    conclusion: null,
  },

  lifetimes: {
    attached() {
      this._attached = true;
      this._reqSeq = this._reqSeq || 0;
      const nav = getNavMetrics();
      if (
        nav.navTop !== this.data.navTop ||
        nav.navHeight !== this.data.navHeight ||
        nav.rightSafePx !== this.data.rightSafePx
      ) {
        this.setData({
          navTop: nav.navTop,
          navHeight: nav.navHeight,
          rightSafePx: nav.rightSafePx,
        });
      }
      if (this.data.active && !this._hasLoadedOnce) {
        this._hasLoadedOnce = true;
        this.initLoad();
      }
    },
    detached() {
      this._attached = false;
    },
  },

  methods: {
    initLoad() {
      const cached = getCache(DEFAULT_CACHE_KEY);
      if (cached && cached.data) {
        this._applyReportPayload(cached.data, cached.timeLabel || '');
        this.setData({ loading: false, hasData: true, errorMsg: '' });
        this.loadReport('', '', { silent: true });
      } else {
        this.loadReport('', '', { silent: false });
      }
    },

    refresh() {
      this._hasLoadedOnce = true;
      return this.loadReport(this.data.activeYear, this.data.activePeriod, {
        silent: false,
      });
    },

    onOpenAccount() {
      haptic('light');
      wx.navigateTo({ url: '/pages/account/index' });
    },

    onRetryTap() {
      haptic('light');
      this.loadReport(this.data.activeYear, this.data.activePeriod, {
        silent: false,
      });
    },

    onSelectYear(e) {
      const year = String(e.currentTarget.dataset.year || '');
      if (!year || year === this.data.activeYear) return;
      haptic('light');

      this.setData({ activeYear: year });
      const cacheKey = buildPeriodCacheKey(year, '');
      const cached = getCache(cacheKey);
      if (cached && cached.data) {
        this._applyReportPayload(cached.data, cached.timeLabel || '');
        this.loadReport(year, '', { silent: true });
      } else {
        this.loadReport(year, '', { silent: false, switching: true });
      }
    },

    onSelectPeriod(e) {
      const ds = e.currentTarget.dataset || {};
      if (ds.disabled === true || ds.disabled === 'true') return;
      const period = String(ds.period || '');
      if (!period || period === this.data.activePeriod) return;
      haptic('light');

      const year = this.data.activeYear || '';
      this.setData({ activePeriod: period });
      const cacheKey = buildPeriodCacheKey(year, period);
      const cached = getCache(cacheKey);
      if (cached && cached.data) {
        this._applyReportPayload(cached.data, cached.timeLabel || '');
        this.loadReport(year, period, { silent: true });
      } else {
        this.loadReport(year, period, { silent: false, switching: true });
      }
    },

    onSelectTrendMonth(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const list = this.data.trendMonths || [];
      if (!isFinite(idx) || idx < 0 || idx >= list.length) return;
      if (idx === this.data.selectedTrendIdx) return;
      haptic('light');
      this.setData({
        selectedTrendIdx: idx,
        selectedTrendPoint: list[idx],
      });
    },

    onOpenCompanyArchive(e) {
      const name = (e.currentTarget.dataset && e.currentTarget.dataset.name) || '';
      if (!name) return;
      haptic('light');
      wx.navigateTo({
        url: `/pages/gov/archive/index?name=${encodeURIComponent(name)}`,
      });
    },

    loadReport(year, period, opts) {
      const silent = Boolean(opts && opts.silent);
      const switching = Boolean(opts && opts.switching);
      const reqId = ++this._reqSeq;

      if (switching && this.data.hasData) {
        this.setData({ switching: true, errorMsg: '' });
      } else if (!silent && !this.data.hasData) {
        this.setData({ loading: true, errorMsg: '' });
      } else if (silent) {
        this.setData({ switching: true });
      }

      const query = [];
      if (year) query.push(`year=${encodeURIComponent(year)}`);
      if (period) query.push(`period=${encodeURIComponent(period)}`);
      const path = `/api/mp/gov/report${query.length ? '?' + query.join('&') : ''}`;

      const isDefaultQuery = !year && !period;
      const reqCacheKey = buildPeriodCacheKey(year, period);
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
            if (!this.data.hasData && reusedData) {
              this._applyReportPayload(reusedData, nowLabel);
            }
            this.setData({
              loading: false,
              switching: false,
              hasData: true,
              errorMsg: '',
              updatedTimeLabel: nowLabel,
            });
            return reusedData;
          }

          const res = resp && resp.data ? resp.data : resp;
          const nextEtag = (resp && resp.etag) || '';

          if (isDefaultQuery) {
            setCache(DEFAULT_CACHE_KEY, res, nextEtag);
          }
          const resolvedYear = (res && res.activeYear) || year;
          const resolvedPeriod = (res && res.activePeriod) || period;
          if (resolvedYear || resolvedPeriod) {
            setCache(buildPeriodCacheKey(resolvedYear, resolvedPeriod), res, nextEtag);
          }

          this._applyReportPayload(res, nowLabel);
          this.setData({
            loading: false,
            switching: false,
            hasData: true,
            errorMsg: '',
          });
          return res;
        })
        .catch((err) => {
          if (reqId !== this._reqSeq) return null;
          const msg = (err && err.message) || '报告数据加载失败，请稍后重试';
          if (this.data.hasData) {
            this.setData({ loading: false, switching: false });
            if (!silent) {
              wx.showToast({ title: msg, icon: 'none' });
            }
          } else {
            this.setData({
              loading: false,
              switching: false,
              errorMsg: msg,
            });
          }
          return null;
        });
    },

    _applyReportPayload(data, timeLabel) {
      if (!data || typeof data !== 'object') return;

      const periodInfo = data.periodInfo || {};
      const scopeText = periodInfo.shortScopeText || '本期';
      const endLabel = periodInfo.endPointLabel || '期末';
      const baseLabel = periodInfo.baselineLabel || '年初';
      const periodLabel = (data.header && data.header.periodLabel) || periodInfo.periodLabel || '';
      const activeYearStr = data.activeYear ? String(data.activeYear) : '';
      const titleScope = periodLabel || (activeYearStr ? `${activeYearStr}年` : '本统计期');

      const sections = Array.isArray(data.sections) ? data.sections : [];
      const sum = data.summary || null;

      // 摘要富文本（1:1 复刻 Web ReportSummary 10+ 处古铜金高亮）
      let summaryRich = null;
      if (sum) {
        const netNum = Number(sum.netGrowth) || 0;
        const growthNum = Number(sum.growthRate) || 0;
        const hasYoy = typeof sum.yoyGrowthRate === 'number' && isFinite(sum.yoyGrowthRate);
        const topTowns = Array.isArray(sum.topTowns) ? sum.topTowns : [];
        const townText =
          topTowns.length >= 2 ? `${topTowns[0]}和${topTowns[1]}` : topTowns[0] || '重点乡镇';
        summaryRich = {
          periodText: periodLabel || '本统计周期',
          totalCompanies: fmtNum(sum.totalCompanies),
          endLabel,
          scopeText,
          baseLabel,
          endEmployeesFmt: fmtNum(
            typeof sum.endEmployees === 'number' ? sum.endEmployees : sum.avgEmployees
          ),
          hasAvg: typeof sum.avgEmployees === 'number' && sum.avgEmployees > 0,
          avgEmployeesFmt: fmtNum(sum.avgEmployees),
          newHiresFmt: fmtNum(sum.totalNewHires),
          hasResigned: typeof sum.totalResigned === 'number',
          resignedFmt: fmtNum(sum.totalResigned),
          netPrefix:
            netNum > 0
              ? `较${baseLabel}净增长`
              : netNum < 0
                ? `较${baseLabel}净减少`
                : `较${baseLabel}基本持平，变动`,
          netAbsFmt: fmtNum(Math.abs(netNum)),
          growthWord: growthNum >= 0 ? '增幅' : '变化',
          growthAbsPct: `${Math.abs(growthNum)}%`,
          hasYoy,
          yoyWord: hasYoy && sum.yoyGrowthRate >= 0 ? '增长' : '回落',
          yoyAbsPct: hasYoy ? `${Math.abs(sum.yoyGrowthRate)}%` : '',
          shortageRate: sum.shortageRate || '',
          topIndustriesShare: sum.topIndustriesShare || 0,
          townText,
          topTownsShare: sum.topTownsShare || 0,
          seasonalTheme: periodInfo.seasonalTheme || '',
        };
      }

      // 1. 总体概况指标与季度对比表
      let overview = null;
      if (sum) {
        const hasYoy = typeof sum.yoyGrowthRate === 'number' && isFinite(sum.yoyGrowthRate);
        const growthNum = Number(sum.growthRate) || 0;
        const netNum = Number(sum.netGrowth) || 0;
        overview = {
          scopeText,
          endLabel,
          baseLabel,
          totalCompaniesFmt: fmtNum(sum.totalCompanies),
          endEmployeesFmt: fmtNum(
            typeof sum.endEmployees === 'number' ? sum.endEmployees : sum.avgEmployees
          ),
          avgEmployeesFmt: fmtNum(sum.avgEmployees),
          totalNewHiresFmt: fmtNum(sum.totalNewHires),
          totalResignedFmt: fmtNum(sum.totalResigned),
          shortageRate: sum.shortageRate || '0.0%',
          netGrowthSigned: fmtSigned(netNum),
          netGrowthPositive: netNum >= 0,
          netGrowthAbsFmt: fmtNum(Math.abs(netNum)),
          growthRateSigned: fmtSignedPct(growthNum),
          growthToneWord: growthNum > 0 ? '稳健增长' : growthNum < -1 ? '调整收缩' : '平稳运行',
          growthPositive: growthNum >= 0,
          yoyDisplay: hasYoy ? fmtSignedPct(sum.yoyGrowthRate) : '基期对照',
          yoySub: hasYoy ? '较上年同期' : '首年基期',
          yoyPositive: hasYoy && sum.yoyGrowthRate >= 0,
          yoyAbsPct: hasYoy ? `${Math.abs(sum.yoyGrowthRate)}%` : '',
          hasYoy,
        };
      }

      const overviewParas = extractSectionParagraphs(sections, ['overview', '总体']);

      const rawQuarters = Array.isArray(data.quarterlyBreakdown) ? data.quarterlyBreakdown : [];
      const quarterlyRows = !periodInfo.isQuarterly
        ? rawQuarters.map((q) => ({
            key: q.key || q.label,
            label: q.label || '',
            isComplete: q.isComplete !== false,
            monthSpan: q.monthSpan || '',
            endEmployeesFmt: fmtNum(q.endEmployees),
            avgEmployeesFmt: fmtNum(q.avgEmployees),
            newHiresFmt: fmtNum(q.newHires),
            attritionFmt: fmtNum(q.attrition),
            shortageRate: q.shortageRate || '0.0%',
            qoqText:
              typeof q.qoqRate === 'number' && isFinite(q.qoqRate)
                ? fmtSignedPct(q.qoqRate)
                : '—',
          }))
        : [];

      // 2. 月度趋势分析（图1 纯折线 showArea:false + 图2 新招/流失双色柱 + 月份点选明细）
      const lineData = Array.isArray(data.lineTrendData) ? data.lineTrendData : [];
      const barData = Array.isArray(data.barTrendData) ? data.barTrendData : lineData;

      const lineTrendSvg =
        lineData.length > 0 && typeof svgCharts.buildLineChart === 'function'
          ? svgCharts.buildLineChart({
              categories: lineData.map((d) => d.month || ''),
              series: [
                {
                  name: '员工总数',
                  color: '#1e3a5f',
                  data: lineData.map((d) => Number(d.total) || 0),
                },
              ],
              height: 220,
              yUnit: '人',
              balancedAxis: true,
              showArea: false,
            })
          : '';

      const barTrendSvg =
        barData.length > 0 && typeof svgCharts.buildGroupedBarChart === 'function'
          ? svgCharts.buildGroupedBarChart({
              categories: barData.map((d) => d.month || ''),
              series: [
                {
                  name: '新招人数',
                  color: '#1e3a5f',
                  data: barData.map((d) => Number(d.newHires) || 0),
                },
                {
                  name: '流失人数',
                  color: '#b8860b',
                  data: barData.map((d) => Number(d.attrition) || 0),
                },
              ],
              height: 228,
              yUnit: '人',
              balancedAxis: false,
              showValues: false,
            })
          : '';

      const barMap = {};
      barData.forEach((b) => {
        if (b && b.month) barMap[b.month] = b;
      });
      const baseMonthList = barData.length > 0 ? barData : lineData;
      const trendMonths = baseMonthList.map((m, idx) => {
        const b = barMap[m.month] || m;
        const total = Number(m.total) || Number(b.total) || 0;
        const newHires = Number(b.newHires) || 0;
        const attrition = Number(b.attrition) || 0;
        return {
          idx,
          month: m.month || `${idx + 1}月`,
          total,
          newHires,
          attrition,
          totalFmt: fmtNum(total),
          newHiresFmt: fmtNum(newHires),
          attritionFmt: fmtNum(attrition),
        };
      });
      const selectedTrendIdx = trendMonths.length > 0 ? trendMonths.length - 1 : 0;
      const selectedTrendPoint = trendMonths[selectedTrendIdx] || null;

      let trendPeakInfo = null;
      if (trendMonths.length > 0) {
        const peakEmp = trendMonths.reduce((a, b) => (b.total > a.total ? b : a), trendMonths[0]);
        const peakHire = trendMonths.reduce((a, b) => (b.newHires > a.newHires ? b : a), trendMonths[0]);
        trendPeakInfo = {
          peakEmpMonth: peakEmp.month,
          peakEmpFmt: peakEmp.totalFmt,
          hasPeakHire: peakHire.newHires > 0,
          peakHireMonth: peakHire.month,
          peakHireFmt: peakHire.newHiresFmt,
        };
      }
      const trendParas = extractSectionParagraphs(sections, ['trend', '月度', '趋势']);

      // 3. 行业分布分析（图3 圆环饼图 + 深蓝表头详情表）
      const rawDist = Array.isArray(data.distData) ? data.distData : [];
      const totalDistEmp = rawDist.reduce((acc, item) => acc + (Number(item.value) || 0), 0);
      const distSlices = rawDist.map((item, idx) => ({
        name: item.name || '其他',
        value: Number(item.value) || 0,
        color: DIST_COLORS[idx % DIST_COLORS.length],
      }));
      const distDonutSvg =
        distSlices.length > 0 && typeof svgCharts.buildDonutChart === 'function'
          ? svgCharts.buildDonutChart({
              slices: distSlices,
              centerTitle: '总用工',
              centerValue: fmtNum(
                sum && typeof sum.endEmployees === 'number' && sum.endEmployees > 0
                  ? sum.endEmployees
                  : totalDistEmp
              ),
              height: 270,
            })
          : '';

      const distRows = rawDist.slice(0, 10).map((item) => {
        const val = Number(item.value) || 0;
        const pct =
          item.percentage !== undefined && item.percentage !== null
            ? Number(item.percentage).toFixed(1)
            : totalDistEmp > 0
              ? ((val / totalDistEmp) * 100).toFixed(1)
              : '0.0';
        return {
          name: item.name || '其他',
          valueFmt: fmtNum(val),
          percentage: pct,
        };
      });
      const distTop1 = distRows[0] || null;
      const distTop2 = distRows[1] || null;
      const distParas = extractSectionParagraphs(sections, ['industry_dist', '行业分布', 'industry']);

      // 4. “一主两新三支撑”产业详细用工分析（逐卡：指标 + 月度柱状图 + 峰值/期末注脚 + 动态表头TOP5企业表 + 分布乡镇）
      const rawInds = Array.isArray(data.industryData) ? data.industryData : [];
      const industryIntro = `本章节基于实时跟踪调查数据，对“一主两新三支撑”六大重点产业在${titleScope}内的用工情况进行详细分析，包括各产业月度用工趋势、重点企业用工情况、招聘与流失表现等。`;

      const industryCards = rawInds.map((ind, idx) => {
        const cat = ind.category || '其他';
        const color = CATEGORY_COLORS[cat] || CATEGORY_COLORS['其他'];
        const series =
          Array.isArray(ind.monthlySeries) && ind.monthlySeries.length > 0
            ? ind.monthlySeries
            : (Array.isArray(ind.monthlyEmployees) ? ind.monthlyEmployees : []).map((emp, i) => ({
                month: `${i + 1}月`,
                employees: Number(emp) || 0,
              }));

        const chartSvg =
          series.length > 0 && typeof svgCharts.buildGroupedBarChart === 'function'
            ? svgCharts.buildGroupedBarChart({
                categories: series.map((m) => m.month || ''),
                series: [
                  {
                    name: '员工数',
                    color,
                    data: series.map((m) => Number(m.employees) || 0),
                  },
                ],
                height: 195,
                balancedAxis: true,
                showValues: series.length <= 6,
              })
            : '';

        let peakLabelText = '';
        if (series.length > 0) {
          const peakPt = series.reduce(
            (a, b) => ((Number(b.employees) || 0) > (Number(a.employees) || 0) ? b : a),
            series[0]
          );
          peakLabelText = `峰值 ${peakPt.month} ${fmtNum(peakPt.employees)}人`;
        }

        const topCompanies = (Array.isArray(ind.topCompanies) ? ind.topCompanies : [])
          .slice(0, 5)
          .map((c) => {
            const vac = Number(c.vacancy) || 0;
            return {
              name: c.name || '未命名企业',
              avgEmployeesFmt: fmtNum(c.avgEmployees),
              newHiresFmt: fmtNum(c.newHires),
              attritionFmt: fmtNum(c.attrition),
              vacancy: vac,
              vacancyFmt: fmtNum(vac),
            };
          });

        const topTowns = Array.isArray(ind.topTowns) ? ind.topTowns : [];
        const topTownsText = topTowns
          .map((t) => `${t.name}（${fmtNum(t.employees)}人）`)
          .join('、');

        const growthRateNum = Number(ind.growthRate) || 0;
        const endEmp =
          typeof ind.endEmployees === 'number' ? ind.endEmployees : Number(ind.avgEmployees) || 0;
        const vacancy = Number(ind.totalVacancy) || 0;
        const briefSummary = `${ind.name}产业共监测 ${ind.companyCount || 0} 家企业，${endLabel}在岗 ${fmtNum(
          endEmp
        )} 人，较${baseLabel}${
          growthRateNum >= 0 ? `增长 ${fmtSignedPct(growthRateNum)}` : `变化 ${fmtSignedPct(growthRateNum)}`
        }${vacancy > 0 ? `，当前存在 ${fmtNum(vacancy)} 人用工缺口。` : '，当前用工供需总体平稳。'}`;

        return {
          idx: idx + 1,
          category: cat,
          color,
          name: ind.name || '重点产业',
          companyCount: Number(ind.companyCount) || 0,
          avgEmployeesFmt: fmtNum(ind.avgEmployees),
          growthRateSigned: fmtSignedPct(growthRateNum),
          totalNewHiresFmt: fmtNum(ind.totalNewHires),
          netGrowthSigned: fmtSigned(ind.netGrowth),
          chartSvg,
          peakLabelText,
          topCompanies,
          topTownsText,
          briefSummary,
        };
      });

      // 5. 区域分布分析（横向柱状对比图 + 重点乡镇详情表）
      const rawTowns = Array.isArray(data.townData) ? data.townData : [];
      const sortedTownChart = rawTowns
        .slice()
        .sort((a, b) => {
          if (a.name === '其他乡镇') return 1;
          if (b.name === '其他乡镇') return -1;
          return (Number(b.employees) || 0) - (Number(a.employees) || 0);
        })
        .slice(0, 11);

      const townChartSvg =
        sortedTownChart.length > 0 && typeof svgCharts.buildHorizontalBarChart === 'function'
          ? svgCharts.buildHorizontalBarChart({
              items: sortedTownChart.map((t) => ({
                label: t.name || '未分类',
                value: Number(t.employees) || 0,
                subLabel: `${t.companies || 0}家 · ${Number(t.percentage || 0).toFixed(1)}%`,
                color: t.name === '其他乡镇' ? '#64748b' : '#1e3a5f',
              })),
              color: '#1e3a5f',
              unit: '人',
            })
          : '';

      const townRows = rawTowns.map((t) => ({
        name: t.name || '未分类',
        companies: Number(t.companies) || 0,
        employeesFmt: fmtNum(t.employees),
        percentage: Number(t.percentage || 0).toFixed(1),
      }));
      const townTop1 = townRows[0] || null;
      const townTop2 = townRows[1] || null;
      const townParas = extractSectionParagraphs(sections, ['town', 'geo', '区域', '乡镇']);

      // 6. 人才需求分析（图6 圆环图 + 表4 深蓝表头统计表 + 下阶段计划招募）
      const rawTalentList = Array.isArray(data.talentData)
        ? data.talentData
        : data.talent && Array.isArray(data.talent.breakdown)
          ? data.talent.breakdown
          : [];
      const salaries =
        data.salaryBenchmarks || (data.talent && data.talent.salaries) || {};
      const totalShortage = rawTalentList.reduce((acc, it) => acc + (Number(it.count) || 0), 0);

      const hasTalentSalary = Boolean(
        (Number(salaries.generalAvg) || 0) > 0 ||
          (Number(salaries.techAvg) || 0) > 0 ||
          (Number(salaries.mgmtAvg) || 0) > 0 ||
          rawTalentList.some((it) => (Number(it.avgSalary) || 0) > 0)
      );

      const talentDonutSvg =
        rawTalentList.length > 0 && totalShortage > 0 && typeof svgCharts.buildDonutChart === 'function'
          ? svgCharts.buildDonutChart({
              slices: rawTalentList.map((t, idx) => ({
                name: t.type || '其他岗位',
                value: Number(t.count) || 0,
                color: TALENT_COLORS[idx % TALENT_COLORS.length],
              })),
              centerTitle: '急缺合计',
              centerValue: `${fmtNum(totalShortage)}人`,
              height: 260,
            })
          : '';

      const talentRows = rawTalentList.map((row) => {
        let avgSal = Number(row.avgSalary) || 0;
        if (!avgSal) {
          const typeStr = String(row.type || '');
          if (typeStr.indexOf('普工') !== -1) avgSal = Number(salaries.generalAvg) || 0;
          else if (typeStr.indexOf('技工') !== -1) avgSal = Number(salaries.techAvg) || 0;
          else if (typeStr.indexOf('管理') !== -1) avgSal = Number(salaries.mgmtAvg) || 0;
        }
        return {
          type: row.type || '岗位',
          countFmt: fmtNum(row.count),
          percentage: Number(row.percentage || 0).toFixed(1),
          avgSalaryText: avgSal > 0 ? `${fmtNum(avgSal)}元` : '—',
        };
      });

      const plannedRec = Number(salaries.plannedRecruitment) || 0;
      const talentParas = extractSectionParagraphs(sections, ['talent', '人才', '岗位']);

      // 7. 第七章：结论与建议（GB/T 9704 白纸首行缩进公文直排，严格只读）
      const rawConc = data.conclusion || {};
      const conclusion = {
        hasStored: Boolean(rawConc.hasStored),
        isManuallyEdited: Boolean(rawConc.isManuallyEdited),
        statusBadgeText: rawConc.isManuallyEdited ? '已人工审定' : '系统研判定稿',
        statusBadgeClass: rawConc.isManuallyEdited ? 'badge-emerald' : 'badge-blue',
        updatedByName: rawConc.updatedByName || '',
        updatedAtLabel: formatDateTime(rawConc.updatedAt),
        conclusions: Array.isArray(rawConc.conclusions) ? rawConc.conclusions : [],
        suggestions: Array.isArray(rawConc.suggestions) ? rawConc.suggestions : [],
      };

      const years = Array.isArray(data.years)
        ? data.years
            .map(String)
            .slice()
            .sort((a, b) => Number(b) - Number(a))
        : [];
      const { quarterOptions, annualOption, extraOptions } = splitPeriodOptions(data.periodOptions);

      const now = new Date();
      const fallbackDateLabel = `${now.getFullYear()}年${now.getMonth() + 1}月`;

      this.setData({
        years,
        activeYear: activeYearStr || years[0] || '',
        activePeriod: data.activePeriod ? String(data.activePeriod) : '',
        quarterOptions,
        annualOption,
        extraOptions,

        orgName: data.orgName || '天门市劳动就业管理局',
        reportDateLabel: data.reportDateLabel || fallbackDateLabel,
        titleScope,
        header: data.header || null,
        abstractText: data.abstractText || '',
        summaryRich,

        overview,
        overviewParas,
        quarterlyRows,

        lineTrendSvg,
        barTrendSvg,
        trendMonths,
        selectedTrendIdx,
        selectedTrendPoint,
        trendPeakInfo,
        trendParas,

        distDonutSvg,
        distRows,
        distTop1,
        distTop2,
        distParas,

        industryIntro,
        industryCards,

        townChartSvg,
        townRows,
        townTop1,
        townTop2,
        townParas,

        talentDonutSvg,
        talentRows,
        talentTotalShortageFmt: fmtNum(totalShortage),
        hasTalentSalary,
        plannedRecruitmentFmt: plannedRec > 0 ? fmtNum(plannedRec) : '',
        talentParas,

        conclusion,
        updatedTimeLabel: timeLabel || this.data.updatedTimeLabel,
      });
    },
  },
});

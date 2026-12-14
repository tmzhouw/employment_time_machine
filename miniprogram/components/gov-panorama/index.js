const { request } = require('../../utils/request');
const { getCache, setCache, touchCache } = require('../../utils/cache');
const svgCharts = require('../../utils/svg-charts');
const tabIcons = require('../../utils/tab-icons');
const { getNavMetrics } = require('../../utils/nav');

const MAX_TRENDS_LINE_CACHE = 96;
const _trendsLineSvgCache = new Map();

const DEFAULT_NAV = getNavMetrics();

const USER_ICON =
  tabIcons.USER_ICON_WHITE ||
  (typeof tabIcons.makeTabIcon === 'function' && tabIcons.ICON_PATHS
    ? tabIcons.makeTabIcon(tabIcons.ICON_PATHS.mine, '#FFFFFF')
    : '');

const SUB_TABS = [
  { key: 'enterprise', label: '企业', subtitle: '重点监测企业名录搜索、高级筛选与单企档案直达' },
  { key: 'trends', label: '趋势', subtitle: '多年度用工轨迹、同比增减与季度/季节性规律' },
  { key: 'geography', label: '地域', subtitle: '全市乡镇与园区用工集聚、缺口预警及下钻详情' },
  { key: 'industry', label: '行业', subtitle: '“一主两新三支撑”产业规模、6维雷达与龙头企业' },
  { key: 'talent', label: '人才', subtitle: '紧缺工种结构、行业薪资竞争力与计划招募排行' },
  { key: 'comparison', label: '对比', subtitle: '行业与乡镇多对象进度对战、趋势曲线与五维雷达' },
];

const TREND_METRICS = [
  { key: 'employees', label: '在岗', fullLabel: '在岗人数', color: '#2563EB', balanced: true },
  { key: 'shortage', label: '缺工', fullLabel: '缺工人数', color: '#F59E0B', balanced: false },
  { key: 'recruited', label: '新招', fullLabel: '新招人数', color: '#10B981', balanced: false },
  { key: 'resigned', label: '流失', fullLabel: '流失人数', color: '#EF4444', balanced: false },
];

const SERIES_COLORS = ['#1E3A8A', '#D97706', '#059669', '#BE123C', '#2563EB'];
const TALENT_COLORS = {
  general: '#2563EB',
  tech: '#0EA5E9',
  mgmt: '#10B981',
};

function fmtNum(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Math.round(num).toLocaleString ? Math.round(num).toLocaleString('en-US') : String(Math.round(num));
}

function pickDef() {
  for (let i = 0; i < arguments.length; i += 1) {
    const v = arguments[i];
    if (v !== undefined && v !== null) return v;
  }
  return 0;
}

function fmtPct(val, digits) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0.0%';
  return `${num.toFixed(digits === undefined ? 1 : digits)}%`;
}

function fmtSignedPct(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '基准';
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(1)}%`;
}

function fmtSignedNum(val) {
  const num = Math.round(Number(val) || 0);
  if (num > 0) return `+${fmtNum(num)}`;
  if (num < 0) return fmtNum(num);
  return '0';
}

function shortLabel(str, maxLen) {
  const s = String(str || '').trim();
  const limit = maxLen || 6;
  if (s.length <= limit) return s;
  return `${s.slice(0, limit - 1)}…`;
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

function callChart(fnName, args) {
  if (svgCharts && typeof svgCharts[fnName] === 'function') {
    try {
      return svgCharts[fnName](args) || '';
    } catch (e) {
      return '';
    }
  }
  return '';
}

/* ==================== 维度 2：跨年趋势适配 ==================== */
function normalizeMultiPoints(rawMulti) {
  if (!Array.isArray(rawMulti)) return [];
  return rawMulti.map((pt, idx) => {
    const month = String((pt && pt.month) || `m_${idx}`);
    const match = month.match(/^(\d{4})-(\d{1,2})/);
    const shortM = match ? `${match[1].slice(2)}/${String(Number(match[2])).padStart(2, '0')}` : String((pt && pt.monthLabel) || month);
    const fullM = (pt && pt.monthLabel) || (match ? `${match[1]}年${Number(match[2])}月` : month);
    const emp = Number(pt && pickDef(pt.employees, pt.totalEmployees, pt.total)) || 0;
    const sh = Number(pt && pickDef(pt.shortage, pt.shortageCount)) || 0;
    const rec = Number(pt && pickDef(pt.recruited, pt.recruitedNew)) || 0;
    const res = Number(pt && pickDef(pt.resigned, pt.resignedTotal)) || 0;
    return {
      month,
      shortLabel: shortM,
      fullLabel: fullM,
      employees: emp,
      shortage: sh,
      recruited: rec,
      resigned: res,
      employeesFormatted: fmtNum(emp),
      shortageFormatted: fmtNum(sh),
      recruitedFormatted: fmtNum(rec),
      resignedFormatted: fmtNum(res),
    };
  });
}

function buildTrendsLineUri(points, metricKey, highlightIndex) {
  if (!Array.isArray(points) || points.length === 0) return '';
  const meta = TREND_METRICS.find((m) => m.key === metricKey) || TREND_METRICS[0];
  const hi = typeof highlightIndex === 'number' ? highlightIndex : -1;
  const sigParts = [];
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    sigParts.push(`${p.month}:${p[meta.key]}`);
  }
  const cacheKey = `${meta.key}|${hi}|${sigParts.join(';')}`;
  if (_trendsLineSvgCache.has(cacheKey)) {
    const hit = _trendsLineSvgCache.get(cacheKey);
    _trendsLineSvgCache.delete(cacheKey);
    _trendsLineSvgCache.set(cacheKey, hit);
    return hit;
  }
  const uri = callChart('buildLineChart', {
    categories: points.map((p) => p.shortLabel),
    series: [
      {
        name: meta.fullLabel,
        color: meta.color,
        data: points.map((p) => p[meta.key]),
      },
    ],
    height: 240,
    yUnit: '人',
    balancedAxis: meta.balanced,
    showArea: meta.key === 'employees',
    highlightIndex: typeof highlightIndex === 'number' ? highlightIndex : undefined,
  });
  if (uri) {
    _trendsLineSvgCache.set(cacheKey, uri);
    if (_trendsLineSvgCache.size > MAX_TRENDS_LINE_CACHE) {
      const oldestKey = _trendsLineSvgCache.keys().next().value;
      if (oldestKey !== undefined) {
        _trendsLineSvgCache.delete(oldestKey);
      }
    }
  }
  return uri;
}

function buildTrendsView(payload, metricKey, highlightIndex) {
  const data = payload || {};
  const points = normalizeMultiPoints(data.multiYearSeries);
  const recentPoints = points.length > 18 ? points.slice(points.length - 18) : points;
  const safeHi =
    typeof highlightIndex === 'number' && highlightIndex >= 0 && highlightIndex < recentPoints.length
      ? highlightIndex
      : recentPoints.length - 1;

  const lineUri = buildTrendsLineUri(recentPoints, metricKey || 'employees', safeHi);
  const activePoint = safeHi >= 0 ? recentPoints[safeHi] : null;

  // YTD Summary (4 cards)
  const rawYtd = data.ytdSummary || null;
  let ytd = null;
  if (rawYtd) {
    const empPct = Number(rawYtd.empChangePct) || 0;
    const netG = Number(rawYtd.ytdNetGrowth) || 0;
    ytd = {
      latestYear: rawYtd.latestYear || '',
      latestMonthLabel: rawYtd.latestMonthLabel || '—',
      latestEmployeesFormatted: fmtNum(rawYtd.latestEmployees),
      latestShortageFormatted: fmtNum(rawYtd.latestShortage),
      empChangeLabel: `较年初 ${empPct > 0 ? '+' : ''}${empPct.toFixed(1)}%`,
      empChangeClass: empPct >= 0 ? 'gp-text-emerald' : 'gp-text-rose',
      ytdRecruitedFormatted: fmtNum(rawYtd.ytdRecruited),
      ytdResignedFormatted: fmtNum(rawYtd.ytdResigned),
      ytdNetLabel: `净增 ${fmtSignedNum(netG)}`,
      ytdNetClass: netG >= 0 ? 'gp-text-emerald' : 'gp-text-rose',
    };
  }

  // Year-over-year comparison table (including avgShortage!)
  let yearList = [];
  const rawYoy = data.yearComparison;
  if (Array.isArray(rawYoy)) {
    yearList = rawYoy.map((item) => Object.assign({}, item));
  } else if (rawYoy && typeof rawYoy === 'object') {
    yearList = Object.keys(rawYoy)
      .sort()
      .map((yr) => Object.assign({ year: yr }, rawYoy[yr]));
  }

  const yearRows = yearList.map((row) => {
    const avgEmp = Number(pickDef(row.avgEmployees, row.employees, 0)) || 0;
    const avgSh = Number(pickDef(row.avgShortage, row.shortage, 0)) || 0;
    const rec = Number(pickDef(row.totalRecruited, row.recruited, 0)) || 0;
    const res = Number(pickDef(row.totalResigned, row.resigned, 0)) || 0;
    const net = row.netGrowth !== undefined && row.netGrowth !== null ? Number(row.netGrowth) : rec - res;
    const hasGrowth = row.growthRate !== null && row.growthRate !== undefined && Number.isFinite(Number(row.growthRate));
    const growthNum = hasGrowth ? Number(row.growthRate) : null;
    return {
      year: String(row.year || '—'),
      avgEmployeesFormatted: fmtNum(avgEmp),
      avgShortageFormatted: fmtNum(avgSh),
      growthLabel: hasGrowth ? fmtSignedPct(growthNum) : '基准',
      growthClass: !hasGrowth ? 'gp-text-muted' : growthNum >= 0 ? 'gp-text-emerald' : 'gp-text-rose',
      netLabel: fmtSignedNum(net),
      netClass: net > 0 ? 'gp-text-emerald' : net < 0 ? 'gp-text-rose' : 'gp-text-muted',
    };
  });

  // Quarterly dual-axis chart (left: recruited green + resigned red bars; right: avgShortage amber line)
  const rawQuarters = Array.isArray(data.quarterlyData) ? data.quarterlyData : [];
  const recentQuarters = rawQuarters.length > 8 ? rawQuarters.slice(rawQuarters.length - 8) : rawQuarters;
  const quarterUri =
    recentQuarters.length > 0
      ? callChart('buildDualAxisChart', {
          categories: recentQuarters.map((q) => {
            const yr = String(q.year || '').slice(-2);
            const qLabel = String(q.quarter || q.label || '');
            return yr && qLabel.indexOf(yr) === -1 ? `${yr}${qLabel}` : qLabel;
          }),
          leftSeries: [
            {
              name: '新招人数',
              color: '#10B981',
              type: 'bar',
              data: recentQuarters.map((q) => Number(pickDef(q.recruited, q.newHires, 0)) || 0),
            },
            {
              name: '流失人数',
              color: '#EF4444',
              type: 'bar',
              data: recentQuarters.map((q) => Number(pickDef(q.resigned, q.attrition, 0)) || 0),
            },
          ],
          rightSeries: [
            {
              name: '平均缺工',
              color: '#F59E0B',
              type: 'line',
              data: recentQuarters.map((q) => Number(pickDef(q.avgShortage, q.shortage, 0)) || 0),
            },
          ],
          height: 245,
          leftUnit: '招/流(人)',
          rightUnit: '缺工(人)',
        })
      : '';

  const qp = data.quarterlyPeaks || {};
  const quarterlyPeaks =
    qp.peakRecruit || qp.peakResign || qp.peakShortage
      ? {
          peakRecruitLabel: qp.peakRecruit ? qp.peakRecruit.label : '—',
          peakRecruitVal: qp.peakRecruit ? `${fmtNum(qp.peakRecruit.value)}人` : '',
          peakResignLabel: qp.peakResign ? qp.peakResign.label : '—',
          peakResignVal: qp.peakResign ? `${fmtNum(qp.peakResign.value)}人` : '',
          peakShortageLabel: qp.peakShortage ? qp.peakShortage.label : '—',
          peakShortageVal: qp.peakShortage ? `${fmtNum(qp.peakShortage.value)}人` : '',
        }
      : null;

  // Seasonal chart & 3 structured insight cards
  const rawSeasonal = Array.isArray(data.seasonalData) ? data.seasonalData : [];
  const seasonalUri =
    rawSeasonal.length > 0
      ? callChart('buildGroupedBarChart', {
          categories: rawSeasonal.map((s) => (typeof s.month === 'number' ? `${s.month}月` : String(s.label || s.month || ''))),
          series: [
            {
              name: '月均新招',
              color: '#10B981',
              data: rawSeasonal.map((s) => Math.round(Number(pickDef(s.avgRecruited, s.recruited, 0)) || 0)),
            },
            {
              name: '月均流失',
              color: '#F43F5E',
              data: rawSeasonal.map((s) => Math.round(Number(pickDef(s.avgResigned, s.resigned, 0)) || 0)),
            },
          ],
          height: 230,
          yUnit: '人',
        })
      : '';

  const si = data.seasonalInsights || null;
  const seasonalInsights = si
    ? {
        goldenMonth: (si.goldenPeriod && si.goldenPeriod.label) || '',
        goldenDesc: (si.goldenPeriod && si.goldenPeriod.description) || '',
        riskMonth: (si.riskPeriod && si.riskPeriod.label) || '',
        riskDesc: (si.riskPeriod && si.riskPeriod.description) || '',
        advice: si.advice || '',
      }
    : null;

  return {
    points: recentPoints,
    selectedPointIdx: safeHi,
    activePoint,
    lineUri,
    ytd,
    yearRows,
    quarterUri,
    quarterlyPeaks,
    seasonalUri,
    seasonalInsights,
    hasData: Boolean(lineUri || yearRows.length || quarterUri || seasonalUri),
  };
}

/* ==================== 方案 A：三档体量阶梯卡片拆分（地域 / 行业共用） ==================== */
function sliceTier3(tier3All, showAll, unitLabel) {
  const list = Array.isArray(tier3All) ? tier3All : [];
  const expanded = Boolean(showAll);
  if (list.length <= 9) {
    return {
      tier3Visible: list,
      tier3RemainCount: 0,
      tier3ShowMoreTile: false,
      tier3MoreSub: '',
      tier3CanCollapse: false,
    };
  }
  if (expanded) {
    return {
      tier3Visible: list,
      tier3RemainCount: 0,
      tier3ShowMoreTile: false,
      tier3MoreSub: '',
      tier3CanCollapse: true,
    };
  }
  const hidden = list.slice(8);
  const remain = hidden.length;
  const alertCount = hidden.filter((item) => item.riskLevel !== 'calm').length;
  return {
    tier3Visible: list.slice(0, 8),
    tier3RemainCount: remain,
    tier3ShowMoreTile: true,
    tier3MoreSub: alertCount > 0 ? `余${remain}${unitLabel}·${alertCount}预警` : `其他${remain}${unitLabel}`,
    tier3CanCollapse: false,
  };
}

function buildTieredTiles(sortedRows, opts) {
  const list = Array.isArray(sortedRows) ? sortedRows : [];
  const ratePrefixFull = opts.ratePrefixFull;
  const ratePrefixShort = opts.ratePrefixShort;
  const rateLabelKey = opts.rateLabelKey;
  const unitLabel = opts.unitLabel;
  const showAll = Boolean(opts.showAll);

  if (list.length === 0) {
    return {
      tier1: null,
      tier2: [],
      tier3All: [],
      tier3Visible: [],
      tier3RemainCount: 0,
      tier3ShowMoreTile: false,
      tier3MoreSub: '',
      tier3CanCollapse: false,
    };
  }

  const first = list[0];
  const tier1 = {
    name: first.name,
    employeesFormatted: first.employeesFormatted,
    companyCount: first.companyCount,
    riskLevel: first.riskLevel,
    tierClass:
      first.riskLevel === 'danger'
        ? 'risk-tier-danger'
        : first.riskLevel === 'warn'
          ? 'risk-tier-warn'
          : '',
    metaText: `${ratePrefixFull}${first[rateLabelKey]} · ${first.companyCount}企`,
  };

  const tier2 = list.slice(1, 3).map((item, idx) => {
    const blueClass = idx === 0 ? 'risk-tier2-blue1' : 'risk-tier2-blue2';
    const tierClass =
      item.riskLevel === 'danger'
        ? 'risk-tier-danger'
        : item.riskLevel === 'warn'
          ? 'risk-tier-warn'
          : blueClass;
    return {
      name: item.name,
      employeesFormatted: item.employeesFormatted,
      companyCount: item.companyCount,
      riskLevel: item.riskLevel,
      blueClass,
      tierClass,
      metaText: `${ratePrefixFull}${item[rateLabelKey]} · ${item.companyCount}企`,
    };
  });

  const tier3All = list.slice(3).map((item) => {
    const isAlert = item.riskLevel !== 'calm';
    const tierClass =
      item.riskLevel === 'danger'
        ? 'risk-tier3-danger'
        : item.riskLevel === 'warn'
          ? 'risk-tier3-warn'
          : 'risk-tier3-calm';
    return {
      name: item.name,
      employeesFormatted: item.employeesFormatted,
      companyCount: item.companyCount,
      riskLevel: item.riskLevel,
      tierClass,
      metaText: isAlert
        ? `${ratePrefixShort}${item[rateLabelKey]} · ${item.companyCount}企`
        : `${item[rateLabelKey]} · ${item.companyCount}企`,
    };
  });

  const sliced = sliceTier3(tier3All, showAll, unitLabel);
  return Object.assign({ tier1, tier2, tier3All }, sliced);
}

/* ==================== 维度 3：地域分布适配 ==================== */
function sortGeoRows(rows, sortBy) {
  const list = (rows || []).slice();
  if (sortBy === 'shortage') {
    list.sort((a, b) => b.shortageCount - a.shortageCount || b.totalEmployees - a.totalEmployees);
  } else if (sortBy === 'companies') {
    list.sort((a, b) => b.companyCount - a.companyCount || b.totalEmployees - a.totalEmployees);
  } else {
    list.sort((a, b) => b.totalEmployees - a.totalEmployees || b.companyCount - a.companyCount);
  }
  return list;
}

function buildGeoRankChartUri(rows, rankMetric) {
  const clean = (rows || []).filter((r) => r.name !== '其他' && r.name !== '其他乡镇' && r.name !== '未知');
  const list = (clean.length > 0 ? clean : rows || []).slice();
  if (list.length === 0) return '';

  let color = '#1E3A8A';
  let unit = '人';
  if (rankMetric === 'shortageRate') {
    list.sort((a, b) => b.shortageRate - a.shortageRate);
    color = '#E11D48';
    unit = '%';
  } else if (rankMetric === 'turnoverRate') {
    list.sort((a, b) => b.turnoverRate - a.turnoverRate);
    color = '#D97706';
    unit = '%';
  } else {
    list.sort((a, b) => b.totalEmployees - a.totalEmployees);
    color = '#1E3A8A';
    unit = '人';
  }

  const top10 = list.slice(0, 10);
  return callChart('buildHorizontalBarChart', {
    items: top10.map((t) => {
      const val =
        rankMetric === 'shortageRate'
          ? Number(t.shortageRate.toFixed(1))
          : rankMetric === 'turnoverRate'
            ? Number(t.turnoverRate.toFixed(1))
            : t.totalEmployees;
      return {
        label: shortLabel(t.name, 7),
        value: val,
        color,
      };
    }),
    color,
    unit,
  });
}

function buildGeoView(payload, sortBy, rankMetric, showAllTiles) {
  const data = payload || {};
  const rawTowns = Array.isArray(data.townStats) ? data.townStats : [];
  const rawSum = data.summary || {};

  const rows = rawTowns.map((t) => {
    const emp = Number(pickDef(t.totalEmployees, t.employees, 0)) || 0;
    const sh = Number(pickDef(t.shortageCount, t.shortage, 0)) || 0;
    const comp = Number(pickDef(t.companyCount, t.companies, 0)) || 0;
    const shRate =
      t.shortageRate !== undefined && t.shortageRate !== null
        ? Number(t.shortageRate)
        : emp > 0
          ? (sh / emp) * 100
          : 0;
    const turnRate = Number(t.turnoverRate) || 0;

    // 地域缺工率三档预警：>15% danger / >=5% warn / <5% calm
    let riskLevel = 'calm';
    if (shRate > 15) riskLevel = 'danger';
    else if (shRate >= 5) riskLevel = 'warn';

    return {
      name: String(t.name || '未命名乡镇'),
      companyCount: comp,
      totalEmployees: emp,
      employeesFormatted: fmtNum(emp),
      shortageCount: sh,
      shortageFormatted: fmtNum(sh),
      hasShortage: sh > 0,
      shortageRate: shRate,
      shortageRateLabel: fmtPct(shRate, 1),
      turnoverRate: turnRate,
      turnoverRateLabel: fmtPct(turnRate, 1),
      riskLevel,
    };
  });

  const totalEmployees =
    rawSum.totalEmployees !== undefined
      ? Number(rawSum.totalEmployees) || 0
      : rows.reduce((s, r) => s + r.totalEmployees, 0);
  const totalShortage =
    rawSum.totalShortage !== undefined
      ? Number(rawSum.totalShortage) || 0
      : rows.reduce((s, r) => s + r.shortageCount, 0);

  const byShortage = sortGeoRows(rows, 'shortage');
  const byCompanies = sortGeoRows(rows, 'companies');
  const byEmployees = sortGeoRows(rows, 'employees');

  const maxShortageTown = rawSum.maxShortageTown || byShortage[0] || null;
  const maxCompanyTown = rawSum.maxCompanyTown || byCompanies[0] || null;

  // 三档体量阶梯卡片（当存在真实乡镇时排除“其他/未知”兜底项）
  const realTowns = byEmployees.filter((r) => r.name !== '其他' && r.name !== '其他乡镇' && r.name !== '未知');
  const tiered = buildTieredTiles(realTowns.length > 0 ? realTowns : byEmployees, {
    ratePrefixFull: '缺工率 ',
    ratePrefixShort: '缺',
    rateLabelKey: 'shortageRateLabel',
    unitLabel: '镇',
    showAll: showAllTiles,
  });

  return Object.assign(
    {
      summary: {
        totalTowns: Number(rawSum.totalTowns) || rows.length,
        totalEmployeesFormatted: fmtNum(totalEmployees),
        totalShortageFormatted: fmtNum(totalShortage),
        maxShortageName: (maxShortageTown && maxShortageTown.name) || '—',
        maxShortageSub: maxShortageTown
          ? `${fmtNum(pickDef(maxShortageTown.shortageCount, maxShortageTown.shortage, 0))} 人缺口`
          : '—',
        maxCompanyName: (maxCompanyTown && maxCompanyTown.name) || '—',
        maxCompanySub: maxCompanyTown
          ? `${fmtNum(pickDef(maxCompanyTown.companyCount, maxCompanyTown.companies, 0))} 家企业`
          : '—',
      },
      rankChartUri: buildGeoRankChartUri(rows, rankMetric || 'employees'),
      allRows: rows,
      tableRows: sortGeoRows(rows, sortBy || 'employees'),
      hasData: rows.length > 0,
    },
    tiered
  );
}

/* ==================== 维度 4：行业洞察适配 ==================== */
function buildIndRankChartUri(rows, rankMetric) {
  const list = (rows || []).slice();
  if (list.length === 0) return '';

  let color = '#1E3A8A';
  let unit = '人';
  if (rankMetric === 'shortageRate') {
    list.sort((a, b) => b.shortageRate - a.shortageRate);
    color = '#E11D48';
    unit = '%';
  } else if (rankMetric === 'turnoverRate') {
    list.sort((a, b) => b.turnoverRate - a.turnoverRate);
    color = '#D97706';
    unit = '%';
  } else if (rankMetric === 'companies') {
    list.sort((a, b) => b.companyCount - a.companyCount);
    color = '#059669';
    unit = '家';
  } else {
    list.sort((a, b) => b.totalEmployees - a.totalEmployees);
    color = '#1E3A8A';
    unit = '人';
  }

  return callChart('buildHorizontalBarChart', {
    items: list.slice(0, 10).map((ind) => {
      const val =
        rankMetric === 'shortageRate'
          ? Number(ind.shortageRate.toFixed(1))
          : rankMetric === 'turnoverRate'
            ? Number(ind.turnoverRate.toFixed(1))
            : rankMetric === 'companies'
              ? ind.companyCount
              : ind.totalEmployees;
      return {
        label: shortLabel(ind.name, 8),
        value: val,
        color,
      };
    }),
    color,
    unit,
  });
}

function buildIndRadarUri(allRows, selectedNames) {
  const selected = (selectedNames || [])
    .map((n) => (allRows || []).find((r) => r.name === n))
    .filter(Boolean);
  if (selected.length === 0) return '';

  const maxEmp = Math.max(...selected.map((r) => r.totalEmployees), 1);
  const maxComp = Math.max(...selected.map((r) => r.companyCount), 1);
  const maxSh = Math.max(...selected.map((r) => r.shortageCount), 1);
  const maxUrgency = Math.max(...selected.map((r) => r.shortageRate), 0.1);
  const maxTurn = Math.max(...selected.map((r) => r.turnoverRate), 0.1);
  const maxAvgSize = Math.max(...selected.map((r) => r.avgCompanySize), 1);

  return callChart('buildRadarChart', {
    indicators: [
      { name: '用工规模', max: 100 },
      { name: '企业数量', max: 100 },
      { name: '缺工人数', max: 100 },
      { name: '紧缺度', max: 100 },
      { name: '流失率', max: 100 },
      { name: '企均规模', max: 100 },
    ],
    series: selected.map((ind, idx) => ({
      name: shortLabel(ind.name, 7),
      color: SERIES_COLORS[idx % SERIES_COLORS.length],
      values: [
        Math.round((ind.totalEmployees / maxEmp) * 100),
        Math.round((ind.companyCount / maxComp) * 100),
        Math.round((ind.shortageCount / maxSh) * 100),
        Math.round((ind.shortageRate / maxUrgency) * 100),
        Math.round((ind.turnoverRate / maxTurn) * 100),
        Math.round((ind.avgCompanySize / maxAvgSize) * 100),
      ],
    })),
    height: 280,
  });
}

function buildIndustryView(payload, rankMetric, pickedRadarNames, showAllTiles) {
  const data = payload || {};
  const rawList = Array.isArray(data.industryStats) ? data.industryStats : [];
  const rawSum = data.summary || {};

  const rows = rawList.map((ind) => {
    const emp = Number(pickDef(ind.totalEmployees, ind.employees, 0)) || 0;
    const sh = Number(pickDef(ind.shortageCount, ind.shortage, 0)) || 0;
    const comp = Number(pickDef(ind.companyCount, ind.companies, 0)) || 0;
    const rec = Number(pickDef(ind.totalRecruited, ind.recruited, ind.plannedRecruitment, 0)) || 0;
    const shRate = Number(ind.shortageRate) || (emp > 0 ? (sh / emp) * 100 : 0);
    const turnRate = Number(ind.turnoverRate) || 0;
    const avgCompanySize =
      Number(pickDef(ind.avgCompanySize, ind.avgEmployeesPerCompany)) || (comp > 0 ? Math.round(emp / comp) : 0);

    // 行业流失率三档预警：>10% danger / >=5% warn / <5% calm
    let riskLevel = 'calm';
    if (turnRate > 10) riskLevel = 'danger';
    else if (turnRate >= 5) riskLevel = 'warn';

    return {
      name: String(ind.name || '未分类行业'),
      policyTag: ind.policyTag || '',
      companyCount: comp,
      totalEmployees: emp,
      employeesFormatted: fmtNum(emp),
      shortageCount: sh,
      shortageFormatted: fmtNum(sh),
      totalRecruited: rec,
      avgCompanySize,
      shortageRate: shRate,
      shortageRateLabel: fmtPct(shRate, 1),
      turnoverRate: turnRate,
      turnoverRateLabel: fmtPct(turnRate, 1),
      hasShortage: sh > 0,
      riskLevel,
    };
  });

  const sortedByEmp = rows
    .slice()
    .sort((a, b) => b.totalEmployees - a.totalEmployees || b.companyCount - a.companyCount);
  const byShortageRate = rows.slice().sort((a, b) => b.shortageRate - a.shortageRate);
  const byTurnoverRate = rows.slice().sort((a, b) => b.turnoverRate - a.turnoverRate);

  const totalEmployees =
    rawSum.totalEmployees !== undefined
      ? Number(rawSum.totalEmployees) || 0
      : rows.reduce((s, r) => s + r.totalEmployees, 0);
  const totalShortage =
    rawSum.totalShortage !== undefined
      ? Number(rawSum.totalShortage) || 0
      : rows.reduce((s, r) => s + r.shortageCount, 0);

  const highestShortage = rawSum.highestShortage || byShortageRate[0] || null;
  const highestTurnover = rawSum.highestTurnover || byTurnoverRate[0] || null;

  const tiered = buildTieredTiles(sortedByEmp, {
    ratePrefixFull: '流失率 ',
    ratePrefixShort: '流',
    rateLabelKey: 'turnoverRateLabel',
    unitLabel: '类',
    showAll: showAllTiles,
  });

  const validRadarNames =
    Array.isArray(pickedRadarNames) && pickedRadarNames.length > 0
      ? pickedRadarNames.filter((n) => rows.some((r) => r.name === n))
      : sortedByEmp.slice(0, 3).map((r) => r.name);
  const radarSelectedSet = new Set(validRadarNames);
  const radarCandidates = sortedByEmp.map((r) => ({
    name: r.name,
    selected: radarSelectedSet.has(r.name),
  }));

  return Object.assign(
    {
      summary: {
        totalIndustries: Number(rawSum.totalIndustries) || rows.length,
        totalEmployeesFormatted: fmtNum(totalEmployees),
        totalShortageFormatted: fmtNum(totalShortage),
        highestShortageName: (highestShortage && highestShortage.name) || '—',
        highestShortageRate: highestShortage ? fmtPct(highestShortage.shortageRate, 1) : '—',
        highestShortageTag: (highestShortage && highestShortage.policyTag) || '',
        highestTurnoverName: (highestTurnover && highestTurnover.name) || '—',
        highestTurnoverRate: highestTurnover ? fmtPct(highestTurnover.turnoverRate, 1) : '—',
        highestTurnoverTag: (highestTurnover && highestTurnover.policyTag) || '',
      },
      rankChartUri: buildIndRankChartUri(sortedByEmp, rankMetric || 'employees'),
      radarSelected: validRadarNames,
      radarCandidates,
      radarUri: buildIndRadarUri(sortedByEmp, validRadarNames),
      allRows: sortedByEmp,
      tableRows: sortedByEmp,
      hasData: rows.length > 0,
    },
    tiered
  );
}

/* ==================== 维度 5：人才需求适配 ==================== */
function buildTalentView(payload) {
  const data = payload || {};
  const totals = data.totals || {};

  const shortage = Number(totals.shortage) || 0;
  const general = Number(totals.general) || 0;
  const tech = Number(totals.tech) || 0;
  const mgmt = Number(totals.mgmt) || 0;
  const planned = Number(totals.planned) || 0;

  const totalJobShortage = general + tech + mgmt || shortage || 1;
  const generalPct = fmtPct((general / totalJobShortage) * 100, 1);
  const techPct = fmtPct((tech / totalJobShortage) * 100, 1);
  const mgmtPct = fmtPct((mgmt / totalJobShortage) * 100, 1);

  const rawPie =
    Array.isArray(data.pieData) && data.pieData.length > 0
      ? data.pieData
      : [
          { name: '普工/操作工', value: general, color: TALENT_COLORS.general },
          { name: '技能人才（技工）', value: tech, color: TALENT_COLORS.tech },
          { name: '管理/销售岗位', value: mgmt, color: TALENT_COLORS.mgmt },
        ];

  const pieSlices = rawPie
    .map((s, idx) => ({
      name: String(s.name || ''),
      value: Number(s.value) || 0,
      color: s.color || [TALENT_COLORS.general, TALENT_COLORS.tech, TALENT_COLORS.mgmt][idx % 3],
    }))
    .filter((s) => s.value > 0);

  const donutUri =
    pieSlices.length > 0
      ? callChart('buildDonutChart', {
          slices: pieSlices,
          centerTitle: '急缺合计',
          centerValue: `${fmtNum(shortage || general + tech + mgmt)}人`,
          height: 270,
        })
      : '';

  // TOP 8 shortage industries — Horizontal Stacked Bar Chart (no name truncation!)
  const topShortage = Array.isArray(data.topShortageIndustries)
    ? data.topShortageIndustries.slice(0, 8)
    : [];
  const stackUri =
    topShortage.length > 0
      ? callChart('buildHorizontalStackedBarChart', {
          categories: topShortage.map((it) => String(it.name || '')),
          series: [
            { name: '普工', color: TALENT_COLORS.general, data: topShortage.map((it) => Number(it.general) || 0) },
            { name: '技工', color: TALENT_COLORS.tech, data: topShortage.map((it) => Number(it.tech) || 0) },
            { name: '管理销售', color: TALENT_COLORS.mgmt, data: topShortage.map((it) => Number(it.mgmt) || 0) },
          ],
          unit: '人',
        })
      : '';

  // Salary grouped bar + low-sample / empty notice
  const rawSalary = Array.isArray(data.salaryByIndustry) ? data.salaryByIndustry : [];
  const salaryIndustryCount = rawSalary.length;
  const salarySampleCount = Number(data.salarySampleCount) || 0;
  const salarySlice = rawSalary.slice(0, 6);
  const salaryUri =
    salarySlice.length > 0
      ? callChart('buildGroupedBarChart', {
          categories: salarySlice.map((it) => shortLabel(it.name, 5)),
          series: [
            {
              name: '普工月薪',
              color: '#3B82F6',
              data: salarySlice.map((it) =>
                Math.round(Number(pickDef(it.generalAvg, it.general, it.salaryGeneral, 0)) || 0)
              ),
            },
            {
              name: '技工月薪',
              color: '#0EA5E9',
              data: salarySlice.map((it) =>
                Math.round(Number(pickDef(it.techAvg, it.tech, it.salaryTech, 0)) || 0)
              ),
            },
            {
              name: '管理月薪',
              color: '#F59E0B',
              data: salarySlice.map((it) =>
                Math.round(Number(pickDef(it.mgmtAvg, it.mgmt, it.salaryMgmt, 0)) || 0)
              ),
            },
          ],
          height: 250,
          yUnit: '元',
        })
      : '';

  // Planned recruitment horizontal bar
  const rawPlanned = Array.isArray(data.plannedByIndustry) ? data.plannedByIndustry.slice(0, 8) : [];
  const plannedUri =
    rawPlanned.length > 0
      ? callChart('buildHorizontalBarChart', {
          items: rawPlanned.map((it) => {
            const val = Number(pickDef(it.plannedRecruitment, it.planned, it.value, 0)) || 0;
            return {
              label: shortLabel(it.name, 8),
              value: val,
              color: '#F59E0B',
            };
          }),
          color: '#F59E0B',
          unit: '人',
        })
      : '';

  // Industry talent & salary detail table (click row -> Industry Detail Sheet!)
  const rawTable = Array.isArray(data.industryTable) ? data.industryTable : [];
  const industryTableRows = rawTable.map((row) => {
    const shTotal = Number(row.shortageTotal) || 0;
    const plan = Number(row.plannedRecruitment) || 0;
    const techShare = Number(row.techSharePct) || 0;
    const gSal = Math.round(Number(row.salaryGeneral) || 0);
    const tSal = Math.round(Number(row.salaryTech) || 0);
    return {
      name: String(row.name || ''),
      policyTag: row.policyTag || '',
      shortageFormatted: fmtNum(shTotal),
      hasShortage: shTotal > 0,
      techShareLabel: shTotal > 0 ? `${techShare.toFixed(1)}%` : '—',
      plannedFormatted: fmtNum(plan),
      salaryBrief:
        tSal > 0
          ? `技¥${fmtNum(tSal)}`
          : gSal > 0
            ? `普¥${fmtNum(gSal)}`
            : '—',
    };
  });

  const fmtAvgSalary = (v) => {
    const n = Math.round(Number(v) || 0);
    return n > 0 ? `¥${fmtNum(n)}` : '—';
  };

  return {
    kpis: {
      shortageFormatted: fmtNum(shortage),
      generalFormatted: fmtNum(general),
      generalPct,
      techFormatted: fmtNum(tech),
      techPct,
      mgmtFormatted: fmtNum(mgmt),
      mgmtPct,
      plannedFormatted: fmtNum(planned),
      generalSalaryLabel: fmtAvgSalary(totals.generalSalaryAvg),
      techSalaryLabel: fmtAvgSalary(totals.techSalaryAvg),
      mgmtSalaryLabel: fmtAvgSalary(totals.mgmtSalaryAvg),
    },
    donutUri,
    stackUri,
    salaryUri,
    salaryIndustryCount,
    salarySampleCount,
    lowSalarySampleTip: salaryIndustryCount > 0 && salaryIndustryCount < 3,
    plannedUri,
    industryTableRows,
    hasData: Boolean(donutUri || stackUri || salaryUri || plannedUri || shortage > 0 || planned > 0 || industryTableRows.length > 0),
  };
}

/* ==================== 维度 6：横向对比适配 ==================== */
function buildBattleCard(title, rows, valueGetter, formatter, opts) {
  const o = opts || {};
  const vals = rows.map((r) => Number(valueGetter(r)) || 0);
  const maxAbs = Math.max(...vals.map((v) => Math.abs(v)), 1);
  return {
    title,
    items: rows.map((r, idx) => {
      const v = vals[idx];
      const pct = v === 0 ? 0 : Math.max(8, Math.min(100, Math.round((Math.abs(v) / maxAbs) * 100)));
      let barBg = r.color;
      let valClass = '';
      if (o.growthColor) {
        barBg = v >= 0 ? '#10B981' : '#EF4444';
        valClass = v >= 0 ? 'gp-text-emerald' : 'gp-text-rose';
      }
      return {
        name: r.name,
        valLabel: formatter(v),
        pct,
        barBg,
        valClass,
      };
    }),
  };
}

function buildComparisonView(payload, searchKeyword, poolExpanded) {
  const data = payload || {};
  const mode = data.mode === 'town' ? 'town' : 'industry';
  const allIndustries = Array.isArray(data.allIndustries) ? data.allIndustries : [];
  const allTowns = Array.isArray(data.allTowns) ? data.allTowns : [];
  const selectedItems = Array.isArray(data.selectedItems) ? data.selectedItems : [];
  const rawResults = Array.isArray(data.results) ? data.results : [];

  const poolNames = mode === 'town' ? allTowns : allIndustries;
  const kw = String(searchKeyword || '').trim().toLowerCase();
  const filteredNames = kw ? poolNames.filter((n) => String(n).toLowerCase().indexOf(kw) !== -1) : poolNames;
  const selectedSet = new Set(selectedItems);
  const fullPills = filteredNames.map((name) => ({
    name,
    selected: selectedSet.has(name),
  }));

  const needFold = !kw && fullPills.length > 10;
  const visiblePills = needFold && !poolExpanded ? fullPills.slice(0, 10) : fullPills;

  const tableRows = rawResults.map((r, idx) => {
    const emp = Number(pickDef(r.totalEmployees, r.employees, 0)) || 0;
    const comp = Number(pickDef(r.companyCount, r.companies, 0)) || 0;
    const sh = Number(pickDef(r.shortageCount, r.shortage, 0)) || 0;
    const shRate = Number(r.shortageRate) || (emp > 0 ? (sh / emp) * 100 : 0);
    const turnRate = Number(r.turnoverRate) || 0;
    const growth = Number(pickDef(r.annualGrowthRate, r.yearGrowthRate, 0)) || 0;
    const rec = Number(pickDef(r.totalRecruited, 0)) || 0;
    const res = Number(pickDef(r.totalResigned, 0)) || 0;
    const net = r.netGrowth !== undefined && r.netGrowth !== null ? Number(r.netGrowth) : rec - res;

    return {
      name: String(r.name || ''),
      color: SERIES_COLORS[idx % SERIES_COLORS.length],
      companyCount: comp,
      totalEmployees: emp,
      employeesFormatted: fmtNum(emp),
      shortageFormatted: fmtNum(sh),
      shortageRateLabel: fmtPct(shRate, 1),
      turnoverRateLabel: fmtPct(turnRate, 1),
      annualGrowthRate: growth,
      growthLabel: fmtSignedPct(growth),
      growthClass: growth >= 0 ? 'gp-text-emerald' : 'gp-text-rose',
      totalRecruited: rec,
      recruitedFormatted: fmtNum(rec),
      totalResigned: res,
      resignedFormatted: fmtNum(res),
      netGrowth: net,
      netLabel: fmtSignedNum(net),
      netClass: net >= 0 ? 'gp-text-emerald' : 'gp-text-rose',
    };
  });

  // 4 visual battle cards (Scale / Growth / Recruited / Resigned)
  const battleCards =
    tableRows.length > 0
      ? [
          buildBattleCard('用工规模对比', tableRows, (r) => r.totalEmployees, (v) => `${fmtNum(v)}人`),
          buildBattleCard('年度增长率对比', tableRows, (r) => r.annualGrowthRate, (v) => fmtSignedPct(v), {
            growthColor: true,
          }),
          buildBattleCard('全年新招对比', tableRows, (r) => r.totalRecruited, (v) => `${fmtNum(v)}人`),
          buildBattleCard('全年流失对比', tableRows, (r) => r.totalResigned, (v) => `${fmtNum(v)}人`),
        ]
      : [];

  // Monthly line chart across compared items
  const monthOrder = [];
  const monthSeen = new Set();
  rawResults.forEach((r) => {
    const ms = Array.isArray(r.monthlySeries) ? r.monthlySeries : [];
    ms.forEach((pt) => {
      const key = String(pt.month || pt.monthLabel || '');
      if (key && !monthSeen.has(key)) {
        monthSeen.add(key);
        monthOrder.push(key);
      }
    });
  });
  monthOrder.sort();
  const recentMonths = monthOrder.length > 12 ? monthOrder.slice(monthOrder.length - 12) : monthOrder;

  const lineSeries = rawResults.map((r, idx) => {
    const ms = Array.isArray(r.monthlySeries) ? r.monthlySeries : [];
    const map = {};
    ms.forEach((pt) => {
      const key = String(pt.month || pt.monthLabel || '');
      if (key) {
        map[key] = Number(pickDef(pt.employees, pt.total, pt.totalEmployees, 0)) || 0;
      }
    });
    return {
      name: shortLabel(r.name, 7),
      color: SERIES_COLORS[idx % SERIES_COLORS.length],
      data: recentMonths.map((m) => (map[m] !== undefined ? map[m] : null)),
    };
  });

  const lineCategories = recentMonths.map((m) => {
    const match = m.match(/^(\d{4})-(\d{1,2})/);
    return match ? `${Number(match[2])}月` : m;
  });

  const lineUri =
    lineCategories.length > 0 && lineSeries.length > 0
      ? callChart('buildLineChart', {
          categories: lineCategories,
          series: lineSeries,
          height: 240,
          yUnit: '人',
          balancedAxis: true,
        })
      : '';

  const radarSeries = rawResults
    .filter((r) => Array.isArray(r.radarScores) && r.radarScores.length >= 5)
    .map((r, idx) => ({
      name: shortLabel(r.name, 7),
      color: SERIES_COLORS[idx % SERIES_COLORS.length],
      values: r.radarScores.slice(0, 5).map((v) => Math.max(0, Math.min(100, Number(v) || 0))),
    }));

  const radarUri =
    radarSeries.length > 0
      ? callChart('buildRadarChart', {
          indicators: [
            { name: '规模承载', max: 100 },
            { name: '企业集聚', max: 100 },
            { name: '招工活跃', max: 100 },
            { name: '队伍稳定', max: 100 },
            { name: '供需均衡', max: 100 },
          ],
          series: radarSeries,
          height: 270,
        })
      : '';

  return {
    mode,
    allIndustries,
    allTowns,
    totalPoolCount: poolNames.length,
    selectedItems,
    visiblePills,
    needFold,
    battleCards,
    tableRows,
    lineUri,
    radarUri,
    hasData: tableRows.length > 0,
  };
}

/* ==================== 半屏详情抽屉适配（乡镇 / 行业：双轴图 + 增长率 + 流失） ==================== */
function buildDetailSheetView(type, name, rawDetail) {
  const d = rawDetail || {};
  const rawTrend = Array.isArray(d.monthlyTrend)
    ? d.monthlyTrend
    : Array.isArray(d.monthlySeries)
      ? d.monthlySeries
      : [];
  const latestTrend = rawTrend.length > 0 ? rawTrend[rawTrend.length - 1] : null;

  const emp =
    Number(
      pickDef(
        d.avgMonthlyEmployees,
        d.totalEmployees,
        d.avgEmployees,
        d.employees,
        latestTrend && latestTrend.employees,
        0
      )
    ) || 0;
  const compCount = Number(pickDef(d.companyCount, d.companies, 0)) || 0;
  const growth = Number(pickDef(d.annualGrowthRate, d.yearGrowthRate, 0)) || 0;
  const rec = Number(pickDef(d.totalRecruited, d.recruited, 0)) || 0;
  const res = Number(pickDef(d.totalResigned, d.resigned, 0)) || 0;

  const trendSlice = rawTrend.length > 12 ? rawTrend.slice(rawTrend.length - 12) : rawTrend;
  let lastValidTrendIdx = trendSlice.length - 1;
  for (let i = trendSlice.length - 1; i >= 0; i -= 1) {
    const pt = trendSlice[i];
    if (pt && Number(pickDef(pt.employees, pt.total, 0)) > 0) {
      lastValidTrendIdx = i;
      break;
    }
  }
  const trendUri =
    trendSlice.length > 0
      ? callChart('buildDualAxisChart', {
          categories: trendSlice.map((pt) => {
            if (pt.monthLabel) return String(pt.monthLabel).replace(/^\d{4}年/, '');
            const m = String(pt.month || '').match(/^\d{4}-(\d{1,2})/);
            return m ? `${Number(m[1])}月` : String(pt.month || '');
          }),
          leftSeries: [
            {
              name: '在岗人数',
              color: type === 'town' ? '#059669' : '#2563EB',
              type: 'bar',
              data: trendSlice.map((pt) => Number(pickDef(pt.employees, pt.total, 0)) || 0),
            },
          ],
          rightSeries: [
            {
              name: '当月新招',
              color: type === 'town' ? '#2563EB' : '#10B981',
              type: 'line',
              data: trendSlice.map((pt) => Number(pickDef(pt.recruited, 0)) || 0),
            },
            {
              name: '当月流失',
              color: '#EF4444',
              type: 'line',
              data: trendSlice.map((pt) => Number(pickDef(pt.resigned, 0)) || 0),
            },
          ],
          height: 230,
          leftUnit: '在岗(人)',
          rightUnit: '招/流(人)',
          integerTicks: true,
          smooth: true,
          hideNonHighlightDots: true,
          highlightIndex: lastValidTrendIdx >= 0 ? lastValidTrendIdx : undefined,
        })
      : '';

  const rawBreakdown =
    type === 'town'
      ? (Array.isArray(d.industryDistribution)
          ? d.industryDistribution
          : Array.isArray(d.industries)
            ? d.industries
            : [])
      : (Array.isArray(d.townDistribution)
          ? d.townDistribution
          : Array.isArray(d.towns)
            ? d.towns
            : []);

  const readBreakVal = (it) =>
    Number(it ? pickDef(it.avgEmployees, it.employees, it.value, it.count, 0) : 0) || 0;
  const totalBreakVal = rawBreakdown.reduce((s, it) => s + readBreakVal(it), 0) || 1;
  const maxBreakVal = Math.max(...rawBreakdown.map(readBreakVal), 1);

  const breakdownRows = rawBreakdown.slice(0, 6).map((it) => {
    const val = readBreakVal(it);
    const pct =
      it && it.percentage !== undefined && it.percentage !== null
        ? Number(it.percentage)
        : (val / totalBreakVal) * 100;
    return {
      name: String((it && (it.industry || it.town || it.name)) || '其他'),
      valueFormatted: fmtNum(val),
      pctLabel: fmtPct(pct, 1),
      barPct: val > 0 ? Math.max(8, Math.min(100, Math.round((val / maxBreakVal) * 100))) : 0,
    };
  });

  const rawCompanies = Array.isArray(d.topCompanies)
    ? d.topCompanies
    : Array.isArray(d.companiesList)
      ? d.companiesList
      : Array.isArray(d.enterprises)
        ? d.enterprises
        : [];

  const topCompanies = rawCompanies.slice(0, 8).map((c) => ({
    companyId: String(c.companyId || c.id || ''),
    name: String(c.name || c.companyName || '未命名企业'),
    employeesFormatted: fmtNum(pickDef(c.avgEmployees, c.employees, c.employeesTotal, 0)),
    recruitedFormatted: fmtNum(pickDef(c.totalRecruited, c.recruited, 0)),
    resignedFormatted: fmtNum(pickDef(c.totalResigned, c.resigned, 0)),
    shortage: Number(pickDef(c.currentShortage, c.shortage, c.shortageTotal, 0)) || 0,
    shortageFormatted: fmtNum(pickDef(c.currentShortage, c.shortage, c.shortageTotal, 0)),
  }));

  return {
    title: name,
    subtitle: `${compCount} 家监测企业 · ${type === 'town' ? '乡镇用工运行详情' : '行业用工运行详情'}`,
    breakdownTitle: type === 'town' ? '主导产业构成' : '主要乡镇分布',
    companiesTitle: type === 'town' ? '镇内重点企业' : '行业龙头企业',
    companyCount: compCount,
    employeesFormatted: fmtNum(emp),
    growthLabel: fmtSignedPct(growth),
    growthClass: growth >= 0 ? 'gp-text-emerald' : 'gp-text-rose',
    recruitedFormatted: fmtNum(rec),
    resignedFormatted: fmtNum(res),
    trendUri,
    breakdownRows,
    topCompanies,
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
        if (isActive && this._attached && this.data.subTab !== 'enterprise') {
          this.ensureDimensionLoaded(this.data.subTab);
        }
      },
    },
    user: {
      type: Object,
      value: {},
      observer(nextUser, prevUser) {
        const nextId = nextUser ? `${nextUser.id || ''}|${nextUser.username || ''}|${nextUser.role || ''}|${nextUser.town || ''}` : '';
        const prevId = prevUser ? `${prevUser.id || ''}|${prevUser.username || ''}|${prevUser.role || ''}|${prevUser.town || ''}` : '';
        if (prevId && nextId && prevId !== nextId) {
          this._memCache = {};
          this._lastComparePayload = null;
          this.setData({
            trendsView: null,
            geoView: null,
            industryView: null,
            talentView: null,
            compareView: null,
          });
        }
      },
    },
    targetSubTab: {
      type: String,
      value: '',
      observer(rawNextTab) {
        const nextTab = String(rawNextTab || '').split('::')[0];
        if (!nextTab) return;
        const valid = SUB_TABS.some((t) => t.key === nextTab);
        if (!valid) return;
        const meta = SUB_TABS.find((t) => t.key === nextTab) || SUB_TABS[0];
        this.setData({
          subTab: nextTab,
          heroSubtitle: meta.subtitle,
          dimError: '',
        });
        if (this._attached && nextTab !== 'enterprise') {
          this.ensureDimensionLoaded(nextTab);
        }
      },
    },
  },

  data: {
    userIcon: USER_ICON,
    navTop: DEFAULT_NAV.navTop,
    navHeight: DEFAULT_NAV.navHeight,
    rightSafePx: DEFAULT_NAV.rightSafePx,
    subTabs: SUB_TABS,
    subTab: 'enterprise',
    heroSubtitle: SUB_TABS[0].subtitle,

    dimLoading: false,
    dimError: '',
    updatedTimeLabel: '',

    // Dimension 2: trends
    trendMetrics: TREND_METRICS,
    trendMetricKey: 'employees',
    trendsView: null,

    // Dimension 3: geography
    geoRankMetric: 'employees', // 'employees' | 'shortageRate' | 'turnoverRate'
    geoSortBy: 'employees', // 'employees' | 'shortage' | 'companies'
    geoShowAllTiles: false,
    geoView: null,

    // Dimension 4: industry
    indRankMetric: 'employees', // 'employees' | 'shortageRate' | 'turnoverRate' | 'companies'
    indShowAllTiles: false,
    industryView: null,

    // Dimension 5: talent
    talentView: null,

    // Dimension 6: comparison
    compareMode: 'industry', // 'industry' | 'town'
    compareSearch: '',
    comparePoolExpanded: false,
    compareView: null,

    // Half-screen detail sheet (town / industry)
    sheetOpen: false,
    sheetType: 'town',
    sheetTitle: '',
    sheetLoading: false,
    sheetError: '',
    sheetData: null,
  },

  lifetimes: {
    attached() {
      this._attached = true;
      this._memCache = this._memCache || {};
      this._lastComparePayload = this._lastComparePayload || null;
      this._reqSeq = this._reqSeq || 0;
      this._sheetSeq = this._sheetSeq || 0;

      const nav = typeof getNavMetrics === 'function' ? getNavMetrics() : DEFAULT_NAV;
      const initPatch = {
        navTop: nav.navTop,
        navHeight: nav.navHeight,
        rightSafePx: nav.rightSafePx,
      };
      const cleanTarget = String(this.data.targetSubTab || '').split('::')[0];
      if (cleanTarget && SUB_TABS.some((t) => t.key === cleanTarget)) {
        const meta = SUB_TABS.find((t) => t.key === cleanTarget);
        initPatch.subTab = cleanTarget;
        initPatch.heroSubtitle = meta.subtitle;
      }
      this.setData(initPatch);

      const nextSub = initPatch.subTab || this.data.subTab;
      if (this.data.active && nextSub !== 'enterprise') {
        this.ensureDimensionLoaded(nextSub);
      }
    },
    detached() {
      this._attached = false;
    },
  },

  methods: {
    refresh() {
      if (this.data.subTab === 'enterprise') {
        const entComp = this.selectComponent('#innerEntLib');
        if (entComp && typeof entComp.refresh === 'function') {
          return entComp.refresh();
        }
        return Promise.resolve();
      }
      if (this.data.subTab === 'comparison') {
        const selected = (this.data.compareView && this.data.compareView.selectedItems) || [];
        return this.loadComparison(this.data.compareMode, selected, { force: true });
      }
      return this.loadDimension(this.data.subTab, { force: true });
    },

    onGoAccount() {
      wx.navigateTo({
        url: '/pages/account/index',
      });
    },

    onSwitchSubTab(e) {
      const nextTab = e.currentTarget.dataset.tab;
      if (!nextTab || nextTab === this.data.subTab) return;

      const meta = SUB_TABS.find((t) => t.key === nextTab) || SUB_TABS[0];
      this.setData({
        subTab: nextTab,
        heroSubtitle: meta.subtitle,
        dimError: '',
      });

      if (nextTab !== 'enterprise') {
        this.ensureDimensionLoaded(nextTab);
      }
    },

    _hasDimensionView(dim) {
      if (dim === 'trends') return Boolean(this.data.trendsView);
      if (dim === 'geography') return Boolean(this.data.geoView);
      if (dim === 'industry') return Boolean(this.data.industryView);
      if (dim === 'talent') return Boolean(this.data.talentView);
      return false;
    },

    ensureDimensionLoaded(dim) {
      if (dim === 'comparison') {
        if (this.data.compareView) return;
        this.loadComparison(this.data.compareMode, [], { force: false });
        return;
      }
      const cacheKey = `etm_mp_gov_panorama_v2_${dim}`;
      const diskCached = getCache(cacheKey);
      if (!diskCached && this._memCache && this._memCache[dim]) {
        delete this._memCache[dim];
      }
      if (this._memCache && this._memCache[dim] && this._hasDimensionView(dim)) {
        return;
      }
      this.loadDimension(dim, { force: false });
    },

    async loadDimension(dim, opts) {
      const options = opts || {};
      const force = Boolean(options.force);
      const cacheKey = `etm_mp_gov_panorama_v2_${dim}`;
      const seq = ++this._reqSeq;

      const cached = getCache(cacheKey);
      let hasWarmData = Boolean(this._memCache && this._memCache[dim] && this._hasDimensionView(dim));
      if (!hasWarmData && cached && cached.data) {
        this._memCache[dim] = cached.data;
        this.applyDimensionPayload(dim, cached.data, cached.timeLabel || '');
        hasWarmData = true;
      }

      if (!hasWarmData) {
        this.setData({ dimLoading: true, dimError: '' });
      } else if (force) {
        this.setData({ dimError: '' });
      }

      const reqEtag = cached && cached.data && cached.etag ? cached.etag : '';

      try {
        const resp = await request({
          path: `/api/mp/gov/analysis${buildQuery({ dim })}`,
          method: 'GET',
          etag: reqEtag,
          withMeta: true,
        });

        const now = new Date();
        const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

        if (resp && resp.__notModified) {
          const refreshed = touchCache(cacheKey, resp.etag);
          const reused = (refreshed && refreshed.data) || (cached && cached.data) || this._memCache[dim] || null;
          if (reused) {
            this._memCache[dim] = reused;
          }
          if (seq !== this._reqSeq || this.data.subTab !== dim) {
            return;
          }
          if (!this._hasDimensionView(dim) && reused) {
            this.applyDimensionPayload(dim, reused, timeLabel);
          } else {
            this.setData({
              dimLoading: false,
              dimError: '',
              updatedTimeLabel: timeLabel,
            });
          }
          return;
        }

        const res = resp && resp.data ? resp.data : resp;
        const nextEtag = (resp && resp.etag) || '';

        this._memCache[dim] = res;
        setCache(cacheKey, res, nextEtag);

        if (seq !== this._reqSeq || this.data.subTab !== dim) {
          return;
        }

        this.applyDimensionPayload(dim, res, timeLabel);
      } catch (err) {
        if (seq !== this._reqSeq || this.data.subTab !== dim) return;
        const msg = (err && err.message) || '加载全景分析数据失败，请稍后重试';
        if (!hasWarmData) {
          this.setData({ dimLoading: false, dimError: msg });
        } else {
          this.setData({ dimLoading: false });
          wx.showToast({ title: msg, icon: 'none' });
        }
      }
    },

    applyDimensionPayload(dim, payload, timeLabel) {
      const patch = {
        dimLoading: false,
        dimError: '',
      };
      if (timeLabel) {
        patch.updatedTimeLabel = timeLabel;
      }
      if (dim === 'trends') {
        const curIdx = this.data.trendsView ? this.data.trendsView.selectedPointIdx : undefined;
        patch.trendsView = buildTrendsView(payload, this.data.trendMetricKey, curIdx);
      } else if (dim === 'geography') {
        patch.geoView = buildGeoView(
          payload,
          this.data.geoSortBy,
          this.data.geoRankMetric,
          this.data.geoShowAllTiles
        );
      } else if (dim === 'industry') {
        const curRadar = this.data.industryView ? this.data.industryView.radarSelected : null;
        patch.industryView = buildIndustryView(
          payload,
          this.data.indRankMetric,
          curRadar,
          this.data.indShowAllTiles
        );
      } else if (dim === 'talent') {
        patch.talentView = buildTalentView(payload);
      }
      this.setData(patch);
    },

    async loadComparison(mode, items, opts) {
      const options = opts || {};
      const targetMode = mode === 'town' ? 'town' : 'industry';
      const selectedList = Array.isArray(items) ? items.filter(Boolean) : [];
      const cacheKey = `etm_mp_gov_panorama_cmp2_${targetMode}_${selectedList.join('_') || 'default'}`;
      const seq = ++this._reqSeq;

      const cached = getCache(cacheKey);
      let hasWarmData = false;
      if (!options.force) {
        if (cached && cached.data) {
          this._lastComparePayload = cached.data;
          this.setData({
            compareMode: targetMode,
            compareView: buildComparisonView(cached.data, this.data.compareSearch, this.data.comparePoolExpanded),
            dimLoading: false,
            dimError: '',
            updatedTimeLabel: cached.timeLabel || '',
          });
          hasWarmData = true;
        }
      }

      if (!hasWarmData) {
        this.setData({
          compareMode: targetMode,
          dimLoading: !this.data.compareView,
          dimError: '',
        });
      }

      const reqEtag = cached && cached.data && cached.etag ? cached.etag : '';

      try {
        const query = buildQuery({
          dim: 'comparison',
          mode: targetMode,
          items: selectedList.length > 0 ? selectedList.join(',') : '',
        });
        const resp = await request({
          path: `/api/mp/gov/analysis${query}`,
          method: 'GET',
          etag: reqEtag,
          withMeta: true,
        });

        if (seq !== this._reqSeq || this.data.subTab !== 'comparison') return;

        const now = new Date();
        const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

        if (resp && resp.__notModified) {
          const refreshed = touchCache(cacheKey, resp.etag);
          const reused = (refreshed && refreshed.data) || (cached && cached.data) || this._lastComparePayload;
          if (reused) {
            this._lastComparePayload = reused;
          }
          if ((!this.data.compareView || this.data.compareView.mode !== targetMode) && reused) {
            this.setData({
              compareMode: targetMode,
              compareView: buildComparisonView(reused, this.data.compareSearch, this.data.comparePoolExpanded),
              dimLoading: false,
              dimError: '',
              updatedTimeLabel: timeLabel,
            });
          } else {
            this.setData({
              compareMode: targetMode,
              dimLoading: false,
              dimError: '',
              updatedTimeLabel: timeLabel,
            });
          }
          return;
        }

        const res = resp && resp.data ? resp.data : resp;
        const nextEtag = (resp && resp.etag) || '';

        this._lastComparePayload = res;
        setCache(cacheKey, res, nextEtag);
        this.setData({
          compareMode: targetMode,
          compareView: buildComparisonView(res, this.data.compareSearch, this.data.comparePoolExpanded),
          dimLoading: false,
          dimError: '',
          updatedTimeLabel: timeLabel,
        });
      } catch (err) {
        if (seq !== this._reqSeq || this.data.subTab !== 'comparison') return;
        const msg = (err && err.message) || '加载横向对比数据失败';
        if (!this.data.compareView) {
          this.setData({ dimLoading: false, dimError: msg });
        } else {
          this.setData({ dimLoading: false });
          wx.showToast({ title: msg, icon: 'none' });
        }
      }
    },

    onRetryDim() {
      if (this.data.subTab === 'comparison') {
        const selected = (this.data.compareView && this.data.compareView.selectedItems) || [];
        this.loadComparison(this.data.compareMode, selected, { force: true });
      } else {
        this.loadDimension(this.data.subTab, { force: true });
      }
    },

    /* ---- 跨年趋势交互 ---- */
    onSwitchTrendMetric(e) {
      const key = e.currentTarget.dataset.key;
      if (!key || key === this.data.trendMetricKey) return;
      const view = this.data.trendsView;
      if (!view || !Array.isArray(view.points)) {
        this.setData({ trendMetricKey: key });
        return;
      }
      const lineUri = buildTrendsLineUri(view.points, key, view.selectedPointIdx);
      this.setData({
        trendMetricKey: key,
        'trendsView.lineUri': lineUri,
      });
    },

    onSelectTrendPoint(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const view = this.data.trendsView;
      if (!view || !Array.isArray(view.points)) return;
      if (!Number.isInteger(idx) || idx < 0 || idx >= view.points.length) return;
      if (idx === view.selectedPointIdx) return;
      const lineUri = buildTrendsLineUri(view.points, this.data.trendMetricKey, idx);
      this.setData({
        'trendsView.selectedPointIdx': idx,
        'trendsView.activePoint': view.points[idx],
        'trendsView.lineUri': lineUri,
      });
    },

    /* ---- 地域分布交互 ---- */
    onToggleGeoTiles() {
      const view = this.data.geoView;
      if (!view || !Array.isArray(view.tier3All)) return;
      const next = !this.data.geoShowAllTiles;
      const sliced = sliceTier3(view.tier3All, next, '镇');
      this.setData({
        geoShowAllTiles: next,
        'geoView.tier3Visible': sliced.tier3Visible,
        'geoView.tier3RemainCount': sliced.tier3RemainCount,
        'geoView.tier3ShowMoreTile': sliced.tier3ShowMoreTile,
        'geoView.tier3MoreSub': sliced.tier3MoreSub,
        'geoView.tier3CanCollapse': sliced.tier3CanCollapse,
      });
    },

    onGeoRankMetricChange(e) {
      const metric = e.currentTarget.dataset.metric;
      if (!metric || metric === this.data.geoRankMetric) return;
      const view = this.data.geoView;
      if (!view) {
        this.setData({ geoRankMetric: metric });
        return;
      }
      this.setData({
        geoRankMetric: metric,
        'geoView.rankChartUri': buildGeoRankChartUri(view.allRows, metric),
      });
    },

    onGeoSortChange(e) {
      const sortBy = e.currentTarget.dataset.sort;
      if (!sortBy || sortBy === this.data.geoSortBy) return;
      const geoView = this.data.geoView;
      if (!geoView) {
        this.setData({ geoSortBy: sortBy });
        return;
      }
      this.setData({
        geoSortBy: sortBy,
        'geoView.tableRows': sortGeoRows(geoView.allRows, sortBy),
      });
    },

    /* ---- 行业洞察交互 ---- */
    onToggleIndTiles() {
      const view = this.data.industryView;
      if (!view || !Array.isArray(view.tier3All)) return;
      const next = !this.data.indShowAllTiles;
      const sliced = sliceTier3(view.tier3All, next, '类');
      this.setData({
        indShowAllTiles: next,
        'industryView.tier3Visible': sliced.tier3Visible,
        'industryView.tier3RemainCount': sliced.tier3RemainCount,
        'industryView.tier3ShowMoreTile': sliced.tier3ShowMoreTile,
        'industryView.tier3MoreSub': sliced.tier3MoreSub,
        'industryView.tier3CanCollapse': sliced.tier3CanCollapse,
      });
    },

    onIndRankMetricChange(e) {
      const metric = e.currentTarget.dataset.metric;
      if (!metric || metric === this.data.indRankMetric) return;
      const view = this.data.industryView;
      if (!view) {
        this.setData({ indRankMetric: metric });
        return;
      }
      this.setData({
        indRankMetric: metric,
        'industryView.rankChartUri': buildIndRankChartUri(view.allRows, metric),
      });
    },

    onToggleRadarIndustry(e) {
      const name = e.currentTarget.dataset.name;
      const view = this.data.industryView;
      if (!name || !view) return;

      const selected = Array.isArray(view.radarSelected) ? view.radarSelected.slice() : [];
      const idx = selected.indexOf(name);
      if (idx >= 0) {
        if (selected.length <= 1) {
          wx.showToast({ title: '至少保留 1 个雷达对比行业', icon: 'none' });
          return;
        }
        selected.splice(idx, 1);
      } else {
        if (selected.length >= 3) {
          wx.showToast({ title: '雷达图最多同时选 3 个行业', icon: 'none' });
          return;
        }
        selected.push(name);
      }

      const selSet = new Set(selected);
      const nextCandidates = (view.radarCandidates || []).map((c) => ({
        name: c.name,
        selected: selSet.has(c.name),
      }));
      this.setData({
        'industryView.radarSelected': selected,
        'industryView.radarCandidates': nextCandidates,
        'industryView.radarUri': buildIndRadarUri(view.allRows, selected),
      });
    },

    /* ---- 横向对比交互 ---- */
    onSwitchCompareMode(e) {
      const mode = e.currentTarget.dataset.mode;
      if (!mode || mode === this.data.compareMode) return;
      this.setData({
        compareMode: mode,
        compareSearch: '',
        comparePoolExpanded: false,
      });
      this.loadComparison(mode, [], { force: false });
    },

    onCompareSearchInput(e) {
      const val = (e.detail && e.detail.value) || '';
      const patch = { compareSearch: val };
      if (this._lastComparePayload) {
        patch.compareView = buildComparisonView(this._lastComparePayload, val, this.data.comparePoolExpanded);
      }
      this.setData(patch);
    },

    onClearCompareSearch() {
      const patch = { compareSearch: '' };
      if (this._lastComparePayload) {
        patch.compareView = buildComparisonView(this._lastComparePayload, '', this.data.comparePoolExpanded);
      }
      this.setData(patch);
    },

    onToggleComparePool() {
      const nextExpanded = !this.data.comparePoolExpanded;
      const patch = { comparePoolExpanded: nextExpanded };
      if (this._lastComparePayload) {
        patch.compareView = buildComparisonView(this._lastComparePayload, this.data.compareSearch, nextExpanded);
      }
      this.setData(patch);
    },

    onToggleCompareItem(e) {
      const name = e.currentTarget.dataset.name;
      const view = this.data.compareView;
      if (!name || !view) return;

      const current = Array.isArray(view.selectedItems) ? view.selectedItems.slice() : [];
      const idx = current.indexOf(name);
      if (idx >= 0) {
        if (current.length <= 2) {
          wx.showToast({ title: '至少保留 2 个对比对象', icon: 'none' });
          return;
        }
        current.splice(idx, 1);
      } else {
        if (current.length >= 5) {
          wx.showToast({ title: '最多同时对比 5 个对象', icon: 'none' });
          return;
        }
        current.push(name);
      }

      if (this._lastComparePayload) {
        const tempPayload = Object.assign({}, this._lastComparePayload, { selectedItems: current });
        this._lastComparePayload = tempPayload;
        this.setData({
          compareView: buildComparisonView(tempPayload, this.data.compareSearch, this.data.comparePoolExpanded),
        });
      }

      this.loadComparison(this.data.compareMode, current, { force: true });
    },

    /* ---- 详情半屏抽屉 ---- */
    onOpenTownDetail(e) {
      const name = e.currentTarget.dataset.name;
      if (!name || name === '—') return;
      this.openDetailSheet('town', name);
    },

    onOpenIndustryDetail(e) {
      const name = e.currentTarget.dataset.name;
      if (!name || name === '—') return;
      this.openDetailSheet('industry', name);
    },

    async openDetailSheet(type, name) {
      const seq = ++this._sheetSeq;
      this.setData({
        sheetOpen: true,
        sheetType: type,
        sheetTitle: name,
        sheetLoading: true,
        sheetError: '',
        sheetData: null,
      });

      const dim = type === 'town' ? 'town_detail' : 'industry_detail';
      try {
        const res = await request({
          path: `/api/mp/gov/analysis${buildQuery({ dim, name })}`,
          method: 'GET',
        });

        if (seq !== this._sheetSeq || !this.data.sheetOpen) return;

        const detailObj = (res && res.detail) || res || {};
        this.setData({
          sheetLoading: false,
          sheetError: '',
          sheetData: buildDetailSheetView(type, name, detailObj),
        });
      } catch (err) {
        if (seq !== this._sheetSeq || !this.data.sheetOpen) return;
        this.setData({
          sheetLoading: false,
          sheetError: (err && err.message) || '加载详情失败，请重试',
        });
      }
    },

    onRetrySheet() {
      if (!this.data.sheetTitle) return;
      this.openDetailSheet(this.data.sheetType, this.data.sheetTitle);
    },

    onCloseSheet() {
      this._sheetSeq++;
      this.setData({
        sheetOpen: false,
        sheetLoading: false,
      });
    },

    noop() {},

    onOpenArchive(e) {
      if (this._navigatingArchive) return;
      const companyId = e.currentTarget.dataset.companyId || '';
      const name = e.currentTarget.dataset.name || '';
      if (!companyId && !name) return;
      this._navigatingArchive = true;
      const query = buildQuery({ companyId, name });
      wx.navigateTo({
        url: `/pages/gov/archive/index${query}`,
        complete: () => {
          this._navigatingArchive = false;
        },
      });
    },
  },
});

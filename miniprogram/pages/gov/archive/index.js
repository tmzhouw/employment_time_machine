const requestLib = require('../../../utils/request');
const watermarkLib = require('../../../utils/watermark');
const svgCharts = require('../../../utils/svg-charts');

const request = requestLib.request;
const getStoredUser = requestLib.getStoredUser;
const buildWatermarkStyle = watermarkLib.buildWatermarkStyle;

const PHONE_ICON_BLUE =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#1D4ED8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>'
  );

function safeDecode(val) {
  if (!val) return '';
  const str = String(val);
  try {
    return decodeURIComponent(str);
  } catch (e) {
    return str;
  }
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

function fmtNum(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return Math.round(num).toLocaleString ? Math.round(num).toLocaleString('en-US') : String(Math.round(num));
}

function fmtSigned(val) {
  const n = Math.round(Number(val) || 0);
  if (n > 0) return `+${fmtNum(n)}`;
  if (n < 0) return fmtNum(n);
  return '0';
}

function fmtSalary(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return '未填参考月薪';
  return `¥${fmtNum(Math.round(num))}/月`;
}

function formatMonthLabel(monthStr) {
  const raw = String(monthStr || '').trim();
  if (!raw) return '—';
  const match = raw.match(/^(\d{4})-(\d{1,2})/);
  if (match) {
    return `${match[1]}年${Number(match[2])}月`;
  }
  return raw;
}

function formatShortMonth(monthStr, fallbackLabel) {
  const raw = String(monthStr || '').trim();
  const match = raw.match(/^(\d{4})-(\d{1,2})/);
  if (match) {
    return `${match[1]}.${String(Number(match[2])).padStart(2, '0')}`;
  }
  return fallbackLabel || raw || '—';
}

function formatChartMonth(monthStr) {
  const raw = String(monthStr || '').trim();
  const match = raw.match(/^\d{4}-(\d{1,2})/);
  if (match) return `${Number(match[1])}月`;
  return raw || '—';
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

function normalizeStatus(rawStatus) {
  const status = String(rawStatus || '').trim().toUpperCase();
  if (status === 'APPROVED' || status === '已审定' || status === '已通过') {
    return {
      label: '已审定',
      badgeClass: 'badge-emerald',
      statusClass: 'ar-status-approved',
      statusTextClass: 'ar-val-emerald',
    };
  }
  if (status === 'SUBMITTED' || status === 'PENDING_REVIEW' || status === '待审核') {
    return {
      label: '待审核',
      badgeClass: 'badge-blue',
      statusClass: 'ar-status-pending',
      statusTextClass: 'ar-val-amber',
    };
  }
  if (status === 'REJECTED' || status === '已退回') {
    return {
      label: '已退回',
      badgeClass: 'badge-rose',
      statusClass: 'ar-status-rejected',
      statusTextClass: 'ar-val-rose',
    };
  }
  if (status === 'PENDING' || status === 'UNSUBMITTED' || status === 'DRAFT') {
    return {
      label: '待报送',
      badgeClass: 'badge-amber',
      statusClass: 'ar-status-pending',
      statusTextClass: 'ar-val-amber',
    };
  }
  return { label: '', badgeClass: 'badge-slate', statusClass: 'ar-status-muted', statusTextClass: '' };
}

function normalizeProfilingTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  return rawTags
    .map((t, idx) => {
      if (!t) return null;
      const key = String(t.key || `tag_${idx}`);
      const label = String(t.label || '').trim();
      if (!label) return null;
      const tone = String(t.tone || '').toLowerCase();
      let tagClass = 'ar-tag-stable';
      if (tone === 'rose' || tone === 'turnover' || key.indexOf('turnover') !== -1 || label.indexOf('流失') !== -1) {
        tagClass = 'ar-tag-turnover';
      } else if (tone === 'amber' || tone === 'seasonal' || key.indexOf('season') !== -1 || label.indexOf('季节') !== -1) {
        tagClass = 'ar-tag-seasonal';
      }
      return { key, label, tagClass };
    })
    .filter(Boolean);
}

function formatYoY(val, inverse) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) {
    return { label: '', toneClass: '' };
  }
  const n = Number(val);
  const arrow = n >= 0 ? '↑' : '↓';
  const label = `同比 ${arrow} ${Math.abs(n).toFixed(1)}%`;
  let toneClass = 'ar-yoy-flat';
  if (n > 0) {
    toneClass = inverse ? 'ar-yoy-bad' : 'ar-yoy-good';
  } else if (n < 0) {
    toneClass = inverse ? 'ar-yoy-good' : 'ar-yoy-bad';
  }
  return { label, toneClass };
}

function normalizeYearStats(rawStats) {
  if (!rawStats || typeof rawStats !== 'object') return null;
  const netGrowth = Math.round(Number(rawStats.netGrowth) || 0);
  const peakShortage = Math.max(0, Math.round(Number(rawStats.peakShortage) || 0));
  const totalRecruited = Math.max(0, Math.round(Number(rawStats.totalRecruited) || 0));
  const totalResigned = Math.max(0, Math.round(Number(rawStats.totalResigned) || 0));

  const recYoY = formatYoY(rawStats.recruitedYoY, false);
  const resYoY = formatYoY(rawStats.resignedYoY, true);

  return {
    netGrowth,
    netGrowthFormatted: fmtSigned(netGrowth),
    netToneClass: netGrowth > 0 ? 'ar-val-emerald' : netGrowth < 0 ? 'ar-val-rose' : '',
    peakShortage,
    peakShortageFormatted: fmtNum(peakShortage),
    hasPeakShortage: peakShortage > 0,
    totalRecruitedFormatted: fmtNum(totalRecruited),
    recruitedYoYLabel: recYoY.label,
    recruitedYoYClass: recYoY.toneClass,
    totalResignedFormatted: fmtNum(totalResigned),
    resignedYoYLabel: resYoY.label,
    resignedYoYClass: resYoY.toneClass,
  };
}

function parseOptionalNum(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function normalizeMonthlyCompare(rawCompare, fallbackHistory, latestMonthStr) {
  let list = Array.isArray(rawCompare) && rawCompare.length > 0 ? rawCompare : [];
  if (list.length === 0 && Array.isArray(fallbackHistory) && fallbackHistory.length > 0) {
    list = fallbackHistory.map((h) => ({
      month: h.month,
      employees: parseOptionalNum(h.employeesTotal),
      prevYearEmployees: null,
      shortage: parseOptionalNum(h.shortageTotal),
      recruited: parseOptionalNum(h.recruitedNew),
      resigned: parseOptionalNum(h.resignedTotal),
      netGrowth:
        parseOptionalNum(h.recruitedNew) !== null || parseOptionalNum(h.resignedTotal) !== null
          ? (Number(h.recruitedNew) || 0) - (Number(h.resignedTotal) || 0)
          : null,
    }));
  }

  const latestMonth = String(latestMonthStr || '').trim();
  const hasLatestYM = /^\d{4}-\d{2}$/.test(latestMonth);

  return list.map((pt, idx) => {
    const monthStr = String(pt.month || `m_${idx}`).trim();
    const rawEmp = pt.employees !== undefined ? pt.employees : pt.employeesTotal;
    const empNum = parseOptionalNum(rawEmp);
    const shNum = parseOptionalNum(pt.shortage !== undefined ? pt.shortage : pt.shortageTotal);
    const recNum = parseOptionalNum(pt.recruited !== undefined ? pt.recruited : pt.recruitedNew);
    const resNum = parseOptionalNum(pt.resigned !== undefined ? pt.resigned : pt.resignedTotal);
    const prevEmp = parseOptionalNum(pt.prevYearEmployees);

    const safeEmp = empNum !== null ? Math.max(0, empNum) : null;
    const safeSh = shNum !== null ? Math.max(0, shNum) : 0;
    const safeRec = recNum !== null ? Math.max(0, recNum) : 0;
    const safeRes = resNum !== null ? Math.max(0, resNum) : 0;

    const isAfterLatest = hasLatestYM && /^\d{4}-\d{2}$/.test(monthStr) && monthStr > latestMonth;
    const isAllZero = safeEmp === 0 && safeRec === 0 && safeRes === 0 && safeSh === 0;
    const isUnreported = safeEmp === null || isAllZero || (isAfterLatest && safeEmp === 0);

    const label = formatChartMonth(pt.month || `${idx + 1}月`);
    if (isUnreported) {
      return {
        index: idx,
        month: monthStr,
        label,
        monthFullLabel: formatMonthLabel(pt.month) || label,
        hasCurrentData: false,
        employees: null,
        employeesFormatted: '未报',
        prevYearEmployees: prevEmp,
        prevYearFormatted: prevEmp !== null ? fmtNum(prevEmp) : '无',
        shortage: null,
        shortageFormatted: '—',
        hasShortage: false,
        recruited: null,
        recruitedFormatted: '0',
        resigned: null,
        resignedFormatted: '0',
        netGrowth: null,
        netGrowthFormatted: '未报',
        netToneClass: '',
      };
    }

    const rawNet = parseOptionalNum(pt.netGrowth);
    const net = rawNet !== null ? rawNet : safeRec - safeRes;

    return {
      index: idx,
      month: monthStr,
      label,
      monthFullLabel: formatMonthLabel(pt.month) || label,
      hasCurrentData: true,
      employees: safeEmp,
      employeesFormatted: fmtNum(safeEmp),
      prevYearEmployees: prevEmp,
      prevYearFormatted: prevEmp !== null ? fmtNum(prevEmp) : '无',
      shortage: safeSh,
      shortageFormatted: fmtNum(safeSh),
      hasShortage: safeSh > 0,
      recruited: safeRec,
      recruitedFormatted: fmtNum(safeRec),
      resigned: safeRes,
      resignedFormatted: fmtNum(safeRes),
      netGrowth: net,
      netGrowthFormatted: fmtSigned(net),
      netToneClass: net > 0 ? 'ar-val-emerald' : net < 0 ? 'ar-val-rose' : '',
    };
  });
}

const MAX_ARCHIVE_CHART_CACHE = 96;
const _archiveChartSvgCache = new Map();

function getOrSetChartCache(key, builder) {
  if (_archiveChartSvgCache.has(key)) {
    const hit = _archiveChartSvgCache.get(key);
    _archiveChartSvgCache.delete(key);
    _archiveChartSvgCache.set(key, hit);
    return hit;
  }
  const uri = builder() || '';
  if (uri) {
    _archiveChartSvgCache.set(key, uri);
    if (_archiveChartSvgCache.size > MAX_ARCHIVE_CHART_CACHE) {
      const oldestKey = _archiveChartSvgCache.keys().next().value;
      if (oldestKey !== undefined) {
        _archiveChartSvgCache.delete(oldestKey);
      }
    }
  }
  return uri;
}

function buildArchiveChartSignature(companyKey, activeYear, compareRows) {
  if (!Array.isArray(compareRows) || compareRows.length === 0) return '';
  const parts = [];
  for (let i = 0; i < compareRows.length; i += 1) {
    const r = compareRows[i];
    parts.push(
      `${r.month}:${r.employees === null ? 'n' : r.employees},${r.prevYearEmployees === null ? 'n' : r.prevYearEmployees},${r.shortage === null ? 'n' : r.shortage},${r.recruited === null ? 'n' : r.recruited},${r.resigned === null ? 'n' : r.resigned},${r.netGrowth === null ? 'n' : r.netGrowth}`
    );
  }
  return `${companyKey || ''}|${activeYear || ''}|${parts.join(';')}`;
}

function pickMonthReadout(row) {
  if (!row) return null;
  return {
    monthFullLabel: row.monthFullLabel || '',
    netToneClass: row.netToneClass || '',
    netGrowthFormatted: row.netGrowthFormatted || '0',
    employeesFormatted: row.employeesFormatted || '0',
    prevYearFormatted: row.prevYearFormatted || '无',
    hasShortage: Boolean(row.hasShortage),
    shortageFormatted: row.shortageFormatted || '0',
    recruitedFormatted: row.recruitedFormatted || '0',
    resignedFormatted: row.resignedFormatted || '0',
  };
}

function buildArchiveStockChart(compareRows, activeYear, highlightIndex, dataSig) {
  if (!Array.isArray(compareRows) || compareRows.length === 0) {
    return { stockChartUri: '', hasPrevYear: false };
  }
  const hasPrevYear = compareRows.some((r) => r.prevYearEmployees !== null);
  const hi = typeof highlightIndex === 'number' && highlightIndex >= 0 ? highlightIndex : -1;
  const sig = dataSig || buildArchiveChartSignature('', activeYear, compareRows);
  const cacheKey = `${sig}|stock|${hi}`;

  const stockChartUri = getOrSetChartCache(cacheKey, () => {
    const categories = compareRows.map((r) => r.label);
    const topSeries = [
      {
        name: activeYear ? `${activeYear}在岗` : '本年在岗',
        color: '#2563EB',
        type: 'area',
        data: compareRows.map((r) => r.employees),
      },
    ];
    if (hasPrevYear) {
      topSeries.push({
        name: '上年同期',
        color: '#94A3B8',
        type: 'line',
        dashed: true,
        data: compareRows.map((r) => r.prevYearEmployees),
      });
    }

    // 主副分轨联动图（上轨在岗面积线 + 上年灰虚线，下轨当月缺工珊瑚粉柱，无右 Y 轴、贯通高亮虚线）
    if (svgCharts && typeof svgCharts.buildSplitTrackChart === 'function') {
      return callChart('buildSplitTrackChart', {
        categories,
        topSeries,
        bottomSeries: {
          name: '当月缺工',
          color: '#FB7185',
          label: '缺工(人)',
          data: compareRows.map((r) => r.shortage),
        },
        width: 680,
        height: 300,
        highlightIndex: hi >= 0 ? hi : undefined,
        hideLegend: true,
      });
    }

    return callChart('buildDualAxisChart', {
      categories,
      leftSeries: topSeries,
      rightSeries: [
        {
          name: '当月缺工',
          color: '#FB7185',
          type: 'bar',
          data: compareRows.map((r) => r.shortage),
        },
      ],
      height: 245,
      leftUnit: '在岗(人)',
      rightUnit: '缺工(人)',
      highlightIndex: hi >= 0 ? hi : undefined,
      hideLegend: true,
      integerTicks: true,
    });
  });

  return { stockChartUri, hasPrevYear };
}

function buildArchiveFlowChart(compareRows, activeYear, highlightIndex, dataSig) {
  if (!Array.isArray(compareRows) || compareRows.length === 0) {
    return '';
  }
  const hi = typeof highlightIndex === 'number' && highlightIndex >= 0 ? highlightIndex : -1;
  const sig = dataSig || buildArchiveChartSignature('', activeYear, compareRows);
  const cacheKey = `${sig}|flow|${hi}`;

  return getOrSetChartCache(cacheKey, () => {
    const categories = compareRows.map((r) => r.label);
    // 新招与流失动态（隐藏内置图例 + 整数刻度 + null 断点不补 0）
    return callChart('buildDualAxisChart', {
      categories,
      leftSeries: [
        {
          name: '当月新招',
          color: '#10B981',
          type: 'bar',
          data: compareRows.map((r) => r.recruited),
        },
        {
          name: '当月流失',
          color: '#F59E0B',
          type: 'bar',
          data: compareRows.map((r) => r.resigned),
        },
      ],
      rightSeries: [
        {
          name: '当月净增',
          color: '#2563EB',
          type: 'line',
          data: compareRows.map((r) => r.netGrowth),
        },
      ],
      height: 245,
      leftUnit: '招/流(人)',
      rightUnit: '净增(人)',
      highlightIndex: hi >= 0 ? hi : undefined,
      hideLegend: true,
      integerTicks: true,
    });
  });
}

function normalizeLatest(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const employeesTotal = Math.max(0, Number(raw.employeesTotal) || 0);
  const recruitedNew = Math.max(0, Number(raw.recruitedNew) || 0);
  const resignedTotal = Math.max(0, Number(raw.resignedTotal) || 0);
  const plannedRecruitment = Math.max(0, Number(raw.plannedRecruitment) || 0);

  const shortageGeneral = Math.max(0, Number(raw.shortageGeneral) || 0);
  const shortageTech = Math.max(0, Number(raw.shortageTech) || 0);
  const rawShMgmt =
    raw.shortageMgmt !== undefined && raw.shortageMgmt !== null
      ? raw.shortageMgmt
      : raw.shortageManagement;
  const shortageMgmt = Math.max(0, Number(rawShMgmt) || 0);
  const computedShortage = shortageGeneral + shortageTech + shortageMgmt;
  const shortageTotal =
    raw.shortageTotal !== undefined && raw.shortageTotal !== null
      ? Math.max(0, Number(raw.shortageTotal) || 0)
      : computedShortage;

  const maxJobShortage = Math.max(shortageGeneral, shortageTech, shortageMgmt, 1);
  const calcPct = (count) => {
    if (count <= 0) return 0;
    return Math.max(8, Math.min(100, Math.round((count / maxJobShortage) * 100)));
  };

  const statusInfo = normalizeStatus(raw.status);

  const jobRows = [
    {
      key: 'general',
      label: '普工',
      shortage: shortageGeneral,
      hasShortage: shortageGeneral > 0,
      shortageFormatted: fmtNum(shortageGeneral),
      salaryLabel: fmtSalary(raw.salaryGeneral),
      hasSalary: (Number(raw.salaryGeneral) || 0) > 0,
      barPct: calcPct(shortageGeneral),
      barClass: 'gov-bar-fill',
    },
    {
      key: 'tech',
      label: '技工',
      shortage: shortageTech,
      hasShortage: shortageTech > 0,
      shortageFormatted: fmtNum(shortageTech),
      salaryLabel: fmtSalary(raw.salaryTech),
      hasSalary: (Number(raw.salaryTech) || 0) > 0,
      barPct: calcPct(shortageTech),
      barClass: 'gov-bar-fill gov-bar-fill-amber',
    },
    {
      key: 'mgmt',
      label: '管理销售',
      shortage: shortageMgmt,
      hasShortage: shortageMgmt > 0,
      shortageFormatted: fmtNum(shortageMgmt),
      salaryLabel: fmtSalary(
        raw.salaryMgmt !== undefined && raw.salaryMgmt !== null
          ? raw.salaryMgmt
          : raw.salaryManagement
      ),
      hasSalary:
        (Number(
          raw.salaryMgmt !== undefined && raw.salaryMgmt !== null
            ? raw.salaryMgmt
            : raw.salaryManagement
        ) || 0) > 0,
      barPct: calcPct(shortageMgmt),
      barClass: 'gov-bar-fill ar-bar-slate',
    },
  ];

  return {
    monthLabel: raw.monthLabel || formatMonthLabel(raw.month) || '最新期次',
    employeesTotal,
    employeesFormatted: fmtNum(employeesTotal),
    recruitedNew,
    recruitedFormatted: fmtNum(recruitedNew),
    resignedTotal,
    resignedFormatted: fmtNum(resignedTotal),
    plannedRecruitment,
    plannedFormatted: fmtNum(plannedRecruitment),
    shortageTotal,
    shortageFormatted: fmtNum(shortageTotal),
    hasShortage: shortageTotal > 0,
    statusLabel: statusInfo.label,
    statusBadgeClass: statusInfo.badgeClass,
    statusClass: statusInfo.statusClass,
    jobRows,
  };
}

function normalizeHistory(rawList) {
  const list = Array.isArray(rawList) ? rawList.slice() : [];
  if (list.length === 0) {
    return {
      rows: [],
      summary: null,
      hasAnyShortage: false,
    };
  }

  list.sort((a, b) => {
    const ma = String((a && a.month) || '');
    const mb = String((b && b.month) || '');
    if (ma === mb) return 0;
    return ma < mb ? -1 : 1;
  });

  const recent = list.length > 12 ? list.slice(list.length - 12) : list;

  let maxEmployees = 0;
  let maxShortage = 0;
  let totalShortage = 0;
  recent.forEach((item) => {
    const emp = Math.max(0, Number(item && item.employeesTotal) || 0);
    const sh = Math.max(0, Number(item && item.shortageTotal) || 0);
    if (emp > maxEmployees) maxEmployees = emp;
    if (sh > maxShortage) maxShortage = sh;
    totalShortage += sh;
  });

  const safeMaxEmp = Math.max(maxEmployees, 1);
  const safeMaxShortage = Math.max(maxShortage, 1);
  const hasAnyShortage = maxShortage > 0;

  const rows = recent.map((item, idx) => {
    const emp = Math.max(0, Number(item && item.employeesTotal) || 0);
    const sh = Math.max(0, Number(item && item.shortageTotal) || 0);
    const rec = Math.max(0, Number(item && item.recruitedNew) || 0);
    const res = Math.max(0, Number(item && item.resignedTotal) || 0);

    let deltaLabel = '';
    let deltaClass = 'ar-delta-flat';
    if (idx > 0) {
      const prevEmp = Math.max(0, Number(recent[idx - 1] && recent[idx - 1].employeesTotal) || 0);
      const diff = emp - prevEmp;
      if (diff > 0) {
        deltaLabel = `+${fmtNum(diff)}`;
        deltaClass = 'ar-delta-up';
      } else if (diff < 0) {
        deltaLabel = `${fmtNum(diff)}`;
        deltaClass = 'ar-delta-down';
      } else {
        deltaLabel = '持平';
        deltaClass = 'ar-delta-flat';
      }
    }

    const empPct = emp > 0 ? Math.max(6, Math.min(100, Math.round((emp / safeMaxEmp) * 100))) : 0;
    const shPct = sh > 0 ? Math.max(8, Math.min(100, Math.round((sh / safeMaxShortage) * 100))) : 0;
    const statusInfo = normalizeStatus(item && item.status);

    return {
      month: (item && item.month) || `m_${idx}`,
      monthLabel: (item && item.monthLabel) || formatMonthLabel(item && item.month),
      shortMonth: formatShortMonth(item && item.month, item && item.monthLabel),
      employeesTotal: emp,
      employeesFormatted: fmtNum(emp),
      employeesPct: empPct,
      shortageTotal: sh,
      shortageFormatted: fmtNum(sh),
      shortagePct: shPct,
      hasShortage: sh > 0,
      recruitedFormatted: fmtNum(rec),
      resignedFormatted: fmtNum(res),
      deltaLabel,
      deltaClass,
      isLatest: idx === recent.length - 1,
      statusLabel: statusInfo.label,
      statusBadgeClass: statusInfo.badgeClass,
      statusTextClass: statusInfo.statusTextClass,
    };
  });

  const firstEmp = rows[0].employeesTotal;
  const lastEmp = rows[rows.length - 1].employeesTotal;
  const netDiff = lastEmp - firstEmp;
  const netLabel = netDiff > 0 ? `+${fmtNum(netDiff)}人` : netDiff < 0 ? `${fmtNum(netDiff)}人` : '持平';
  const avgShortage = Math.round(totalShortage / rows.length);

  // 台账列表按最新月份倒序排列（最新期次置顶，阅读效率更高）
  const descRows = rows.slice().reverse();

  return {
    rows: descRows,
    hasAnyShortage,
    summary: {
      periodCount: rows.length,
      peakEmployeesFormatted: fmtNum(maxEmployees),
      avgShortageFormatted: fmtNum(avgShortage),
      netLabel,
      netPositive: netDiff > 0,
      netNegative: netDiff < 0,
    },
  };
}

Page({
  data: {
    phoneIcon: PHONE_ICON_BLUE,
    watermarkStyle: '',
    loading: true,
    errorMsg: '',
    isForbidden: false,

    company: null,
    profilingTags: [],
    availableYears: [],
    activeYear: '',
    yearStats: null,

    reportedMonths: [],
    trendTab: 'stock', // 'stock' | 'flow'
    selectedMonthIndex: -1,
    monthScrollIntoView: '',
    activeMonthPoint: null,
    hasPrevYear: false,
    stockChartUri: '',
    flowChartUri: '',

    latest: null,
    historyRows: [],
    historySummary: null,
    hasAnyShortage: false,
    showMonthlyDetail: true,

    revealingPhone: false,
  },

  onLoad(options) {
    const opts = options || {};
    this._companyId = safeDecode(opts.companyId || '');
    this._companyName = safeDecode(opts.name || '');
    this._revealedPhone = '';
    this._maskedPhone = '';
    this._activeYear = '';
    this._compareRows = [];
    this._chartDataSig = '';
    this._stockChartIdx = -2;
    this._flowChartIdx = -2;

    const user = (typeof getStoredUser === 'function' ? getStoredUser() : null) || {};
    const watermarkStyle =
      typeof buildWatermarkStyle === 'function'
        ? buildWatermarkStyle(user.username || '政务用户')
        : '';

    this.setData({ watermarkStyle });

    if (!this._companyId && !this._companyName) {
      this.setData({
        loading: false,
        errorMsg: '缺少企业标识参数，无法打开企业用工档案',
      });
      return;
    }

    this.loadDetail({ revealPhone: false });
  },

  onPullDownRefresh() {
    this.loadDetail({
      revealPhone: false,
      year: this._activeYear,
      isRefresh: true,
    }).finally(() => {
      wx.stopPullDownRefresh();
    });
  },

  async loadDetail(opts) {
    const options = opts || {};
    const revealPhone = Boolean(options.revealPhone);
    const isRefresh = Boolean(options.isRefresh);
    const isYearSwitch = Boolean(options.isYearSwitch);
    const targetYear = options.year !== undefined ? options.year : this._activeYear;

    if (!isRefresh && !revealPhone && !isYearSwitch) {
      this.setData({
        loading: true,
        errorMsg: '',
        isForbidden: false,
      });
    }

    const query = buildQuery({
      companyId: this._companyId,
      name: this._companyName,
      year: targetYear || '',
      revealPhone: revealPhone ? '1' : '0',
    });

    try {
      const res = await request({
        path: `/api/mp/gov/enterprises/detail${query}`,
        method: 'GET',
      });

      const rawCompany = (res && res.company) || {};
      const phoneRevealed = Boolean(rawCompany.phoneRevealed);
      let contactPhone = String(rawCompany.contactPhone || '').trim();
      const isPlaceholderPhone =
        !contactPhone ||
        contactPhone === '未登记' ||
        contactPhone === '未登记联系电话' ||
        contactPhone === '暂无' ||
        contactPhone === '-';
      if (isPlaceholderPhone) {
        contactPhone = '';
      }

      if (!phoneRevealed && contactPhone) {
        this._maskedPhone = contactPhone;
      }

      let effectivePhoneRevealed = phoneRevealed && Boolean(contactPhone);
      if (effectivePhoneRevealed) {
        this._revealedPhone = contactPhone;
      } else if (!revealPhone && this._revealedPhone) {
        contactPhone = this._revealedPhone;
        effectivePhoneRevealed = true;
      }

      const company = {
        id: rawCompany.id || this._companyId || '',
        name: rawCompany.name || this._companyName || '未命名企业',
        town: rawCompany.town || '未归属乡镇',
        industry: rawCompany.industry || '未分类行业',
        policyTag: rawCompany.policyTag || '',
        contactPerson: rawCompany.contactPerson || '',
        contactPhone,
        hasPhone: Boolean(contactPhone),
        canRevealPhone: Boolean(rawCompany.canRevealPhone) && Boolean(contactPhone),
        phoneRevealed: effectivePhoneRevealed,
      };

      const availableYears = Array.isArray(res && res.availableYears)
        ? res.availableYears
            .map(String)
            .filter(Boolean)
            .sort((a, b) => Number(b) - Number(a))
        : [];
      const activeYear = String((res && res.activeYear) || targetYear || availableYears[0] || '');
      this._activeYear = activeYear;

      const profilingTags = normalizeProfilingTags(res && res.profilingTags);
      const yearStats = normalizeYearStats(res && res.yearStats);

      const rawLatest = res && res.latest;
      const rawHistory = Array.isArray(res && res.history) ? res.history : [];
      const hasLatestReport =
        Boolean(rawLatest) &&
        !(
          rawLatest.monthLabel === '暂无报送' &&
          rawHistory.length === 0 &&
          (Number(rawLatest.employeesTotal) || 0) === 0
        );
      const latest = hasLatestReport ? normalizeLatest(rawLatest) : null;
      const historyResult = normalizeHistory(rawHistory);

      const latestMonthStr = (rawLatest && rawLatest.month) || '';
      const compareRows = normalizeMonthlyCompare(res && res.monthlyCompare, rawHistory, latestMonthStr);
      const reportedMonths = compareRows
        .filter((r) => r.hasCurrentData)
        .map((r) => ({
          index: r.index,
          month: r.month,
          label: r.label,
        }));
      let defaultIdx = -1;
      for (let i = compareRows.length - 1; i >= 0; i--) {
        if (compareRows[i].hasCurrentData) {
          defaultIdx = i;
          break;
        }
      }

      this._compareRows = compareRows;
      this._chartDataSig = buildArchiveChartSignature(company.id || company.name, activeYear, compareRows);

      const curTrendTab = this.data.trendTab || 'stock';
      let stockChartUri = '';
      let flowChartUri = '';
      let hasPrevYear = compareRows.some((r) => r.prevYearEmployees !== null);

      if (curTrendTab === 'flow') {
        flowChartUri = buildArchiveFlowChart(compareRows, activeYear, defaultIdx, this._chartDataSig);
        this._flowChartIdx = defaultIdx;
        this._stockChartIdx = -2;
        if (!flowChartUri) {
          const stockBuilt = buildArchiveStockChart(compareRows, activeYear, defaultIdx, this._chartDataSig);
          stockChartUri = stockBuilt.stockChartUri;
          hasPrevYear = stockBuilt.hasPrevYear;
          this._stockChartIdx = defaultIdx;
        }
      } else {
        const stockBuilt = buildArchiveStockChart(compareRows, activeYear, defaultIdx, this._chartDataSig);
        stockChartUri = stockBuilt.stockChartUri;
        hasPrevYear = stockBuilt.hasPrevYear;
        this._stockChartIdx = defaultIdx;
        this._flowChartIdx = -2;
        if (!stockChartUri) {
          flowChartUri = buildArchiveFlowChart(compareRows, activeYear, defaultIdx, this._chartDataSig);
          this._flowChartIdx = defaultIdx;
        }
      }

      this.setData({
        loading: false,
        errorMsg: '',
        isForbidden: false,
        company,
        profilingTags,
        availableYears,
        activeYear,
        yearStats,
        reportedMonths,
        selectedMonthIndex: defaultIdx,
        monthScrollIntoView: defaultIdx >= 0 ? `ar-m-${defaultIdx}` : '',
        activeMonthPoint: defaultIdx >= 0 ? pickMonthReadout(compareRows[defaultIdx]) : null,
        hasPrevYear,
        stockChartUri,
        flowChartUri,
        latest,
        historyRows: historyResult.rows,
        historySummary: historyResult.summary,
        hasAnyShortage: historyResult.hasAnyShortage,
        showMonthlyDetail: isYearSwitch ? this.data.showMonthlyDetail : true,
      });

      return company;
    } catch (err) {
      const message = (err && err.message) || '加载企业用工档案失败，请稍后重试';
      const isForbidden =
        (err && err.status === 403) ||
        message.indexOf('403') !== -1 ||
        message.indexOf('无权') !== -1 ||
        message.indexOf('辖区') !== -1;

      if (!revealPhone && !this.data.company) {
        this.setData({
          loading: false,
          errorMsg: message,
          isForbidden,
        });
      } else {
        this.setData({ loading: false });
        wx.showToast({
          title: message,
          icon: 'none',
        });
      }
      return null;
    }
  },

  onSwitchYear(e) {
    const yr = String(e.currentTarget.dataset.year || '');
    if (!yr || yr === this.data.activeYear) return;
    this.loadDetail({ year: yr, isYearSwitch: true });
  },

  onSwitchTrendTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (!tab || tab === this.data.trendTab) return;
    const rows = this._compareRows || [];
    const idx = this.data.selectedMonthIndex;
    const patch = { trendTab: tab };

    if (rows.length > 0) {
      if (tab === 'flow' && this._flowChartIdx !== idx) {
        patch.flowChartUri = buildArchiveFlowChart(rows, this.data.activeYear, idx, this._chartDataSig);
        this._flowChartIdx = idx;
      } else if (tab === 'stock' && this._stockChartIdx !== idx) {
        const stockBuilt = buildArchiveStockChart(rows, this.data.activeYear, idx, this._chartDataSig);
        patch.stockChartUri = stockBuilt.stockChartUri;
        this._stockChartIdx = idx;
      }
    }

    this.setData(patch);
  },

  onSelectMonth(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const rows = this._compareRows || [];
    if (!Number.isInteger(idx) || idx < 0 || idx >= rows.length) return;
    if (!rows[idx].hasCurrentData) return;
    if (idx === this.data.selectedMonthIndex) return;

    const activeTab = this.data.trendTab || 'stock';
    const patch = {
      selectedMonthIndex: idx,
      monthScrollIntoView: `ar-m-${idx}`,
      activeMonthPoint: pickMonthReadout(rows[idx]),
    };

    if (activeTab === 'flow') {
      patch.flowChartUri = buildArchiveFlowChart(rows, this.data.activeYear, idx, this._chartDataSig);
      this._flowChartIdx = idx;
    } else {
      const stockBuilt = buildArchiveStockChart(rows, this.data.activeYear, idx, this._chartDataSig);
      patch.stockChartUri = stockBuilt.stockChartUri;
      this._stockChartIdx = idx;
    }

    this.setData(patch);
  },

  onToggleMonthlyDetail() {
    this.setData({
      showMonthlyDetail: !this.data.showMonthlyDetail,
    });
  },

  onRetryTap() {
    this.loadDetail({ revealPhone: false });
  },

  onBackTap() {
    wx.navigateBack({
      fail() {
        wx.reLaunch({ url: '/pages/gov/home/index' });
      },
    });
  },

  async onRevealPhoneTap() {
    const company = this.data.company;
    if (!company || !company.canRevealPhone || this.data.revealingPhone) return;

    this.setData({ revealingPhone: true });
    try {
      const updated = await this.loadDetail({ revealPhone: true, year: this._activeYear });
      if (updated && updated.phoneRevealed && updated.contactPhone) {
        wx.showToast({
          title: '已获取号码，点击即可拨号',
          icon: 'none',
        });
      }
    } finally {
      this.setData({ revealingPhone: false });
    }
  },

  onHidePhoneTap() {
    const company = this.data.company;
    if (!company || !company.phoneRevealed) return;
    const masked =
      this._maskedPhone ||
      (company.contactPhone.length >= 7
        ? `${company.contactPhone.slice(0, 3)}****${company.contactPhone.slice(-4)}`
        : '已脱敏隐藏');
    this._revealedPhone = '';
    this.setData({
      'company.contactPhone': masked,
      'company.phoneRevealed': false,
    });
  },

  onMakePhoneCall() {
    const company = this.data.company;
    const phoneNumber = company && company.contactPhone ? String(company.contactPhone).trim() : '';
    if (!phoneNumber || !company.phoneRevealed) {
      wx.showToast({ title: '暂无可拨打的完整号码', icon: 'none' });
      return;
    }
    wx.makePhoneCall({
      phoneNumber,
      fail(err) {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') !== -1) {
          return;
        }
        wx.showToast({
          title: '调起拨号失败，可复制号码拨打',
          icon: 'none',
        });
      },
    });
  },

  onCopyPhone() {
    const company = this.data.company;
    const phoneNumber = company && company.contactPhone ? String(company.contactPhone).trim() : '';
    if (!phoneNumber || !company.phoneRevealed) return;
    wx.setClipboardData({
      data: phoneNumber,
      success() {
        wx.showToast({
          title: '已复制联系电话',
          icon: 'success',
        });
      },
    });
  },
});

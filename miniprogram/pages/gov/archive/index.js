const requestLib = require('../../../utils/request');
const watermarkLib = require('../../../utils/watermark');
const svgCharts = require('../../../utils/svg-charts');

const request = requestLib.request;
const getStoredUser = requestLib.getStoredUser;
const buildWatermarkStyle = watermarkLib.buildWatermarkStyle;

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
    return { label: '已审定', badgeClass: 'badge-emerald' };
  }
  if (status === 'SUBMITTED' || status === 'PENDING_REVIEW' || status === '待审核') {
    return { label: '待审核', badgeClass: 'badge-blue' };
  }
  if (status === 'REJECTED' || status === '已退回') {
    return { label: '已退回', badgeClass: 'badge-rose' };
  }
  if (status === 'PENDING' || status === 'UNSUBMITTED' || status === 'DRAFT') {
    return { label: '待报送', badgeClass: 'badge-amber' };
  }
  return { label: '', badgeClass: 'badge-slate' };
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
      let tagClass = 'tag-stable';
      if (tone === 'rose' || tone === 'turnover' || key.indexOf('turnover') !== -1 || label.indexOf('流失') !== -1) {
        tagClass = 'tag-turnover';
      } else if (tone === 'amber' || tone === 'seasonal' || key.indexOf('season') !== -1 || label.indexOf('季节') !== -1) {
        tagClass = 'tag-seasonal';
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
  const sign = n > 0 ? '+' : '';
  const label = `同比 ${arrow} ${sign}${n.toFixed(1)}%`;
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

function normalizeMonthlyCompare(rawCompare, fallbackHistory) {
  let list = Array.isArray(rawCompare) && rawCompare.length > 0 ? rawCompare : [];
  if (list.length === 0 && Array.isArray(fallbackHistory) && fallbackHistory.length > 0) {
    list = fallbackHistory.map((h) => ({
      month: h.month,
      employees: Number(h.employeesTotal) || 0,
      prevYearEmployees: null,
      shortage: Number(h.shortageTotal) || 0,
      recruited: Number(h.recruitedNew) || 0,
      resigned: Number(h.resignedTotal) || 0,
      netGrowth: (Number(h.recruitedNew) || 0) - (Number(h.resignedTotal) || 0),
    }));
  }

  return list.map((pt, idx) => {
    const rawEmp = pt.employees !== undefined ? pt.employees : pt.employeesTotal;
    const emp =
      rawEmp === null || rawEmp === undefined || !Number.isFinite(Number(rawEmp))
        ? null
        : Math.max(0, Number(rawEmp));
    const prevEmp =
      pt.prevYearEmployees !== null &&
      pt.prevYearEmployees !== undefined &&
      Number.isFinite(Number(pt.prevYearEmployees))
        ? Number(pt.prevYearEmployees)
        : null;
    const sh = Math.max(0, Number(pt.shortage ?? pt.shortageTotal) || 0);
    const rec = Math.max(0, Number(pt.recruited ?? pt.recruitedNew) || 0);
    const res = Math.max(0, Number(pt.resigned ?? pt.resignedTotal) || 0);
    const net =
      pt.netGrowth !== undefined && pt.netGrowth !== null && Number.isFinite(Number(pt.netGrowth))
        ? Number(pt.netGrowth)
        : rec - res;
    const label = formatChartMonth(pt.month || `${idx + 1}月`);
    return {
      month: String(pt.month || `m_${idx}`),
      label,
      monthFullLabel: formatMonthLabel(pt.month) || label,
      employees: emp,
      employeesFormatted: emp !== null ? fmtNum(emp) : '未报',
      prevYearEmployees: prevEmp,
      prevYearFormatted: prevEmp !== null ? fmtNum(prevEmp) : '无',
      shortage: sh,
      shortageFormatted: fmtNum(sh),
      recruited: rec,
      recruitedFormatted: fmtNum(rec),
      resigned: res,
      resignedFormatted: fmtNum(res),
      netGrowth: net,
      netGrowthFormatted: fmtSigned(net),
      netToneClass: net > 0 ? 'ar-val-emerald' : net < 0 ? 'ar-val-rose' : '',
    };
  });
}

function buildArchiveCharts(compareRows, activeYear, highlightIndex) {
  if (!Array.isArray(compareRows) || compareRows.length === 0) {
    return { stockChartUri: '', flowChartUri: '' };
  }

  const categories = compareRows.map((r) => r.label);
  const hasPrevYear = compareRows.some((r) => r.prevYearEmployees !== null);
  const leftSeries = [
    {
      name: activeYear ? `${activeYear}在岗` : '本期在岗',
      color: '#2563EB',
      type: 'area',
      data: compareRows.map((r) => r.employees),
    },
  ];
  if (hasPrevYear) {
    leftSeries.push({
      name: '上年同期',
      color: '#94A3B8',
      type: 'line',
      dashed: true,
      data: compareRows.map((r) => r.prevYearEmployees),
    });
  }

  const stockChartUri = callChart('buildDualAxisChart', {
    categories,
    leftSeries,
    rightSeries: [
      {
        name: '当月缺工',
        color: '#EF4444',
        type: 'bar',
        data: compareRows.map((r) => r.shortage),
      },
    ],
    height: 245,
    leftUnit: '在岗(人)',
    rightUnit: '缺工(人)',
    highlightIndex: typeof highlightIndex === 'number' ? highlightIndex : undefined,
  });

  // Chart 2: 左轴新招绿柱 + 流失琥珀柱，右轴当月净增折线（支持负值）
  const flowChartUri = callChart('buildDualAxisChart', {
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
        color: '#1E3A8A',
        type: 'line',
        data: compareRows.map((r) => r.netGrowth),
      },
    ],
    height: 235,
    leftUnit: '招/流(人)',
    rightUnit: '净增(人)',
    highlightIndex: typeof highlightIndex === 'number' ? highlightIndex : undefined,
  });

  return { stockChartUri, flowChartUri };
}

function normalizeLatest(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const employeesTotal = Math.max(0, Number(raw.employeesTotal) || 0);
  const recruitedNew = Math.max(0, Number(raw.recruitedNew) || 0);
  const resignedTotal = Math.max(0, Number(raw.resignedTotal) || 0);
  const plannedRecruitment = Math.max(0, Number(raw.plannedRecruitment) || 0);

  const shortageGeneral = Math.max(0, Number(raw.shortageGeneral) || 0);
  const shortageTech = Math.max(0, Number(raw.shortageTech) || 0);
  const shortageMgmt = Math.max(0, Number(raw.shortageMgmt ?? raw.shortageManagement) || 0);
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
      shortageFormatted: fmtNum(shortageMgmt),
      salaryLabel: fmtSalary(raw.salaryMgmt ?? raw.salaryManagement),
      hasSalary: (Number(raw.salaryMgmt ?? raw.salaryManagement) || 0) > 0,
      barPct: calcPct(shortageMgmt),
      barClass: 'gov-bar-fill gov-bar-fill-emerald',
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
    };
  });

  const firstEmp = rows[0].employeesTotal;
  const lastEmp = rows[rows.length - 1].employeesTotal;
  const netDiff = lastEmp - firstEmp;
  const netLabel = netDiff > 0 ? `+${fmtNum(netDiff)}人` : netDiff < 0 ? `${fmtNum(netDiff)}人` : '持平';
  const avgShortage = Math.round(totalShortage / rows.length);

  return {
    rows,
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
    watermarkStyle: '',
    loading: true,
    errorMsg: '',
    isForbidden: false,

    company: null,
    profilingTags: [],
    availableYears: [],
    activeYear: '',
    yearStats: null,

    compareRows: [],
    selectedMonthIndex: -1,
    activeMonthPoint: null,
    stockChartUri: '',
    flowChartUri: '',

    latest: null,
    historyRows: [],
    historySummary: null,
    hasAnyShortage: false,
    showMonthlyDetail: false,

    revealingPhone: false,
  },

  onLoad(options) {
    const opts = options || {};
    this._companyId = safeDecode(opts.companyId || '');
    this._companyName = safeDecode(opts.name || '');
    this._revealedPhone = '';
    this._maskedPhone = '';
    this._activeYear = '';

    const user = (typeof getStoredUser === 'function' ? getStoredUser() : null) || {};
    const watermarkStyle =
      typeof buildWatermarkStyle === 'function'
        ? buildWatermarkStyle(user.username || '政务用户')
        : '';

    this.setData({ watermarkStyle });

    if (this._companyName) {
      wx.setNavigationBarTitle({ title: this._companyName.slice(0, 14) });
    }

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

      const compareRows = normalizeMonthlyCompare(res && res.monthlyCompare, rawHistory);
      let defaultIdx = compareRows.length > 0 ? compareRows.length - 1 : -1;
      for (let i = compareRows.length - 1; i >= 0; i--) {
        if (compareRows[i].employees !== null) {
          defaultIdx = i;
          break;
        }
      }
      const charts = buildArchiveCharts(compareRows, activeYear, defaultIdx);
      const hasCharts = Boolean(charts.stockChartUri || charts.flowChartUri);

      if (company.name) {
        wx.setNavigationBarTitle({
          title: company.name.length > 12 ? '企业用工档案' : company.name,
        });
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
        compareRows,
        selectedMonthIndex: defaultIdx,
        activeMonthPoint: defaultIdx >= 0 ? compareRows[defaultIdx] : null,
        stockChartUri: charts.stockChartUri,
        flowChartUri: charts.flowChartUri,
        latest,
        historyRows: historyResult.rows,
        historySummary: historyResult.summary,
        hasAnyShortage: historyResult.hasAnyShortage,
        showMonthlyDetail: isYearSwitch ? this.data.showMonthlyDetail : !hasCharts,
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

  onSelectMonth(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const rows = this.data.compareRows || [];
    if (!Number.isInteger(idx) || idx < 0 || idx >= rows.length) return;
    if (idx === this.data.selectedMonthIndex) return;
    const charts = buildArchiveCharts(rows, this.data.activeYear, idx);
    this.setData({
      selectedMonthIndex: idx,
      activeMonthPoint: rows[idx],
      stockChartUri: charts.stockChartUri,
      flowChartUri: charts.flowChartUri,
    });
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

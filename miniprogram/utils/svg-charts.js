/**
 * 天门用工监测 · 纯原生高清矢量图表引擎（对标 Web Recharts 视觉）
 *
 * 所有 build* 函数返回可直接用于
 *   <image class="doc-svg-img" mode="widthFix" src="{{uri}}" />
 * 的 data URI 字符串；空数据安全返回 ''。
 *
 * 坐标约定：画布逻辑宽度 W=340（≈ 卡片内容区 638rpx），1 单位 ≈ 1.88rpx；
 * 文字最小 13 单位（≈ 24rpx），满足全小程序「字号不小于 24rpx」规范。
 */

const W = 340;
const FONT = 'PingFang SC, -apple-system, Helvetica Neue, Microsoft YaHei, sans-serif';
const FS_TICK = 13;
const FS_LEGEND = 13;
const GRID = '#E2E8F0';
const AXIS = '#CBD5E1';
const TICK = '#64748B';
const INK = '#0F172A';
const NAVY = '#1e3a5f';
const BRONZE = '#b8860b';

const PALETTE = ['#1e3a5f', '#b8860b', '#2563EB', '#10B981', '#0EA5E9', '#EF4444', '#64748B', '#8B5CF6'];
const BLUE_LADDER = ['#1D4ED8', '#2563EB', '#3B82F6', '#0EA5E9', '#38BDF8'];

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

function esc(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function r1(n) {
  return Math.round(n * 10) / 10;
}

function formatNum(v, digits) {
  const n = num(v);
  if (n === null) return '-';
  const d = digits === undefined ? (Math.abs(n) < 10 && n % 1 !== 0 ? 1 : 0) : digits;
  const fixed = n.toFixed(d);
  const parts = fixed.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

/** 坐标轴紧凑刻度：≥1万 显示「1.2万」 */
function axisLabel(v) {
  const n = num(v) || 0;
  const a = Math.abs(n);
  if (a >= 10000) {
    const w = n / 10000;
    return `${w % 1 === 0 ? w : w.toFixed(1)}万`;
  }
  if (a > 0 && a < 1 && n % 1 !== 0) return n.toFixed(2);
  if (n % 1 !== 0) return n.toFixed(1);
  return String(n);
}

/** 近似文本宽度：CJK 记 1em，其它记 0.58em */
function textWidth(str, fs) {
  let w = 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    w += s.charCodeAt(i) > 0x2e80 ? fs : fs * 0.58;
  }
  return w;
}

function truncate(str, maxW, fs) {
  const s = String(str || '');
  if (textWidth(s, fs) <= maxW) return s;
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    if (textWidth(`${out + s[i]}…`, fs) > maxW) break;
    out += s[i];
  }
  return `${out}…`;
}

/** 把标签按宽度拆成至多两行（第二行超出截断） */
function splitTwoLines(str, maxW, fs) {
  const s = String(str || '');
  if (textWidth(s, fs) <= maxW) return [s];
  let first = '';
  let i = 0;
  for (; i < s.length; i += 1) {
    if (textWidth(first + s[i], fs) > maxW) break;
    first += s[i];
  }
  return [first, truncate(s.slice(i), maxW, fs)];
}

function text(x, y, content, opts) {
  const o = opts || {};
  const fs = o.size || FS_TICK;
  return (
    `<text x="${r1(x)}" y="${r1(y + fs * 0.35)}" font-size="${fs}" fill="${o.color || TICK}"` +
    ` text-anchor="${o.anchor || 'start'}"${o.weight ? ` font-weight="${o.weight}"` : ''}>${esc(content)}</text>`
  );
}

function wrap(width, height, body, defs) {
  const h = Math.ceil(height);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" font-family="${FONT}">` +
    (defs ? `<defs>${defs}</defs>` : '') +
    body +
    '</svg>';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function colorAt(i, explicit) {
  return explicit || PALETTE[i % PALETTE.length];
}

/* ------------------------------------------------------------------ */
/* 坐标轴                                                              */
/* ------------------------------------------------------------------ */

const NICE_STEPS = [
  1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 1500, 2000, 2500, 5000,
  10000, 15000, 20000, 25000, 50000, 100000,
];

function pickNiceStep(minStep) {
  for (let i = 0; i < NICE_STEPS.length; i += 1) {
    if (NICE_STEPS[i] >= minStep) return NICE_STEPS[i];
  }
  const exp = Math.pow(10, Math.floor(Math.log10(Math.max(1, minStep))));
  return Math.ceil(minStep / exp) * exp;
}

/** 小数友好的规整步长（用于百分比/薪资等非整数指标） */
function niceStepFloat(raw) {
  if (raw <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nf * exp;
}

/** 从 0 起算的 4 区间规整轴；支持负值 */
function zeroAxis(values) {
  const vals = values.filter((v) => v !== null);
  if (!vals.length) return { lower: 0, upper: 100, ticks: [0, 25, 50, 75, 100] };
  const maxV = Math.max(0, ...vals);
  const minV = Math.min(0, ...vals);
  if (maxV === 0 && minV === 0) return { lower: 0, upper: 4, ticks: [0, 1, 2, 3, 4] };
  const span = maxV - minV;
  const integer = vals.every((v) => v % 1 === 0);
  // 目标 4~5 个区间，优先 1/2/2.5/5 规整步长，避免顶部留白过多
  let step = niceStepFloat((span * 1.04) / 5);
  if (integer) step = Math.max(1, Math.ceil(step));
  const lower = minV < 0 ? Math.floor(minV / step) * step : 0;
  let upper = Math.ceil((maxV * 1.04) / step) * step;
  if (upper <= lower) upper = lower + step;
  const ticks = [];
  for (let t = lower; t <= upper + step * 0.001; t += step) ticks.push(Number(t.toFixed(6)));
  return { lower, upper, ticks };
}

/** 复刻 lib/chart-theme.ts computeBalancedStockAxis：存量平稳曲线不贴顶、不夸大 */
function balancedAxis(values) {
  const positives = values.filter((v) => v !== null && v > 0);
  if (!positives.length) return { lower: 0, upper: 100, ticks: [0, 25, 50, 75, 100] };
  const minVal = Math.min(...positives);
  const maxVal = Math.max(...positives);
  const zero = () => {
    const step = pickNiceStep(Math.max(1, Math.ceil((maxVal * 1.08) / 4)));
    return { lower: 0, upper: step * 4, ticks: [0, step, step * 2, step * 3, step * 4] };
  };
  if (maxVal <= 12 || minVal < maxVal * 0.6) return zero();
  const minRequired = Math.max((maxVal * 0.24) / 4, (maxVal * 1.02 - minVal) / 2.6, 1);
  for (let i = 0; i < NICE_STEPS.length; i += 1) {
    const step = NICE_STEPS[i];
    if (step < minRequired) continue;
    const upper = Math.ceil((maxVal * 1.02) / step) * step;
    const lower = upper - step * 4;
    if (lower < 0) return zero();
    if ((minVal - lower) / (step * 4) >= 0.35) {
      return { lower, upper, ticks: [lower, lower + step, lower + step * 2, lower + step * 3, upper] };
    }
  }
  return zero();
}

/* ------------------------------------------------------------------ */
/* 图例                                                                */
/* ------------------------------------------------------------------ */

/**
 * 居中自动换行图例
 * @param {Array<{name:string,color:string,shape?:'line'|'bar'|'dot'}>} items
 * @returns {{ svg: string, height: number }}
 */
function legend(items, top, width) {
  const list = (items || []).filter((it) => it && it.name);
  if (!list.length) return { svg: '', height: 0 };
  const gap = 14;
  const sw = 12;
  const rows = [[]];
  let rowW = 0;
  list.forEach((it) => {
    const w = sw + 5 + textWidth(it.name, FS_LEGEND);
    if (rowW > 0 && rowW + gap + w > width - 16) {
      rows.push([]);
      rowW = 0;
    }
    rows[rows.length - 1].push({ it, w });
    rowW += (rowW > 0 ? gap : 0) + w;
  });
  const lineH = 20;
  let svg = '';
  rows.forEach((row, ri) => {
    const total = row.reduce((s, c) => s + c.w, 0) + gap * (row.length - 1);
    let x = (width - total) / 2;
    const cy = top + ri * lineH + lineH / 2;
    row.forEach(({ it, w }) => {
      if (it.shape === 'line') {
        const dash = it.dashed ? ' stroke-dasharray="4 2"' : '';
        svg += `<line x1="${r1(x)}" y1="${r1(cy)}" x2="${r1(x + sw)}" y2="${r1(cy)}" stroke="${it.color}" stroke-width="${it.dashed ? '2' : '2.4'}" stroke-linecap="round"${dash}/>`;
        if (!it.dashed) {
          svg += `<circle cx="${r1(x + sw / 2)}" cy="${r1(cy)}" r="2.6" fill="#FFFFFF" stroke="${it.color}" stroke-width="1.6"/>`;
        }
      } else if (it.shape === 'dot') {
        svg += `<circle cx="${r1(x + sw / 2)}" cy="${r1(cy)}" r="5" fill="${it.color}"/>`;
      } else {
        svg += `<rect x="${r1(x)}" y="${r1(cy - 5)}" width="${sw}" height="10" rx="2.5" fill="${it.color}"/>`;
      }
      svg += text(x + sw + 5, cy, it.name, { size: FS_LEGEND, color: '#334155' });
      x += w + gap;
    });
  });
  return { svg, height: rows.length * lineH + 6 };
}

/* ------------------------------------------------------------------ */
/* 直角坐标系公共框架                                                   */
/* ------------------------------------------------------------------ */

function hasData(series) {
  return (series || []).some((s) => (s.data || []).some((v) => num(v) !== null));
}

function buildFrame(opts) {
  const { categories, height, legendItems, yUnit, axis, rightAxis, rightUnit } = opts;
  const lg = legend(legendItems, 4, W);
  const unitRow = yUnit || rightUnit ? 18 : 0;
  const top = 6 + lg.height + unitRow + 6;
  const leftW = Math.max(...axis.ticks.map((t) => textWidth(axisLabel(t), FS_TICK))) + 8;
  const rightW = rightAxis ? Math.max(...rightAxis.ticks.map((t) => textWidth(axisLabel(t), FS_TICK))) + 8 : 10;
  const x0 = leftW + 2;
  const x1 = W - rightW;
  const n = categories.length;
  const slot = (x1 - x0) / Math.max(1, n);
  // 横轴标签策略：放得下直接显示；非时间短标签（且 ≤8 项）过长时两行折行，时间序列则自动抽稀
  const maxLabelW = Math.max(...categories.map((c) => textWidth(c, FS_TICK)), 1);
  const fits = maxLabelW + 4 <= slot;
  const looksLikeTime =
    categories.length > 8 ||
    categories.every((c) => /^(\d{1,2}月|\d{2,4}[-/年]\d{1,2}月?|Q[1-4]|第[一二三四]季度)$/.test(c));
  const wrapLabels = !fits && opts.labelMode === 'wrap' && !looksLikeTime && slot >= FS_TICK * 1.8;
  const y1 = height - (wrapLabels ? 40 : 24);
  const y0 = top;
  const plotW = x1 - x0;
  const plotH = y1 - y0;
  const yOf = (v) => y1 - ((v - axis.lower) / (axis.upper - axis.lower || 1)) * plotH;
  const yOfR = rightAxis ? (v) => y1 - ((v - rightAxis.lower) / (rightAxis.upper - rightAxis.lower || 1)) * plotH : null;
  const xOf = (i) => x0 + slot * i + slot / 2;

  let svg = lg.svg;
  if (yUnit) svg += text(x0 - 6, 6 + lg.height + 8, `单位：${yUnit}`, { size: FS_TICK, color: TICK });
  if (rightUnit) svg += text(x1 + 6, 6 + lg.height + 8, rightUnit, { size: FS_TICK, color: TICK, anchor: 'end' });

  axis.ticks.forEach((t, i) => {
    const y = yOf(t);
    svg +=
      i === 0
        ? `<line x1="${r1(x0)}" y1="${r1(y)}" x2="${r1(x1)}" y2="${r1(y)}" stroke="${AXIS}" stroke-width="1"/>`
        : `<line x1="${r1(x0)}" y1="${r1(y)}" x2="${r1(x1)}" y2="${r1(y)}" stroke="${GRID}" stroke-width="1" stroke-dasharray="3 3"/>`;
    svg += text(x0 - 6, y, axisLabel(t), { anchor: 'end' });
  });
  if (rightAxis) {
    rightAxis.ticks.forEach((t) => {
      svg += text(x1 + 6, yOfR(t), axisLabel(t), { anchor: 'start' });
    });
  }

  if (wrapLabels) {
    categories.forEach((c, i) => {
      const lines = splitTwoLines(c, slot - 2, FS_TICK);
      lines.forEach((ln, li) => {
        svg += text(xOf(i), y1 + 13 + li * 15, ln, { anchor: 'middle' });
      });
    });
  } else {
    const every = Math.max(1, Math.ceil((maxLabelW + 6) / slot));
    categories.forEach((c, i) => {
      const isLast = i === n - 1;
      if (i % every !== 0 && !(isLast && (n - 1) % every >= every * 0.75)) return;
      svg += text(xOf(i), y1 + 13, truncate(c, slot * every - 2, FS_TICK), { anchor: 'middle' });
    });
  }

  return { svg, x0, x1, y0, y1, plotW, plotH, slot, xOf, yOf, yOfR };
}

function linePath(points) {
  let d = '';
  let pen = false;
  points.forEach((p) => {
    if (!p) {
      pen = false;
      return;
    }
    d += `${pen ? 'L' : 'M'}${r1(p[0])},${r1(p[1])}`;
    pen = true;
  });
  return d;
}

function areaPaths(points, baseY) {
  // 按空值切段，每段生成闭合面积
  const segs = [];
  let cur = [];
  points.forEach((p) => {
    if (p) cur.push(p);
    else if (cur.length) {
      segs.push(cur);
      cur = [];
    }
  });
  if (cur.length) segs.push(cur);
  return segs
    .filter((s) => s.length > 1)
    .map((s) => `M${r1(s[0][0])},${r1(baseY)}` + s.map((p) => `L${r1(p[0])},${r1(p[1])}`).join('') + `L${r1(s[s.length - 1][0])},${r1(baseY)}Z`);
}

function highlightGuide(f, idx, count) {
  if (!Number.isInteger(idx) || idx < 0 || idx >= count) return '';
  const hx = f.xOf(idx);
  return `<line x1="${r1(hx)}" y1="${r1(f.y0)}" x2="${r1(hx)}" y2="${r1(f.y1)}" stroke="#94A3B8" stroke-width="1.2" stroke-dasharray="3 3"/>`;
}

function renderLine(points, color, opts) {
  const o = opts || {};
  let svg = '';
  if (o.area && !o.dashed) {
    areaPaths(points, o.baseY).forEach((d) => {
      svg += `<path d="${d}" fill="url(#${o.gradId})" stroke="none"/>`;
    });
  }
  const dashAttr = o.dashed ? ' stroke-dasharray="5 3"' : '';
  const sw = o.dashed ? '1.8' : '2.2';
  svg += `<path d="${linePath(points)}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"${dashAttr}/>`;
  const showDots = (!o.dashed || o.showDots) && points.filter(Boolean).length <= 24;
  const hi = Number.isInteger(o.highlightIndex) ? o.highlightIndex : -1;
  if (showDots) {
    points.forEach((p, idx) => {
      if (p && idx !== hi) {
        svg += `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="2.6" fill="#FFFFFF" stroke="${color}" stroke-width="1.6"/>`;
      }
    });
  }
  if (hi >= 0 && points[hi]) {
    const hp = points[hi];
    svg += `<circle cx="${r1(hp[0])}" cy="${r1(hp[1])}" r="6.8" fill="${color}" fill-opacity="0.18"/>`;
    svg += `<circle cx="${r1(hp[0])}" cy="${r1(hp[1])}" r="4.2" fill="#FFFFFF" stroke="${color}" stroke-width="2.4"/>`;
  }
  return svg;
}

function gradientDef(id, color) {
  return (
    `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="${color}" stop-opacity="0.26"/>` +
    `<stop offset="100%" stop-color="${color}" stop-opacity="0.02"/>` +
    '</linearGradient>'
  );
}

function barRect(x, yTop, w, yBase, color) {
  let h = yBase - yTop;
  let y = yTop;
  if (h < 0) {
    y = yBase;
    h = -h;
  }
  if (h > 0 && h < 1.5) {
    if (yTop <= yBase) y = yBase - 1.5;
    h = 1.5;
  }
  if (h <= 0) return '';
  const rx = Math.min(2.5, w / 3, h / 2);
  return `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="${r1(rx)}" fill="${color}"/>`;
}

/* ------------------------------------------------------------------ */
/* 1. 折线图                                                           */
/* ------------------------------------------------------------------ */

/**
 * @param {{ categories: string[], series: Array<{name:string,color?:string,data:number[],dashed?:boolean}>, height?: number, yUnit?: string, balancedAxis?: boolean, showArea?: boolean, highlightIndex?: number }} opts
 */
function buildLineChart(opts) {
  const o = opts || {};
  const categories = (o.categories || []).map(String);
  const rawSeries = Array.isArray(o.series) ? o.series : o.series ? [o.series] : [];
  const series = rawSeries.filter(Boolean);
  if (!categories.length || !hasData(series)) return '';
  const height = o.height || 230;
  const all = [];
  series.forEach((s) => (s.data || []).forEach((v) => all.push(num(v))));
  const axis = o.balancedAxis ? balancedAxis(all) : zeroAxis(all);
  const legendItems = series.length > 1 || (series[0] && series[0].name)
    ? series.map((s, i) => ({ name: s.name, color: colorAt(i, s.color), shape: 'line', dashed: Boolean(s.dashed) }))
    : [];
  const f = buildFrame({ categories, height, legendItems, yUnit: o.yUnit, axis });
  const hi = Number.isInteger(o.highlightIndex) ? o.highlightIndex : -1;
  let defs = '';
  let body = f.svg + highlightGuide(f, hi, categories.length);
  series.forEach((s, si) => {
    const color = colorAt(si, s.color);
    const pts = categories.map((_, i) => {
      const v = num((s.data || [])[i]);
      return v === null ? null : [f.xOf(i), f.yOf(Math.max(axis.lower, Math.min(axis.upper, v)))];
    });
    const gradId = `lg${si}`;
    const useArea = Boolean(o.showArea && !s.dashed);
    if (useArea) defs += gradientDef(gradId, color);
    body += renderLine(pts, color, {
      area: useArea,
      baseY: f.y1,
      gradId,
      dashed: Boolean(s.dashed),
      highlightIndex: hi,
    });
  });
  return wrap(W, height, body, defs);
}

/* ------------------------------------------------------------------ */
/* 2. 双轴复合走势图（左轴面积/折线/柱 + 右轴柱/折线，支持虚线与高亮）     */
/* ------------------------------------------------------------------ */

/**
 * @param {{ categories: string[], leftSeries: Array<{name,color?,data,type?:'area'|'line'|'bar',dashed?:boolean}>, rightSeries: Array<{name,color?,data,type?:'bar'|'line',dashed?:boolean}>, height?: number, leftUnit?: string, rightUnit?: string, leftBalanced?: boolean, highlightIndex?: number }} opts
 */
function buildDualAxisChart(opts) {
  const o = opts || {};
  const categories = (o.categories || []).map(String);
  const left = (Array.isArray(o.leftSeries) ? o.leftSeries : o.leftSeries ? [o.leftSeries] : []).filter(Boolean);
  const right = (Array.isArray(o.rightSeries) ? o.rightSeries : o.rightSeries ? [o.rightSeries] : []).filter(Boolean);
  if (!categories.length || (!hasData(left) && !hasData(right))) return '';
  const height = o.height || 250;
  const leftVals = [];
  left.forEach((s) => (s.data || []).forEach((v) => leftVals.push(num(v))));
  const rightVals = [];
  right.forEach((s) => (s.data || []).forEach((v) => rightVals.push(num(v))));

  const leftHasBars = left.some((s) => s.type === 'bar');
  const useLeftBalanced = o.leftBalanced === true || (o.leftBalanced !== false && !leftHasBars);
  const axis = useLeftBalanced ? balancedAxis(leftVals) : zeroAxis(leftVals);

  const rAxisRaw = zeroAxis(rightVals);
  const tickCount = Math.max(2, axis.ticks.length);
  const rStep = (rAxisRaw.upper - rAxisRaw.lower) / (tickCount - 1);
  const rightAxis = {
    lower: rAxisRaw.lower,
    upper: rAxisRaw.upper,
    ticks: Array.from({ length: tickCount }, (_, k) => Number((rAxisRaw.lower + rStep * k).toFixed(4))),
  };

  const leftColors = ['#2563EB', '#94A3B8', '#10B981', '#F59E0B'];
  const rightColors = ['#EF4444', '#F59E0B', '#10B981', BRONZE];
  const legendItems = left
    .map((s, i) => ({
      name: s.name,
      color: s.color || leftColors[i % leftColors.length],
      shape: s.type === 'bar' ? 'bar' : 'line',
      dashed: Boolean(s.dashed),
    }))
    .concat(
      right.map((s, i) => ({
        name: s.name,
        color: s.color || rightColors[i % rightColors.length],
        shape: s.type === 'line' ? 'line' : 'bar',
        dashed: Boolean(s.dashed),
      }))
    );

  const f = buildFrame({
    categories,
    height,
    legendItems,
    yUnit: o.leftUnit || '',
    rightUnit: o.rightUnit || '',
    axis,
    rightAxis: hasData(right) ? rightAxis : null,
  });
  const hi = Number.isInteger(o.highlightIndex) ? o.highlightIndex : -1;
  let defs = '';
  let body = f.svg + highlightGuide(f, hi, categories.length);

  // 1) 左轴柱（如新招绿柱 + 流失琥珀柱，或单在岗柱）
  const leftBars = left.filter((s) => s.type === 'bar');
  if (leftBars.length) {
    const groupW = Math.min(f.slot * 0.66, leftBars.length * 14);
    const bw = groupW / leftBars.length;
    const base = f.yOf(Math.max(axis.lower, 0));
    leftBars.forEach((s, bi) => {
      const color = s.color || leftColors[left.indexOf(s) % leftColors.length];
      categories.forEach((_, i) => {
        const v = num((s.data || [])[i]);
        if (v === null || v === 0) return;
        const x = f.xOf(i) - groupW / 2 + bi * bw;
        const clamped = Math.max(axis.lower, Math.min(axis.upper, v));
        body += barRect(x + 0.5, f.yOf(clamped), bw - 1, base, color);
      });
    });
  }

  // 2) 右轴柱（如缺工红柱）
  const rightBars = right.filter((s) => s.type !== 'line');
  if (rightBars.length && f.yOfR) {
    const groupW = Math.min(f.slot * 0.6, rightBars.length * 12);
    const bw = groupW / rightBars.length;
    const base = f.yOfR(Math.max(rightAxis.lower, 0));
    rightBars.forEach((s, bi) => {
      const color = s.color || rightColors[right.indexOf(s) % rightColors.length];
      categories.forEach((_, i) => {
        const v = num((s.data || [])[i]);
        if (v === null || v === 0) return;
        const x = f.xOf(i) - groupW / 2 + bi * bw;
        body += barRect(x + 0.5, f.yOfR(v), bw - 1, base, color);
      });
    });
  }

  // 3) 左轴面积/折线（支持实线与虚线，如当年实线 + 上年同期灰色虚线）
  left
    .filter((s) => s.type !== 'bar')
    .forEach((s, si) => {
      const color = s.color || leftColors[left.indexOf(s) % leftColors.length];
      const pts = categories.map((_, i) => {
        const v = num((s.data || [])[i]);
        return v === null ? null : [f.xOf(i), f.yOf(Math.max(axis.lower, Math.min(axis.upper, v)))];
      });
      const gradId = `dl${si}`;
      const area = s.type !== 'line' && !s.dashed;
      if (area) defs += gradientDef(gradId, color);
      body += renderLine(pts, color, {
        area,
        baseY: f.y1,
        gradId,
        dashed: Boolean(s.dashed),
        highlightIndex: hi,
      });
    });

  // 4) 右轴折线（如供需剪刀差缺工红线、净增折线、平均缺工琥珀线）
  right
    .filter((s) => s.type === 'line')
    .forEach((s) => {
      if (!f.yOfR) return;
      const color = s.color || rightColors[right.indexOf(s) % rightColors.length];
      const pts = categories.map((_, i) => {
        const v = num((s.data || [])[i]);
        return v === null ? null : [f.xOf(i), f.yOfR(v)];
      });
      body += renderLine(pts, color, {
        dashed: Boolean(s.dashed),
        highlightIndex: hi,
      });
    });

  return wrap(W, height, body, defs);
}

/* ------------------------------------------------------------------ */
/* 3. 分组柱状图                                                        */
/* ------------------------------------------------------------------ */

/**
 * @param {{ categories: string[], series: Array<{name,color?,data:number[]}>, height?: number, yUnit?: string, balancedAxis?: boolean, showValues?: boolean }} opts
 */
function buildGroupedBarChart(opts) {
  const o = opts || {};
  const categories = (o.categories || []).map(String);
  const rawSeries = Array.isArray(o.series) ? o.series : o.series ? [o.series] : [];
  const series = rawSeries.filter(Boolean);
  if (!categories.length || !hasData(series)) return '';
  const height = o.height || 230;
  const all = [];
  series.forEach((s) => (s.data || []).forEach((v) => all.push(num(v))));
  const axis = o.balancedAxis ? balancedAxis(all) : zeroAxis(all);
  const legendItems = series.length > 1 ? series.map((s, i) => ({ name: s.name, color: colorAt(i, s.color) })) : [];
  const f = buildFrame({ categories, height, legendItems, yUnit: o.yUnit, axis, labelMode: o.labelMode || 'wrap' });
  let body = f.svg;
  const groupW = Math.min(f.slot * 0.68, series.length * 18);
  const bw = groupW / series.length;
  const base = f.yOf(Math.max(axis.lower, 0));
  const showValues = o.showValues !== undefined ? o.showValues : series.length * categories.length <= 8;
  series.forEach((s, si) => {
    const color = colorAt(si, s.color);
    categories.forEach((_, i) => {
      const v = num((s.data || [])[i]);
      if (v === null) return;
      const x = f.xOf(i) - groupW / 2 + si * bw;
      const clamped = Math.max(axis.lower, Math.min(axis.upper, v));
      body += barRect(x + 0.6, f.yOf(clamped), bw - 1.2, base, color);
      if (showValues && v !== 0) {
        body += text(x + bw / 2, f.yOf(clamped) - 9, formatNum(v), { anchor: 'middle', color: '#334155', size: FS_TICK });
      }
    });
  });
  return wrap(W, height, body);
}

/* ------------------------------------------------------------------ */
/* 4. 堆叠柱状图                                                        */
/* ------------------------------------------------------------------ */

/**
 * @param {{ categories: string[], series: Array<{name,color?,data:number[]}>, height?: number, yUnit?: string }} opts
 */
function buildStackedBarChart(opts) {
  const o = opts || {};
  const categories = (o.categories || []).map(String);
  const rawSeries = Array.isArray(o.series) ? o.series : o.series ? [o.series] : [];
  const series = rawSeries.filter(Boolean);
  if (!categories.length || !hasData(series)) return '';
  const height = o.height || 240;
  const totals = categories.map((_, i) => series.reduce((sum, s) => sum + Math.max(0, num((s.data || [])[i]) || 0), 0));
  const axis = zeroAxis(totals);
  const legendItems = series.map((s, i) => ({ name: s.name, color: colorAt(i, s.color) }));
  const f = buildFrame({ categories, height, legendItems, yUnit: o.yUnit, axis, labelMode: o.labelMode || 'wrap' });
  let body = f.svg;
  const bw = Math.min(f.slot * 0.56, 24);
  categories.forEach((_, i) => {
    let acc = 0;
    const x = f.xOf(i) - bw / 2;
    series.forEach((s, si) => {
      const v = Math.max(0, num((s.data || [])[i]) || 0);
      if (!v) return;
      const yBase = f.yOf(acc);
      const yTop = f.yOf(acc + v);
      const h = Math.max(1, yBase - yTop);
      body += `<rect x="${r1(x)}" y="${r1(yBase - h)}" width="${r1(bw)}" height="${r1(h)}" fill="${colorAt(si, s.color)}"/>`;
      acc += v;
    });
    if (acc > 0 && categories.length <= 8) {
      body += text(f.xOf(i), f.yOf(acc) - 9, formatNum(acc), { anchor: 'middle', color: '#334155' });
    }
  });
  return wrap(W, height, body);
}

/* ------------------------------------------------------------------ */
/* 5. 横向柱状图（乡镇/行业排行）                                       */
/* ------------------------------------------------------------------ */

/**
 * @param {{ items: Array<{label:string,value:number,subLabel?:string,color?:string}>, height?: number, color?: string, unit?: string }} opts
 */
function buildHorizontalBarChart(opts) {
  const o = opts || {};
  const items = (o.items || []).filter((it) => it && num(it.value) !== null);
  if (!items.length) return '';
  const unit = o.unit === undefined ? '人' : o.unit;
  const baseColor = o.color || NAVY;
  const hasSub = items.some((it) => it.subLabel);
  const rowH = hasSub ? 40 : 30;
  const padT = 6;
  const height = Math.max(o.height || 0, padT * 2 + rowH * items.length);
  const labelW = Math.min(96, Math.max(...items.map((it) => textWidth(it.label, FS_TICK))) + 6);
  const valueTexts = items.map((it) => `${formatNum(it.value)}${unit}`);
  const valueW = Math.max(...valueTexts.map((t) => textWidth(t, FS_TICK))) + 8;
  const x0 = labelW + 4;
  const trackW = W - x0 - valueW - 2;
  const maxV = Math.max(...items.map((it) => Math.max(0, num(it.value))), 1);
  const rowStep = (height - padT * 2) / items.length;
  let body = '';
  items.forEach((it, i) => {
    const cy = padT + rowStep * i + rowStep / 2;
    const barCy = hasSub ? cy - 6 : cy;
    body += text(labelW, barCy, truncate(it.label, labelW - 4, FS_TICK), { anchor: 'end', color: '#334155' });
    if (hasSub && it.subLabel) {
      body += text(x0, cy + 11, truncate(it.subLabel, trackW + valueW, FS_TICK), { color: '#94A3B8' });
    }
    const bh = 10;
    body += `<rect x="${r1(x0)}" y="${r1(barCy - bh / 2)}" width="${r1(trackW)}" height="${bh}" rx="5" fill="#F1F5F9"/>`;
    const v = Math.max(0, num(it.value));
    const w = v > 0 ? Math.max(4, (v / maxV) * trackW) : 0;
    if (w > 0) {
      body += `<rect x="${r1(x0)}" y="${r1(barCy - bh / 2)}" width="${r1(w)}" height="${bh}" rx="5" fill="${it.color || baseColor}"/>`;
    }
    body += text(x0 + trackW + 6, barCy, valueTexts[i], { color: INK, weight: 600 });
  });
  return wrap(W, height, body);
}

/* ------------------------------------------------------------------ */
/* 6. 空心圆环图                                                        */
/* ------------------------------------------------------------------ */

function arcPath(cx, cy, rO, rI, a0, a1) {
  const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(rO, a0);
  const [x1, y1] = p(rO, a1);
  const [x2, y2] = p(rI, a1);
  const [x3, y3] = p(rI, a0);
  return (
    `M${r1(x0)},${r1(y0)}A${rO},${rO} 0 ${large} 1 ${r1(x1)},${r1(y1)}` +
    `L${r1(x2)},${r1(y2)}A${rI},${rI} 0 ${large} 0 ${r1(x3)},${r1(y3)}Z`
  );
}

/**
 * @param {{ slices: Array<{name:string,value:number,color?:string}>, centerTitle?: string, centerValue?: string, height?: number }} opts
 */
function buildDonutChart(opts) {
  const o = opts || {};
  const slices = (o.slices || []).filter((s) => s && num(s.value) !== null && num(s.value) > 0);
  if (!slices.length) return '';
  const total = slices.reduce((s, x) => s + num(x.value), 0);
  const rO = 78;
  const rI = 52;
  const cx = W / 2;
  const cy = rO + 10;
  let body = '';
  let a = 0;
  slices.forEach((s, i) => {
    const color = colorAt(i, s.color);
    const frac = num(s.value) / total;
    if (frac >= 0.9999) {
      body += `<circle cx="${cx}" cy="${cy}" r="${(rO + rI) / 2}" fill="none" stroke="${color}" stroke-width="${rO - rI}"/>`;
    } else {
      const a1 = a + frac * Math.PI * 2;
      body += `<path d="${arcPath(cx, cy, rO, rI, a, a1)}" fill="${color}" stroke="#FFFFFF" stroke-width="2"/>`;
      a = a1;
    }
  });
  const title = o.centerTitle === undefined ? '总用工' : o.centerTitle;
  const value = o.centerValue === undefined || o.centerValue === '' ? formatNum(total) : String(o.centerValue);
  if (title) body += text(cx, cy - 12, title, { anchor: 'middle', color: TICK, size: 13 });
  body += text(cx, cy + 10, value, { anchor: 'middle', color: NAVY, size: value.length > 8 ? 17 : 21, weight: 700 });

  // 双列图例
  const legendTop = cy + rO + 18;
  const colW = (W - 24) / 2;
  const rowH = 24;
  slices.forEach((s, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 12 + col * colW;
    const yc = legendTop + row * rowH + rowH / 2;
    const pct = `${((num(s.value) / total) * 100).toFixed(1)}%`;
    const pctW = textWidth(pct, FS_LEGEND);
    body += `<rect x="${r1(x)}" y="${r1(yc - 5)}" width="10" height="10" rx="2.5" fill="${colorAt(i, s.color)}"/>`;
    body += text(x + 15, yc, truncate(s.name, colW - 30 - pctW, FS_LEGEND), { color: '#334155', size: FS_LEGEND });
    body += text(x + colW - 10, yc, pct, { anchor: 'end', color: INK, size: FS_LEGEND, weight: 600 });
  });
  const needed = legendTop + Math.ceil(slices.length / 2) * rowH + 6;
  return wrap(W, Math.max(o.height || 270, needed), body);
}

/* ------------------------------------------------------------------ */
/* 7. 矩形树图（squarified）                                            */
/* ------------------------------------------------------------------ */

function worst(row, side) {
  const s = row.reduce((a, b) => a + b.area, 0);
  const mx = Math.max(...row.map((r) => r.area));
  const mn = Math.min(...row.map((r) => r.area));
  const s2 = s * s;
  const w2 = side * side;
  return Math.max((w2 * mx) / s2, s2 / (w2 * mn));
}

function squarify(nodes, rect) {
  const out = [];
  let { x, y, w, h } = rect;
  let rest = nodes.slice();
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst(row.concat(rest[i]), side) <= worst(row, side)) {
      row.push(rest[i]);
      i += 1;
    }
    rest = rest.slice(i);
    const sum = row.reduce((a, b) => a + b.area, 0);
    if (w >= h) {
      const cw = sum / h;
      let cy = y;
      row.forEach((n) => {
        const ch = n.area / cw;
        out.push({ node: n, x, y: cy, w: cw, h: ch });
        cy += ch;
      });
      x += cw;
      w -= cw;
    } else {
      const ch = sum / w;
      let cx = x;
      row.forEach((n) => {
        const cw2 = n.area / ch;
        out.push({ node: n, x: cx, y, w: cw2, h: ch });
        cx += cw2;
      });
      y += ch;
      h -= ch;
    }
  }
  return out;
}

/**
 * @param {{ items: Array<{name:string,value:number,subText?:string,color?:string}>, height?: number, unit?: string }} opts
 */
function buildTreemapChart(opts) {
  const o = opts || {};
  const unit = o.unit === undefined ? '人' : o.unit;
  const items = (o.items || [])
    .filter((it) => it && num(it.value) > 0)
    .sort((a, b) => num(b.value) - num(a.value));
  if (!items.length) return '';
  const height = o.height || 300;
  const total = items.reduce((s, it) => s + num(it.value), 0);
  const area = W * height;
  const nodes = items.map((it, i) => ({
    it,
    i,
    area: (num(it.value) / total) * area,
  }));
  const cells = squarify(nodes, { x: 0, y: 0, w: W, h: height });
  let body = '';
  cells.forEach(({ node, x, y, w, h }) => {
    const { it, i } = node;
    const ladderIdx = Math.min(BLUE_LADDER.length - 1, Math.floor((i / Math.max(1, items.length)) * BLUE_LADDER.length));
    const color = it.color || BLUE_LADDER[ladderIdx];
    const gx = x + 1;
    const gy = y + 1;
    const gw = Math.max(0, w - 2);
    const gh = Math.max(0, h - 2);
    body += `<rect x="${r1(gx)}" y="${r1(gy)}" width="${r1(gw)}" height="${r1(gh)}" rx="4" fill="${color}"/>`;
    if (gw >= 40 && gh >= 22) {
      const name = truncate(it.name, gw - 10, 13);
      const showVal = gh >= 40;
      const ty = showVal ? gy + gh / 2 - 8 : gy + gh / 2;
      body += text(gx + gw / 2, ty, name, { anchor: 'middle', color: '#FFFFFF', size: 13, weight: 700 });
      if (showVal) {
        const sub = it.subText || `${formatNum(it.value)}${unit}`;
        body += text(gx + gw / 2, ty + 17, truncate(sub, gw - 10, 13), { anchor: 'middle', color: '#E0F2FE', size: 13 });
      }
    }
  });
  return wrap(W, height, body);
}

/* ------------------------------------------------------------------ */
/* 8. 雷达图                                                           */
/* ------------------------------------------------------------------ */

/**
 * @param {{ indicators: Array<{name:string,max?:number}>, series: Array<{name:string,color?:string,values:number[]}>, height?: number }} opts
 */
function buildRadarChart(opts) {
  const o = opts || {};
  const indicators = (o.indicators || []).filter(Boolean);
  const series = (o.series || []).filter((s) => s && (s.values || []).some((v) => num(v) !== null));
  if (indicators.length < 3 || !series.length) return '';
  const height = o.height || 270;
  const lg = legend(series.map((s, i) => ({ name: s.name, color: colorAt(i, s.color), shape: 'dot' })), 4, W);
  const top = 6 + lg.height;
  const avail = height - top - 8;
  const labelPad = 30;
  const R = Math.max(40, Math.min(W / 2 - 62, avail / 2 - labelPad / 2 - 4));
  const cx = W / 2;
  const cy = top + avail / 2 + 2;
  const n = indicators.length;
  const ang = (k) => (Math.PI * 2 * k) / n;
  const pt = (k, r) => [cx + r * Math.sin(ang(k)), cy - r * Math.cos(ang(k))];
  const maxOf = indicators.map((ind, k) => {
    const m = num(ind.max);
    if (m && m > 0) return m;
    return Math.max(1, ...series.map((s) => num((s.values || [])[k]) || 0));
  });
  let body = lg.svg;
  for (let level = 1; level <= 4; level += 1) {
    const r = (R * level) / 4;
    const poly = indicators.map((_, k) => pt(k, r).map(r1).join(',')).join(' ');
    body += `<polygon points="${poly}" fill="${level % 2 === 0 ? '#F8FAFC' : 'none'}" stroke="${GRID}" stroke-width="1"/>`;
  }
  indicators.forEach((ind, k) => {
    const [x, y] = pt(k, R);
    body += `<line x1="${cx}" y1="${r1(cy)}" x2="${r1(x)}" y2="${r1(y)}" stroke="${GRID}" stroke-width="1"/>`;
    const [lx, ly] = pt(k, R + 14);
    const sx = Math.sin(ang(k));
    const anchor = Math.abs(sx) < 0.2 ? 'middle' : sx > 0 ? 'start' : 'end';
    const dy = Math.cos(ang(k)) > 0.6 ? -4 : Math.cos(ang(k)) < -0.6 ? 6 : 0;
    body += text(lx, ly + dy, ind.name, { anchor, color: '#334155', size: 13 });
  });
  series.forEach((s, si) => {
    const color = colorAt(si, s.color);
    const pts = indicators.map((_, k) => {
      const v = Math.max(0, Math.min(maxOf[k], num((s.values || [])[k]) || 0));
      return pt(k, (v / maxOf[k]) * R);
    });
    body += `<polygon points="${pts.map((p) => p.map(r1).join(',')).join(' ')}" fill="${color}" fill-opacity="0.16" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
    pts.forEach((p) => {
      body += `<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="2.8" fill="#FFFFFF" stroke="${color}" stroke-width="1.6"/>`;
    });
  });
  return wrap(W, height, body);
}

/* ------------------------------------------------------------------ */
/* 5b. 横向堆叠柱状图（左侧完整行业名不截断 + 右侧三色水平堆叠条）       */
/* ------------------------------------------------------------------ */

/**
 * @param {{ categories: string[], series: Array<{name:string,color?:string,data:number[]}>, height?: number, unit?: string }} opts
 */
function buildHorizontalStackedBarChart(opts) {
  const o = opts || {};
  const categories = (o.categories || []).map(String);
  const rawSeries = Array.isArray(o.series) ? o.series : o.series ? [o.series] : [];
  const series = rawSeries.filter(Boolean);
  if (!categories.length || !hasData(series)) return '';

  const unit = o.unit === undefined ? '人' : o.unit;
  const totals = categories.map((_, i) =>
    series.reduce((sum, s) => sum + Math.max(0, num((s.data || [])[i]) || 0), 0)
  );
  const maxTotal = Math.max(...totals, 0);
  if (maxTotal <= 0) return '';

  const legendItems = series.map((s, i) => ({ name: s.name, color: colorAt(i, s.color) }));
  const lg = legend(legendItems, 4, W);
  const padT = 8 + lg.height;
  const padB = 6;
  const rowH = 30;
  const height = Math.max(o.height || 0, padT + padB + rowH * categories.length);
  const rowStep = (height - padT - padB) / categories.length;

  // 左侧留足空间完整展示 8~9 个汉字行业名，不随意截断
  const maxCatW = Math.max(...categories.map((c) => textWidth(c, FS_TICK)), 40);
  const labelW = Math.min(126, maxCatW + 6);
  const valueTexts = totals.map((t) => `${formatNum(t)}${unit}`);
  const valueW = Math.max(...valueTexts.map((t) => textWidth(t, FS_TICK))) + 8;
  const x0 = labelW + 6;
  const trackW = Math.max(60, W - x0 - valueW - 2);
  const bh = 12;

  let defs = '';
  let body = lg.svg;
  categories.forEach((cat, i) => {
    const cy = padT + rowStep * i + rowStep / 2;
    const by = cy - bh / 2;
    body += text(labelW, cy, truncate(cat, labelW - 2, FS_TICK), { anchor: 'end', color: '#334155' });
    body += `<rect x="${r1(x0)}" y="${r1(by)}" width="${r1(trackW)}" height="${bh}" rx="6" fill="#F1F5F9"/>`;

    const total = totals[i];
    if (total > 0) {
      const totalBarW = Math.max(6, (total / maxTotal) * trackW);
      const clipId = `hsb${i}`;
      defs += `<clipPath id="${clipId}"><rect x="${r1(x0)}" y="${r1(by)}" width="${r1(totalBarW)}" height="${bh}" rx="6"/></clipPath>`;
      let segSvg = '';
      let accX = x0;
      series.forEach((s, si) => {
        const v = Math.max(0, num((s.data || [])[i]) || 0);
        if (!v) return;
        const sw = (v / total) * totalBarW;
        segSvg += `<rect x="${r1(accX)}" y="${r1(by)}" width="${r1(sw + 0.4)}" height="${bh}" fill="${colorAt(si, s.color)}"/>`;
        accX += sw;
      });
      body += `<g clip-path="url(#${clipId})">${segSvg}</g>`;
    }
    body += text(x0 + trackW + 6, cy, valueTexts[i], { color: INK, weight: 600 });
  });

  return wrap(W, height, body, defs);
}

module.exports = {
  PALETTE,
  BLUE_LADDER,
  NAVY,
  BRONZE,
  formatNum,
  buildLineChart,
  buildDualAxisChart,
  buildGroupedBarChart,
  buildStackedBarChart,
  buildHorizontalBarChart,
  buildHorizontalStackedBarChart,
  buildDonutChart,
  buildTreemapChart,
  buildRadarChart,
};

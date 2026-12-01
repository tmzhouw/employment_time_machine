/**
 * 天门市企业用工时序监测平台 · 明快政务皇家蓝图表配色规范
 * 保持线上版（data.tmjyj.com）通透明亮的视觉活力，同时统一全站语义色与可读对比度
 */

export const GOV_CHART_COLORS = {
    // 核心业务语义色（明快高饱和）
    employment: '#3B82F6',      // 在岗规模 / 存量人数（明快钴蓝）
    employmentLight: '#0EA5E9', // 乡镇/次级规模分布（晴空蓝）
    recruited: '#10B981',       // 新招 / 稳岗扩岗（翡翠绿）
    growth: '#059669',          // 正向净增（深翠绿）
    turnover: '#F59E0B',        // 人员流失 / 流动预警（亮琥珀橙）
    shortage: '#EF4444',        // 缺工折线 / 红名单预警（鲜亮警示红）
    shortageBar: '#F97316',     // 堆叠柱状图缺工段（活力亮橙）
    baseline: '#94A3B8',        // 往年同期 / 基准线（柔和灰蓝）
    gold: '#D97706',            // 重点强调

    // 人才结构三分类（告别芭比粉与暗沉黑蓝，采用清爽蓝青绿三色）
    talent: {
        general: '#3B82F6',     // 普工/操作工（钴蓝）
        tech: '#0EA5E9',        // 技能人才/技工（晴空青蓝）
        mgmt: '#10B981',        // 管理/销售人才（翡翠绿）
    },

    // 多系列/年份/分类对比色板
    series: [
        '#2563EB',
        '#10B981',
        '#F59E0B',
        '#0EA5E9',
        '#EF4444',
        '#64748B',
    ],

    // 缺工率 / 流失率四级健康度色阶（用于 Treemap，明亮通透不压抑）
    severity: {
        healthy: '#2563EB',     // 稳定健康（皇家亮蓝）
        normal: '#0EA5E9',      // 轻度波动（晴空蓝）
        warning: '#F59E0B',     // 中度关注（琥珀亮橙）
        critical: '#EF4444',    // 重点预警（鲜亮警示红）
    },
} as const;

export const GOV_AXIS_STYLE = {
    tick: { fontSize: 12, fill: '#475569', fontWeight: 500 },
    tickMobile: { fontSize: 11, fill: '#64748B' },
    gridStroke: '#E2E8F0',
    cursorFill: '#F1F5F9',
} as const;

export const GOV_TOOLTIP_STYLE = {
    backgroundColor: '#FFFFFF',
    borderRadius: '10px',
    border: '1px solid #E2E8F0',
    boxShadow: '0 10px 15px -3px rgba(15, 23, 42, 0.08), 0 4px 6px -4px rgba(15, 23, 42, 0.04)',
    padding: '10px 14px',
    fontSize: '13px',
    color: '#0F172A',
} as const;

/**
 * 为非零正数柱状条提供最小可见像素（默认 5px），而 0 值严格保持 0px，
 * 杜绝“明明有数字但在柱状图/排行图上高度为 0 看不见”的视觉误导。
 */
export function nonZeroBarMinSize(value: unknown): number {
    const num = Number(value);
    return Number.isFinite(num) && num > 0 ? 5 : 0;
}

const NICE_AXIS_STEPS = [
    1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 1500, 2000, 2500, 5000,
    10000, 15000, 20000, 25000, 50000, 100000,
];

function pickNiceIntegerStep(minStep: number): number {
    for (const s of NICE_AXIS_STEPS) {
        if (s >= minStep) return s;
    }
    const exp = Math.pow(10, Math.floor(Math.log10(Math.max(1, minStep))));
    return Math.ceil(minStep / exp) * exp;
}

/**
 * 针对「在岗人数 / 存量规模」等平稳时序指标生成均衡的 5 档整数刻度（4 个等距区间）：
 * 1. 杜绝 domain=['auto','auto'] 把最小值压在底线导致柱高为 0（看起来像 0 人）；
 * 2. 强制总跨度至少为最大值的 ~24%，杜绝 1544 vs 1546（仅差 2 人）被夸大成天壤之别；
 * 3. 全程采用规整整数步长，杜绝人头数坐标轴出现 1,544.5 等半个人小数刻度。
 */
export function computeBalancedStockAxis(values: Array<number | null | undefined>): {
    domain: [number, number];
    ticks: number[];
} {
    const positives = (values || [])
        .map((v) => Number(v))
        .filter((v) => Number.isFinite(v) && v > 0);

    if (positives.length === 0) {
        return { domain: [0, 100], ticks: [0, 25, 50, 75, 100] };
    }

    const minVal = Math.min(...positives);
    const maxVal = Math.max(...positives);

    // 小基数（<= 12 人）或大幅波动（最小值低于最大值 60%）：从 0 起算生成规整 5 档整数刻度
    if (maxVal <= 12 || minVal < maxVal * 0.6) {
        const step = pickNiceIntegerStep(Math.max(1, Math.ceil((maxVal * 1.08) / 4)));
        const upper = step * 4;
        return {
            domain: [0, upper],
            ticks: [0, step, step * 2, step * 3, upper],
        };
    }

    // 稳态存量区间：寻找最小规整步长 step，使：
    // - 顶部留出至少 2% 呼吸空间（upper >= maxVal * 1.02）
    // - 总跨度 4*step >= maxVal * 0.24（微幅波动不被过度放大）
    // - 最小值柱高至少占图高 35%（minVal - lower >= 4*step * 0.35，绝不贴底消失）
    const minRequiredStep = Math.max((maxVal * 0.24) / 4, (maxVal * 1.02 - minVal) / 2.6, 1);

    for (const step of NICE_AXIS_STEPS) {
        if (step < minRequiredStep) continue;
        const upper = Math.ceil((maxVal * 1.02) / step) * step;
        const lower = upper - step * 4;
        if (lower < 0) {
            const zeroStep = pickNiceIntegerStep(Math.ceil((maxVal * 1.08) / 4));
            return {
                domain: [0, zeroStep * 4],
                ticks: [0, zeroStep, zeroStep * 2, zeroStep * 3, zeroStep * 4],
            };
        }
        const minHeightRatio = (minVal - lower) / (step * 4);
        if (minHeightRatio >= 0.35) {
            return {
                domain: [lower, upper],
                ticks: [lower, lower + step, lower + step * 2, lower + step * 3, upper],
            };
        }
    }

    const fallbackStep = pickNiceIntegerStep(Math.ceil((maxVal * 1.08) / 4));
    return {
        domain: [0, fallbackStep * 4],
        ticks: [0, fallbackStep, fallbackStep * 2, fallbackStep * 3, fallbackStep * 4],
    };
}

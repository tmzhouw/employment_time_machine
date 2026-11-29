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

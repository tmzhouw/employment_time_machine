// "一主两新三支撑" industry policy order
// Shared between server and client components
export const INDUSTRY_POLICY_ORDER: string[] = [
    '纺织服装',       // 一主
    '生物医药化工',   // 两新
    '电子信息',       // 两新
    '装备制造',       // 三支撑
    '新能源新材料',   // 三支撑
    '农副产品深加工', // 三支撑
    '商贸物流',
    '其他',
];

// 天门市全辖区乡镇（街道、园区、农场）标准名录（按重点工业企业集聚度排序）
export const TIANMEN_TOWNS: string[] = [
    '侯口',
    '多祥',
    '岳口',
    '小板',
    '皂市',
    '竟陵',
    '杨林',
    '横林',
    '黄潭',
    '九真',
    '汪场',
    '蒋湖',
    '马湾',
    '干驿',
    '渔薪',
    '张港',
    '多宝',
    '石家河',
    '佛子山',
    '彭市',
    '胡市',
    '卢市',
    '拖市',
    '麻洋',
    '净潭',
    '沉湖',
    '其他',
];

/** 合并标准字典与数据库实有值，避免漏掉任何历史或新增选项 */
export function mergeStandardOptions(standard: string[], dynamic: string[] = []): string[] {
    const seen = new Set<string>();
    const result: string[] = [];
    const withoutOther = standard.filter((item) => item !== '其他');

    for (const item of withoutOther) {
        if (item && !seen.has(item)) {
            seen.add(item);
            result.push(item);
        }
    }
    for (const item of dynamic) {
        const trimmed = item?.trim();
        if (trimmed && trimmed !== '其他' && !seen.has(trimmed)) {
            seen.add(trimmed);
            result.push(trimmed);
        }
    }
    if (standard.includes('其他') || dynamic.includes('其他')) {
        result.push('其他');
    }
    return result;
}

export interface IndustryPolicyMeta {
    tag: '一主' | '两新' | '三支撑' | null;
    fullLabel: string | null;
    badgeClass: string;
}

const POLICY_MAP: Record<string, IndustryPolicyMeta> = {
    '纺织服装': {
        tag: '一主',
        fullLabel: '一主主导产业',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    '生物医药化工': {
        tag: '两新',
        fullLabel: '两新新兴产业',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    '电子信息': {
        tag: '两新',
        fullLabel: '两新新兴产业',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    '装备制造': {
        tag: '三支撑',
        fullLabel: '三支撑优势产业',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    },
    '新能源新材料': {
        tag: '三支撑',
        fullLabel: '三支撑优势产业',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    },
    '农副产品深加工': {
        tag: '三支撑',
        fullLabel: '三支撑优势产业',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    },
};

export function getIndustryPolicyMeta(industry?: string | null): IndustryPolicyMeta | null {
    if (!industry) return null;
    return POLICY_MAP[industry] || null;
}

/** Sort items by the "一主两新三支撑" policy order */
export function sortByIndustryPolicy<T extends { name: string }>(items: T[]): T[] {
    return [...items].sort((a, b) => {
        const idxA = INDUSTRY_POLICY_ORDER.indexOf(a.name);
        const idxB = INDUSTRY_POLICY_ORDER.indexOf(b.name);
        const orderA = idxA === -1 ? INDUSTRY_POLICY_ORDER.length : idxA;
        const orderB = idxB === -1 ? INDUSTRY_POLICY_ORDER.length : idxB;
        return orderA - orderB;
    });
}

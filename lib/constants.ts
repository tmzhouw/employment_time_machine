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

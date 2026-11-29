'use server';

import {
    getCompanyHistory,
    getCompanyInfo,
    getIndustryDetail,
    getTownDetail,
    getIndustryStats,
    getTownStats,
} from '@/lib/data';
import {
    requireGovViewerOrAdmin,
    maskPhone,
    canViewRawPhone,
} from '@/lib/auth';

export async function fetchCompanyHistoryAction(companyName: string) {
    const user = await requireGovViewerOrAdmin();
    const res = await getCompanyHistory(companyName);
    if (!res.info) return res;

    const canRevealPhone = canViewRawPhone(user, res.info.town, res.info.manager_id);
    return {
        ...res,
        info: {
            ...res.info,
            contact_phone: maskPhone(res.info.contact_phone),
            canRevealPhone,
        },
    };
}

export async function revealCompanyPhoneAction(
    companyName: string
): Promise<{ phone: string | null; error?: string }> {
    const user = await requireGovViewerOrAdmin();
    const res = await getCompanyInfo(companyName);
    if (!res?.info) {
        return { phone: null, error: '未找到企业档案' };
    }
    if (!canViewRawPhone(user, res.info.town, res.info.manager_id)) {
        return { phone: null, error: '当前账号无权查看完整联系方式' };
    }
    return { phone: res.info.contact_phone || '未登记' };
}

export async function fetchIndustryDetailAction(industryName: string) {
    await requireGovViewerOrAdmin();
    return await getIndustryDetail(industryName);
}

export async function fetchTownDetailAction(townName: string) {
    await requireGovViewerOrAdmin();
    return await getTownDetail(townName);
}

export async function fetchIndustryStatsAction(filters?: { town?: string }) {
    await requireGovViewerOrAdmin();
    return await getIndustryStats(filters);
}

export async function fetchTownStatsAction(filters?: { industry?: string }) {
    await requireGovViewerOrAdmin();
    return await getTownStats(filters);
}

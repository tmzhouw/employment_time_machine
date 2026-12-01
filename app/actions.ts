'use server';

import {
    getCompanyHistory,
    getCompanyInfo,
    getIndustryDetail,
    getTownDetail,
    getIndustryStats,
    getTownStats,
    queryPaginatedEnterprises,
    type EnterpriseQueryParams,
    type PaginatedEnterpriseResult,
    type CompanyHistoryResponse,
} from '@/lib/data';
import {
    requireGovViewerOrAdmin,
    maskPhone,
    canViewRawPhone,
} from '@/lib/auth';
import {
    checkCompanyHistoryAccess,
    checkAndAuditPhoneReveal,
    checkDrilldownOrPageRate,
} from '@/lib/security-guard';

export interface SecuredCompanyHistoryResponse extends CompanyHistoryResponse {
    quotaBlocked?: boolean;
    quotaMessage?: string;
}

export async function fetchCompanyHistoryAction(
    companyName: string
): Promise<SecuredCompanyHistoryResponse> {
    const user = await requireGovViewerOrAdmin();
    const cleanName = (companyName || '').trim();
    if (!cleanName) {
        return { info: null, history: [] };
    }

    const gate = await checkCompanyHistoryAccess(user, cleanName);
    if (!gate.allowed) {
        // 配额触顶时仅返回头部基础信息（不含逐月历史缺工序列），供弹窗温和展示提示
        const base = await getCompanyInfo(cleanName);
        return {
            info: base?.info
                ? {
                      ...base.info,
                      contact_phone: maskPhone(base.info.contact_phone),
                      canRevealPhone: false,
                  }
                : null,
            history: [],
            quotaBlocked: true,
            quotaMessage: gate.message,
        };
    }

    const res = await getCompanyHistory(cleanName);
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

    const gate = await checkAndAuditPhoneReveal(user, res.info.id, res.info.name);
    if (!gate.allowed) {
        return { phone: null, error: gate.message || '查看频率超限，请稍后再试' };
    }

    return { phone: res.info.contact_phone || '未登记' };
}

export async function fetchPaginatedEnterprisesAction(
    params: EnterpriseQueryParams
): Promise<{ data: PaginatedEnterpriseResult | null; error?: string }> {
    const user = await requireGovViewerOrAdmin();
    const rate = checkDrilldownOrPageRate(user);
    if (!rate.allowed) {
        return { data: null, error: rate.message };
    }
    const data = await queryPaginatedEnterprises({ ...params, pageSize: 20 });
    return { data };
}

export async function fetchIndustryDetailAction(industryName: string) {
    const user = await requireGovViewerOrAdmin();
    const rate = checkDrilldownOrPageRate(user);
    if (!rate.allowed) {
        throw new Error(rate.message);
    }
    return await getIndustryDetail(industryName);
}

export async function fetchTownDetailAction(townName: string) {
    const user = await requireGovViewerOrAdmin();
    const rate = checkDrilldownOrPageRate(user);
    if (!rate.allowed) {
        throw new Error(rate.message);
    }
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

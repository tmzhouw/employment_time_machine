import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { queryPaginatedEnterprises, getCompanyInfo, getFilterOptions } from '@/lib/data';
import { getSession, isGovOrAdminRole, maskPhone, canViewRawPhone } from '@/lib/auth';
import EnterpriseLibraryClient from '@/components/Analysis/EnterpriseLibraryClient';
import { EnterpriseDetailModal } from '@/components/TimeMachine/EnterpriseDetailModal';

export const dynamic = 'force-dynamic';

interface Props {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function EnterpriseLibraryPage({ searchParams }: Props) {
    const session = await getSession();
    if (!session?.user) redirect('/login?redirect=/analysis/enterprise');
    if (!isGovOrAdminRole(session.user.role)) redirect('/portal');

    // 服务端真分页：首屏仅下发第 1 页 20 家，绝不在 HTML 中暴露全库 291 家名单
    const [initialPageData, filterOptions] = await Promise.all([
        queryPaginatedEnterprises({ page: 1, pageSize: 20 }),
        getFilterOptions(),
    ]);

    const params = await searchParams;
    const selectedCompanyName = typeof params?.company === 'string' ? params.company : undefined;
    let selectedCompanyData = null;

    // 仅获取企业头部基础信息（脱敏电话），单企月度历史缺工序列统一由弹窗经 fetchCompanyHistoryAction 配额闸门加载
    if (selectedCompanyName) {
        const raw = await getCompanyInfo(selectedCompanyName);
        if (raw?.info) {
            selectedCompanyData = {
                ...raw,
                info: {
                    ...raw.info,
                    contact_phone: maskPhone(raw.info.contact_phone),
                    canRevealPhone: canViewRawPhone(session.user, raw.info.town, raw.info.manager_id),
                },
            };
        } else {
            selectedCompanyData = raw;
        }
    }

    return (
        <div className="relative">
            <Suspense
                fallback={
                    <div className="flex items-center justify-center h-96">
                        <div className="text-center">
                            <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                            <p className="text-slate-600">加载中...</p>
                        </div>
                    </div>
                }
            >
                <EnterpriseLibraryClient
                    initialPageData={initialPageData}
                    filterOptions={filterOptions}
                />
            </Suspense>

            <Suspense fallback={null}>
                <EnterpriseDetailModal data={selectedCompanyData} />
            </Suspense>
        </div>
    );
}

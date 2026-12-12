import { Suspense } from 'react';
import { getEnterprises, createEnterprise } from './actions';
import EnterprisesClient from './EnterprisesClient';
import { Building2 } from 'lucide-react';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';

export const metadata = {
    title: '企业管理 - 政府管理后台',
};

async function EnterpriseList({
    page,
    search,
    town,
    industry,
}: {
    page: number;
    search: string;
    town: string;
    industry: string;
}) {
    const data = await getEnterprises(page, search, town, industry);
    return (
        <EnterprisesClient
            initialData={data.companies}
            managers={data.managers}
            totalCount={data.totalCount}
            currentPage={page}
            searchTerm={search}
            selectedTown={town}
            selectedIndustry={industry}
            townCounts={data.townCounts}
            industryCounts={data.industryCounts}
            createAction={createEnterprise}
        />
    );
}

export default async function EnterprisesPage(props: {
    searchParams?: Promise<{ page?: string; search?: string; town?: string; industry?: string }>;
}) {
    const searchParams = await props.searchParams;
    const page = Number(searchParams?.page) || 1;
    const search = searchParams?.search || '';
    const town = searchParams?.town || '全部';
    const industry = searchParams?.industry || '全部';

    const hasActiveFilter = Boolean(search) || town !== '全部' || industry !== '全部';

    return (
        <div className="space-y-5 md:space-y-6">
            <GovModuleHeader
                icon={Building2}
                title="企业底座档案管理"
                description="管理全市重点企业花名册及底层登录账号，支持按乡镇、行业检索，新增企业、变更 HR 联系人手机及分配数据管辖权"
                unitNote="重点工业企业档案库"
                rightSlot={
                    hasActiveFilter ? (
                        <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            已启用条件筛选
                        </span>
                    ) : undefined
                }
            />

            <Suspense
                key={`${page}-${search}-${town}-${industry}`}
                fallback={
                    <div className="animate-pulse space-y-4">
                        <div className="h-16 bg-white rounded-xl border border-slate-100" />
                        <div className="h-96 bg-white rounded-xl border border-slate-100" />
                    </div>
                }
            >
                <EnterpriseList page={page} search={search} town={town} industry={industry} />
            </Suspense>
        </div>
    );
}

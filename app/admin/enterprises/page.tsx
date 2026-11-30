import { Suspense } from 'react';
import { getEnterprises, createEnterprise } from './actions';
import EnterprisesClient from './EnterprisesClient';
import { Building2 } from 'lucide-react';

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

    return (
        <div className="p-6 md:p-8 max-w-[1600px] w-full mx-auto flex flex-col min-h-[calc(100vh-4rem)]">
            <div className="mb-6 shrink-0">
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <Building2 className="w-7 h-7 text-blue-600" />
                    企业底座档案管理
                </h1>
                <p className="text-slate-500 mt-1.5 text-sm">
                    管理全市重点企业花名册及底层登录账号，支持按乡镇、行业检索，新增企业、变更 HR 联系人手机及分配数据管辖权。
                </p>
            </div>

            <Suspense
                key={`${page}-${search}-${town}-${industry}`}
                fallback={
                    <div className="animate-pulse space-y-4">
                        <div className="h-10 bg-slate-200 rounded-lg w-1/3"></div>
                        <div className="h-64 bg-slate-100 rounded-xl"></div>
                    </div>
                }
            >
                <EnterpriseList page={page} search={search} town={town} industry={industry} />
            </Suspense>
        </div>
    );
}

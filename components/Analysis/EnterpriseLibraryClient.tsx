'use client';

import { useState, useRef } from 'react';
import AdvancedFilter, { AdvancedFilters } from '@/components/Analysis/AdvancedFilter';
import EnterpriseTable, { SortKey, SortDirection } from '@/components/Analysis/EnterpriseTable';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';
import { Building2, Users, AlertCircle, TrendingDown } from 'lucide-react';
import type { PaginatedEnterpriseResult } from '@/lib/data';
import { fetchPaginatedEnterprisesAction } from '@/app/actions';

interface EnterpriseLibraryClientProps {
    initialPageData: PaginatedEnterpriseResult;
    filterOptions: {
        industries: string[];
        towns: string[];
        industryCounts?: Record<string, number>;
        townCounts?: Record<string, number>;
        periodLabel?: string;
    };
}

export default function EnterpriseLibraryClient({
    initialPageData,
    filterOptions,
}: EnterpriseLibraryClientProps) {
    const [pageData, setPageData] = useState<PaginatedEnterpriseResult>(initialPageData);
    const [loading, setLoading] = useState(false);
    const [rateError, setRateError] = useState<string | null>(null);
    const [filters, setFilters] = useState<AdvancedFilters>({
        industry: '全部',
        town: '全部',
        scale: '全部',
        shortage: '全部',
        search: '',
    });
    const [sortKey, setSortKey] = useState<SortKey | null>(null);
    const [sortDirection, setSortDirection] = useState<SortDirection>(null);
    const reqSeqRef = useRef(0);

    const loadServerPage = async (
        nextPage: number,
        nextFilters: AdvancedFilters,
        nextSortKey: SortKey | null,
        nextSortDir: SortDirection
    ) => {
        const seq = ++reqSeqRef.current;
        setLoading(true);
        setRateError(null);
        try {
            const majorTowns = filterOptions.towns.filter((t) => t !== '其他');
            const res = await fetchPaginatedEnterprisesAction({
                page: nextPage,
                pageSize: 20,
                industry: nextFilters.industry,
                town: nextFilters.town,
                scale: nextFilters.scale,
                shortage: nextFilters.shortage,
                search: nextFilters.search,
                sortKey: nextSortKey,
                sortDirection: nextSortDir,
                majorTowns,
            });
            if (seq !== reqSeqRef.current) return;
            if (res.error) {
                setRateError(res.error);
            } else if (res.data) {
                setPageData(res.data);
            }
        } catch {
            if (seq === reqSeqRef.current) {
                setRateError('加载企业列表失败，请稍后重试');
            }
        } finally {
            if (seq === reqSeqRef.current) {
                setLoading(false);
            }
        }
    };

    const handleFilterChange = (nextFilters: AdvancedFilters) => {
        setFilters(nextFilters);
        void loadServerPage(1, nextFilters, sortKey, sortDirection);
    };

    const handlePageChange = (nextPage: number) => {
        void loadServerPage(nextPage, filters, sortKey, sortDirection);
    };

    const handleSortChange = (nextKey: SortKey | null, nextDir: SortDirection) => {
        setSortKey(nextKey);
        setSortDirection(nextDir);
        void loadServerPage(1, filters, nextKey, nextDir);
    };

    const { totalCompanies, totalEmployees, totalShortage, avgTurnover } = pageData.summary;

    const unitNoteText = filterOptions.periodLabel
        ? `${filterOptions.periodLabel} · 当前筛选 ${totalCompanies} 家企业`
        : `当前筛选结果：${totalCompanies} 家企业`;

    return (
        <div className="space-y-4 md:space-y-5">
            <GovModuleHeader
                icon={Building2}
                title="全市重点企业名录与检索库"
                description="支持按行业、乡镇、用工规模及缺工程度多维组合检索，点击单家企业可查阅月度监测档案"
                unitNote={unitNoteText}
            />

            <AdvancedFilter
                onFilterChange={handleFilterChange}
                industryOptions={filterOptions.industries}
                townOptions={filterOptions.towns}
                industryCounts={pageData.facetedIndustryCounts ?? filterOptions.industryCounts}
                townCounts={pageData.facetedTownCounts ?? filterOptions.townCounts}
            />

            {rateError && (
                <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-medium">
                    {rateError}
                </div>
            )}

            {/* Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-xs md:text-sm text-slate-500 font-medium">企业数量</p>
                            <p className="gov-num text-xl md:text-2xl font-bold text-slate-900 mt-1">
                                {totalCompanies}
                                <span className="text-xs font-normal text-slate-400 ml-1">家</span>
                            </p>
                        </div>
                        <div className="p-2.5 bg-blue-50 rounded-xl">
                            <Building2 className="w-5 h-5 text-blue-600" />
                        </div>
                    </div>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-xs md:text-sm text-slate-500 font-medium">合计在岗</p>
                            <p className="gov-num text-xl md:text-2xl font-bold text-slate-900 mt-1">
                                {totalEmployees.toLocaleString()}
                                <span className="text-xs font-normal text-slate-400 ml-1">人</span>
                            </p>
                        </div>
                        <div className="p-2.5 bg-emerald-50 rounded-xl">
                            <Users className="w-5 h-5 text-emerald-600" />
                        </div>
                    </div>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-xs md:text-sm text-slate-500 font-medium">合计缺工</p>
                            <p className="gov-num text-xl md:text-2xl font-bold text-slate-900 mt-1">
                                {totalShortage.toLocaleString()}
                                <span className="text-xs font-normal text-slate-400 ml-1">人</span>
                            </p>
                        </div>
                        <div className="p-2.5 bg-amber-50 rounded-xl">
                            <AlertCircle className="w-5 h-5 text-amber-600" />
                        </div>
                    </div>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5">
                    <div className="flex items-center justify-between">
                        <div>
                            <p className="text-xs md:text-sm text-slate-500 font-medium">企均流失率</p>
                            <p className="gov-num text-xl md:text-2xl font-bold text-slate-900 mt-1">
                                {avgTurnover.toFixed(1)}%
                            </p>
                        </div>
                        <div className="p-2.5 bg-rose-50 rounded-xl">
                            <TrendingDown className="w-5 h-5 text-rose-500" />
                        </div>
                    </div>
                </div>
            </div>

            <EnterpriseTable
                companies={pageData.items}
                currentPage={pageData.page}
                pageSize={pageData.pageSize}
                totalCompanies={pageData.totalCompanies}
                totalPages={pageData.totalPages}
                sortKey={sortKey}
                sortDirection={sortDirection}
                loading={loading}
                onPageChange={handlePageChange}
                onSortChange={handleSortChange}
            />
        </div>
    );
}

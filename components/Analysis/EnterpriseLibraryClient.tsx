'use client';

import { useState, useEffect } from 'react';
import AdvancedFilter, { AdvancedFilters } from '@/components/Analysis/AdvancedFilter';
import EnterpriseTable from '@/components/Analysis/EnterpriseTable';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';
import { Building2, Users, AlertCircle, TrendingDown } from 'lucide-react';

interface EnterpriseLibraryClientProps {
    initialCompanies: any[];
    filterOptions: {
        industries: string[];
        towns: string[];
        industryCounts?: Record<string, number>;
        townCounts?: Record<string, number>;
        periodLabel?: string;
    };
}

export default function EnterpriseLibraryClient({
    initialCompanies,
    filterOptions,
}: EnterpriseLibraryClientProps) {
    const [filteredCompanies, setFilteredCompanies] = useState(initialCompanies);
    const [filters, setFilters] = useState<AdvancedFilters>({
        industry: '全部',
        town: '全部',
        scale: '全部',
        shortage: '全部',
        search: '',
    });

    useEffect(() => {
        let result = [...initialCompanies];

        if (filters.industry !== '全部') {
            result = result.filter((c) => c.industry === filters.industry);
        }

        if (filters.town !== '全部') {
            if (filters.town === '其他') {
                const majorTowns = filterOptions.towns.filter((t) => t !== '其他');
                result = result.filter((c) => c.town === '其他' || !majorTowns.includes(c.town));
            } else {
                result = result.filter((c) => c.town === filters.town);
            }
        }

        if (filters.scale !== '全部') {
            const [min, max] =
                filters.scale === '< 100人'
                    ? [0, 100]
                    : filters.scale === '100-500人'
                      ? [100, 500]
                      : [500, Infinity];
            result = result.filter((c) => c.employees >= min && c.employees < max);
        }

        if (filters.shortage !== '全部') {
            result = result.filter((c) => {
                const shortageRate = c.employees > 0 ? (c.shortage / c.employees) * 100 : 0;
                if (filters.shortage === '轻度 (<5%)') return shortageRate < 5;
                if (filters.shortage === '中度 (5-15%)')
                    return shortageRate >= 5 && shortageRate < 15;
                if (filters.shortage === '严重 (>15%)') return shortageRate >= 15;
                return true;
            });
        }

        if (filters.search) {
            result = result.filter((c) =>
                c.name.toLowerCase().includes(filters.search.toLowerCase())
            );
        }

        setFilteredCompanies(result);
    }, [filters, initialCompanies, filterOptions.towns]);

    const totalCompanies = filteredCompanies.length;
    const totalEmployees = filteredCompanies.reduce((sum, c) => sum + c.employees, 0);
    const totalShortage = filteredCompanies.reduce((sum, c) => sum + c.shortage, 0);
    const avgTurnover =
        filteredCompanies.length > 0
            ? filteredCompanies.reduce((sum, c) => sum + c.turnoverRate, 0) /
              filteredCompanies.length
            : 0;

    const unitNoteText = filterOptions.periodLabel
        ? `${filterOptions.periodLabel} · 当前筛选 ${totalCompanies} 家企业`
        : `当前筛选结果：${totalCompanies} 家企业`;

    return (
        <div className="space-y-4 md:space-y-5">
            <GovModuleHeader
                icon={Building2}
                title="全市重点企业名录与检索库"
                description="支持按行业、乡镇、用工规模及缺工程度组合检索，并支持分页浏览与批量导出台账"
                unitNote={unitNoteText}
            />

            <AdvancedFilter
                onFilterChange={setFilters}
                industryOptions={filterOptions.industries}
                townOptions={filterOptions.towns}
                industryCounts={filterOptions.industryCounts}
                townCounts={filterOptions.townCounts}
            />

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

            <EnterpriseTable companies={filteredCompanies} />
        </div>
    );
}

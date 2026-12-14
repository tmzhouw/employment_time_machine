'use client';

import { useState, useEffect, useMemo } from 'react';
import { Search, Filter, X, ChevronDown } from 'lucide-react';
import { GovSelect, GovSelectOption } from '@/components/ui/GovSelect';
import { getIndustryPolicyMeta } from '@/lib/constants';

export interface AdvancedFilters {
    industry: string;
    town: string;
    scale: string;
    shortage: string;
    search: string;
}

interface AdvancedFilterProps {
    onFilterChange: (filters: AdvancedFilters) => void;
    industryOptions: string[];
    townOptions: string[];
    industryCounts?: Record<string, number>;
    townCounts?: Record<string, number>;
}

const scales = ['全部', '< 100人', '100-500人', '> 500人'];
const shortages = ['全部', '轻度 (<5%)', '中度 (5-15%)', '严重 (>15%)'];

export default function AdvancedFilter({
    onFilterChange,
    industryOptions,
    townOptions,
    industryCounts,
    townCounts,
}: AdvancedFilterProps) {
    const [isExpanded, setIsExpanded] = useState(true);
    const [filters, setFilters] = useState<AdvancedFilters>({
        industry: '全部',
        town: '全部',
        scale: '全部',
        shortage: '全部',
        search: '',
    });

    useEffect(() => {
        if (window.innerWidth < 768) {
            setIsExpanded(false);
        }
    }, []);

    const industrySelectOptions = useMemo<GovSelectOption[]>(() => {
        const total = industryCounts
            ? Object.values(industryCounts).reduce((s, n) => s + n, 0)
            : undefined;
        const baseIndustries = industryCounts
            ? Array.from(new Set([...industryOptions, ...Object.keys(industryCounts)]))
            : industryOptions;
        const visibleIndustries = industryCounts
            ? baseIndustries.filter(
                  (ind) => (industryCounts[ind] ?? 0) > 0 || ind === filters.industry
              )
            : baseIndustries;
        return [
            { value: '全部', label: '全部行业', count: total },
            ...visibleIndustries.map((ind) => {
                const policy = getIndustryPolicyMeta(ind);
                return {
                    value: ind,
                    label: ind,
                    count: industryCounts ? (industryCounts[ind] ?? 0) : undefined,
                    badge: policy?.tag,
                    badgeClass: policy?.badgeClass,
                };
            }),
        ];
    }, [industryOptions, industryCounts, filters.industry]);

    const townSelectOptions = useMemo<GovSelectOption[]>(() => {
        const total = townCounts
            ? Object.values(townCounts).reduce((s, n) => s + n, 0)
            : undefined;
        const baseTowns = townCounts
            ? Array.from(new Set([...townOptions, ...Object.keys(townCounts)]))
            : townOptions;
        const visibleTowns = townCounts
            ? baseTowns
                  .filter((town) => (townCounts[town] ?? 0) > 0 || town === filters.town)
                  .sort((a, b) => {
                      if (a === '其他') return 1;
                      if (b === '其他') return -1;
                      return (townCounts[b] ?? 0) - (townCounts[a] ?? 0);
                  })
            : baseTowns;
        return [
            { value: '全部', label: '全部乡镇', count: total },
            ...visibleTowns.map((town) => ({
                value: town,
                label: town,
                count: townCounts ? (townCounts[town] ?? 0) : undefined,
            })),
        ];
    }, [townOptions, townCounts, filters.town]);

    const scaleSelectOptions = useMemo<GovSelectOption[]>(
        () => scales.map((s) => ({ value: s, label: s === '全部' ? '全部规模' : s })),
        []
    );

    const shortageSelectOptions = useMemo<GovSelectOption[]>(
        () => shortages.map((s) => ({ value: s, label: s === '全部' ? '全部缺工度' : s })),
        []
    );

    const updateFilter = (key: keyof AdvancedFilters, value: string) => {
        const newFilters = { ...filters, [key]: value };
        setFilters(newFilters);
        onFilterChange(newFilters);
    };

    const clearFilters = () => {
        const defaultFilters: AdvancedFilters = {
            industry: '全部',
            town: '全部',
            scale: '全部',
            shortage: '全部',
            search: '',
        };
        setFilters(defaultFilters);
        onFilterChange(defaultFilters);
    };

    const hasActiveFilters =
        Object.entries(filters).some(([key, value]) => key !== 'search' && value !== '全部') ||
        filters.search.length > 0;

    const activeCount =
        Object.entries(filters).filter(([key, value]) => key !== 'search' && value !== '全部')
            .length + (filters.search.length > 0 ? 1 : 0);

    return (
        <div className="bg-white rounded-xl shadow-xs border border-slate-100">
            {/* Header */}
            <div className="w-full flex items-center justify-between px-4 py-2.5 border-b border-slate-100/80">
                <button
                    type="button"
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="flex items-center gap-2 text-left cursor-pointer"
                >
                    <Filter className="w-4 h-4 text-blue-600" />
                    <h3 className="text-xs md:text-sm font-semibold text-slate-800">组合筛选</h3>
                    {activeCount > 0 && (
                        <span className="gov-num text-[11px] bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded-full font-semibold">
                            已启用 {activeCount} 项
                        </span>
                    )}
                </button>

                <div className="flex items-center gap-2.5">
                    {hasActiveFilters && (
                        <button
                            type="button"
                            onClick={clearFilters}
                            className="text-xs text-slate-500 hover:text-rose-600 flex items-center gap-0.5 font-medium cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                            清空条件
                        </button>
                    )}
                    <button
                        type="button"
                        aria-label="折叠或展开筛选面板"
                        onClick={() => setIsExpanded(!isExpanded)}
                        className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                        <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180' : ''
                            }`}
                        />
                    </button>
                </div>
            </div>

            {/* Active filter tags (shown when collapsed) */}
            {!isExpanded && hasActiveFilters && (
                <div className="px-4 py-2.5 flex flex-wrap gap-1.5">
                    {filters.search && (
                        <span className="inline-flex items-center gap-1 text-xs bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full font-medium">
                            关键字：{filters.search}
                            <X
                                className="w-3 h-3 cursor-pointer"
                                onClick={() => updateFilter('search', '')}
                            />
                        </span>
                    )}
                    {filters.industry !== '全部' && (
                        <span className="inline-flex items-center gap-1 text-xs bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full font-medium">
                            {filters.industry}
                            <X
                                className="w-3 h-3 cursor-pointer"
                                onClick={() => updateFilter('industry', '全部')}
                            />
                        </span>
                    )}
                    {filters.town !== '全部' && (
                        <span className="inline-flex items-center gap-1 text-xs bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full font-medium">
                            {filters.town}
                            <X
                                className="w-3 h-3 cursor-pointer"
                                onClick={() => updateFilter('town', '全部')}
                            />
                        </span>
                    )}
                    {filters.scale !== '全部' && (
                        <span className="inline-flex items-center gap-1 text-xs bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full font-medium">
                            {filters.scale}
                            <X
                                className="w-3 h-3 cursor-pointer"
                                onClick={() => updateFilter('scale', '全部')}
                            />
                        </span>
                    )}
                    {filters.shortage !== '全部' && (
                        <span className="inline-flex items-center gap-1 text-xs bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-0.5 rounded-full font-medium">
                            {filters.shortage}
                            <X
                                className="w-3 h-3 cursor-pointer"
                                onClick={() => updateFilter('shortage', '全部')}
                            />
                        </span>
                    )}
                </div>
            )}

            {/* Compact Single-Row Filter Grid on Desktop */}
            {isExpanded && (
                <div className="p-3.5 md:p-4">
                    <div className="grid grid-cols-2 lg:grid-cols-12 gap-2.5 md:gap-3 items-end">
                        <div className="col-span-2 lg:col-span-4">
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                企业名称检索
                            </label>
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                                <input
                                    type="text"
                                    value={filters.search}
                                    onChange={(e) => updateFilter('search', e.target.value)}
                                    placeholder="输入企业名称关键字…"
                                    className="w-full pl-9 pr-8 py-2 min-h-[40px] text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-slate-900 bg-slate-50/90 hover:bg-white focus:bg-white placeholder-slate-400 transition-all"
                                />
                                {filters.search && (
                                    <button
                                        type="button"
                                        onClick={() => updateFilter('search', '')}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="lg:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                所属行业
                            </label>
                            <GovSelect
                                ariaLabel="所属行业筛选"
                                value={filters.industry}
                                onChange={(val) => updateFilter('industry', val)}
                                options={industrySelectOptions}
                                highlightActive
                                searchable={false}
                                minMenuWidth={230}
                            />
                        </div>

                        <div className="lg:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                所属乡镇
                            </label>
                            <GovSelect
                                ariaLabel="所属乡镇筛选"
                                value={filters.town}
                                onChange={(val) => updateFilter('town', val)}
                                options={townSelectOptions}
                                highlightActive
                                searchPlaceholder="搜索乡镇…"
                                minMenuWidth={210}
                            />
                        </div>

                        <div className="lg:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                用工规模
                            </label>
                            <GovSelect
                                ariaLabel="用工规模筛选"
                                value={filters.scale}
                                onChange={(val) => updateFilter('scale', val)}
                                options={scaleSelectOptions}
                                highlightActive
                                searchable={false}
                                minMenuWidth={170}
                            />
                        </div>

                        <div className="lg:col-span-2">
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                缺工程度
                            </label>
                            <GovSelect
                                ariaLabel="缺工程度筛选"
                                value={filters.shortage}
                                onChange={(val) => updateFilter('shortage', val)}
                                options={shortageSelectOptions}
                                highlightActive
                                searchable={false}
                                minMenuWidth={180}
                            />
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

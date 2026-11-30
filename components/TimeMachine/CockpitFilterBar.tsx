'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Calendar, MapPin, RotateCcw } from 'lucide-react';
import clsx from 'clsx';
import { GovSelect, GovSelectOption } from '@/components/ui/GovSelect';

interface CockpitFilterBarProps {
    years: string[];
    towns: string[];
    townCounts?: Record<string, number>;
    selectedYear: string;
    selectedTown: string;
    defaultYear: string;
    totalEnterprises: number;
    periodLabel: string;
}

export function CockpitFilterBar({
    years,
    towns,
    townCounts,
    selectedYear,
    selectedTown,
    defaultYear,
    totalEnterprises,
    periodLabel,
}: CockpitFilterBarProps) {
    const router = useRouter();

    const applyFilter = (nextYear: string, nextTown: string) => {
        const params = new URLSearchParams();
        if (nextYear && nextYear !== defaultYear) {
            params.set('year', nextYear);
        }
        if (nextTown && nextTown !== '全部') {
            params.set('town', nextTown);
        }
        const qs = params.toString();
        router.push(qs ? `/?${qs}` : '/');
    };

    const isFiltered = selectedYear !== defaultYear || selectedTown !== '全部';

    const townSelectOptions = useMemo<GovSelectOption[]>(() => {
        const allCount = townCounts
            ? Object.values(townCounts).reduce((sum, n) => sum + n, 0)
            : undefined;
        return [
            { value: '全部', label: '全市汇总（全部乡镇）', count: allCount },
            ...towns.map((t) => ({
                value: t,
                label: t,
                count: townCounts?.[t],
            })),
        ];
    }, [towns, townCounts]);

    return (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-xs px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            {/* 左侧：统计年份切换 */}
            <div className="flex items-center gap-2.5 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    统计年份
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                    {years.map((y) => {
                        const active = selectedYear === y;
                        return (
                            <button
                                key={y}
                                type="button"
                                onClick={() => applyFilter(y, selectedTown)}
                                className={clsx(
                                    'gov-num px-3 py-1.5 rounded-full text-xs md:text-sm font-semibold transition-all cursor-pointer border',
                                    active
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-700'
                                )}
                            >
                                {y}年
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 右侧：乡镇区域筛选 + 当前口径提示 + 重置按钮 */}
            <div className="flex items-center gap-2.5 flex-wrap justify-between lg:justify-end">
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 shrink-0">
                        <MapPin className="w-4 h-4 text-amber-500" />
                        辖区筛选
                    </span>
                    <GovSelect
                        id="cockpit-town-select"
                        ariaLabel="辖区筛选"
                        value={selectedTown}
                        onChange={(nextTown) => applyFilter(selectedYear, nextTown)}
                        options={townSelectOptions}
                        size="sm"
                        highlightActive
                        defaultValueForHighlight="全部"
                        searchPlaceholder="搜索乡镇名称…"
                        minMenuWidth={276}
                        className="w-[205px] sm:w-[216px]"
                    />
                </div>

                <div className="text-xs text-slate-500 bg-blue-50/70 border border-blue-100 rounded-full px-3 py-1 font-medium">
                    当前视图：<span className="text-blue-900 font-semibold">{periodLabel}</span>
                    <span className="mx-1.5 text-blue-300">|</span>
                    <span className="gov-num text-blue-700 font-bold">{totalEnterprises}</span> 家企业
                </div>

                {isFiltered && (
                    <button
                        type="button"
                        onClick={() => router.push('/')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>重置全市最新</span>
                    </button>
                )}
            </div>
        </div>
    );
}

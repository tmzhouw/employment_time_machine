'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Filter } from 'lucide-react';
import { GovSelect } from '@/components/ui/GovSelect';

interface FilterBarProps {
    options: {
        industries: string[];
        towns: string[];
    };
}

export function FilterBar({ options }: FilterBarProps) {
    const router = useRouter();
    const searchParams = useSearchParams();

    const currentIndustry = searchParams.get('industry') || '全部';
    const currentTown = searchParams.get('town') || '全部';

    const handleFilterChange = (key: 'industry' | 'town', value: string) => {
        const params = new URLSearchParams(searchParams.toString());

        if (value === '全部') {
            params.delete(key);
        } else {
            params.set(key, value);
        }

        const qs = params.toString();
        router.push(qs ? `/?${qs}` : '/');
    };

    return (
        <div className="bg-white border-b border-slate-200 px-6 py-3 flex items-center gap-3 sticky top-[68px] z-10 shadow-xs flex-wrap">
            <div className="flex items-center gap-2 text-slate-500 text-sm font-medium">
                <Filter size={16} />
                <span>全局筛选：</span>
            </div>

            <GovSelect
                ariaLabel="按行业筛选"
                value={currentIndustry}
                onChange={(val) => handleFilterChange('industry', val)}
                options={[
                    { value: '全部', label: '所有行业' },
                    ...options.industries.map((ind) => ({ value: ind, label: ind })),
                ]}
                size="sm"
                highlightActive
                className="w-[168px]"
            />

            <GovSelect
                ariaLabel="按乡镇筛选"
                value={currentTown}
                onChange={(val) => handleFilterChange('town', val)}
                options={[
                    { value: '全部', label: '所有乡镇' },
                    ...options.towns.map((t) => ({ value: t, label: t })),
                ]}
                size="sm"
                highlightActive
                searchPlaceholder="搜索乡镇…"
                className="w-[168px]"
            />

            {(currentIndustry !== '全部' || currentTown !== '全部') && (
                <button
                    type="button"
                    onClick={() => router.push('/')}
                    className="text-xs text-blue-600 hover:text-blue-800 font-medium underline ml-1 cursor-pointer"
                >
                    清除筛选
                </button>
            )}
        </div>
    );
}

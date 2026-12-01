'use client';

import { ArrowUpDown, Eye, ChevronLeft, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { PolicyBadge } from '@/components/ui/GovPrimitives';

export interface Company {
    name: string;
    industry: string;
    town: string;
    employees: number;
    shortage: number;
    turnoverRate: number;
}

export type SortKey = keyof Company;
export type SortDirection = 'asc' | 'desc' | null;

interface EnterpriseTableProps {
    companies: Company[];
    currentPage: number;
    pageSize: number;
    totalCompanies: number;
    totalPages: number;
    sortKey: SortKey | null;
    sortDirection: SortDirection;
    loading?: boolean;
    onPageChange: (page: number) => void;
    onSortChange: (key: SortKey | null, dir: SortDirection) => void;
}

export default function EnterpriseTable({
    companies,
    currentPage,
    pageSize,
    totalCompanies,
    totalPages,
    sortKey,
    sortDirection,
    loading = false,
    onPageChange,
    onSortChange,
}: EnterpriseTableProps) {
    const router = useRouter();

    const handleSort = (key: SortKey) => {
        if (sortKey === key) {
            if (sortDirection === 'asc') {
                onSortChange(key, 'desc');
            } else if (sortDirection === 'desc') {
                onSortChange(null, null);
            }
        } else {
            onSortChange(key, 'desc');
        }
    };

    const handleViewDetail = (companyName: string) => {
        router.push(`/analysis/enterprise?company=${encodeURIComponent(companyName)}`);
    };

    const SortButton = ({
        column,
        label,
        right,
    }: {
        column: SortKey;
        label: string;
        right?: boolean;
    }) => (
        <button
            type="button"
            onClick={() => handleSort(column)}
            className={`inline-flex items-center gap-1 hover:text-blue-600 transition-colors cursor-pointer ${
                right ? 'ml-auto' : ''
            }`}
        >
            <span>{label}</span>
            <ArrowUpDown
                className={`w-3.5 h-3.5 ${
                    sortKey === column ? 'text-blue-600' : 'text-slate-400'
                }`}
            />
        </button>
    );

    const startIdx = totalCompanies > 0 ? (currentPage - 1) * pageSize + 1 : 0;
    const endIdx = Math.min(currentPage * pageSize, totalCompanies);

    return (
        <div
            className={`bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden transition-opacity ${
                loading ? 'opacity-70' : 'opacity-100'
            }`}
        >
            {/* Mobile Card View */}
            <div className="md:hidden">
                <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                    <span className="text-sm text-slate-700 font-medium">
                        匹配企业（共 {totalCompanies} 家）
                    </span>
                    <button
                        type="button"
                        onClick={() => handleSort('employees')}
                        className="text-xs flex items-center gap-1 text-slate-700 bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg font-medium"
                    >
                        排序：
                        {sortKey === 'employees'
                            ? '在岗人数'
                            : sortKey === 'shortage'
                              ? '缺工人数'
                              : '默认'}
                        <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                </div>

                <div className="divide-y divide-slate-200/70">
                    {companies.map((company) => (
                        <div
                            key={company.name}
                            className="p-4 bg-white hover:bg-slate-50 transition-colors"
                        >
                            <div className="mb-3">
                                <button
                                    type="button"
                                    onClick={() => handleViewDetail(company.name)}
                                    className="text-base font-bold text-blue-600 hover:underline text-left truncate block w-full leading-snug"
                                >
                                    {company.name}
                                </button>
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 mt-1.5">
                                    <PolicyBadge industry={company.industry} />
                                    <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                                        {company.industry}
                                    </span>
                                    <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                                        {company.town}
                                    </span>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                                <div className="bg-slate-50 border border-slate-200/60 rounded-lg p-2 text-center">
                                    <div className="text-xs text-slate-500 mb-0.5">在岗人数</div>
                                    <div className="gov-num text-sm font-bold text-slate-900">
                                        {(company.employees || 0).toLocaleString()}
                                    </div>
                                </div>
                                <div className="bg-slate-50 border border-slate-200/60 rounded-lg p-2 text-center">
                                    <div className="text-xs text-slate-500 mb-0.5">当期缺工</div>
                                    <div
                                        className={`gov-num text-sm font-bold ${
                                            company.shortage > 0
                                                ? 'text-rose-700'
                                                : 'text-slate-900'
                                        }`}
                                    >
                                        {company.shortage || 0}
                                    </div>
                                </div>
                                <div className="bg-slate-50 border border-slate-200/60 rounded-lg p-2 text-center">
                                    <div className="text-xs text-slate-500 mb-0.5">流失率</div>
                                    <div
                                        className={`gov-num text-sm font-bold ${
                                            company.turnoverRate > 10
                                                ? 'text-amber-700'
                                                : 'text-slate-900'
                                        }`}
                                    >
                                        {!isNaN(company.turnoverRate)
                                            ? company.turnoverRate.toFixed(1)
                                            : '0.0'}
                                        %
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                            <th className="px-5 py-3.5 text-left font-semibold text-slate-700 bg-slate-50">
                                <SortButton column="name" label="企业名称" />
                            </th>
                            <th className="px-4 py-3.5 text-left font-semibold text-slate-700 bg-slate-50">
                                <SortButton column="industry" label="所属行业" />
                            </th>
                            <th className="px-4 py-3.5 text-left font-semibold text-slate-700 bg-slate-50">
                                <SortButton column="town" label="所属乡镇" />
                            </th>
                            <th className="px-4 py-3.5 text-right font-semibold text-slate-700 bg-slate-50">
                                <SortButton column="employees" label="在岗人数" right />
                            </th>
                            <th className="px-4 py-3.5 text-right font-semibold text-slate-700 bg-slate-50">
                                <SortButton column="shortage" label="缺工人数（缺工率）" right />
                            </th>
                            <th className="px-4 py-3.5 text-right font-semibold text-slate-700 bg-slate-50">
                                <SortButton column="turnoverRate" label="当月流失率" right />
                            </th>
                            <th className="px-4 py-3.5 text-center font-semibold text-slate-700 bg-slate-50">
                                档案
                            </th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {companies.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="py-14 text-center text-slate-400">
                                    当前筛选条件下暂无匹配企业
                                </td>
                            </tr>
                        ) : (
                            companies.map((company) => {
                                const shortageRate =
                                    company.employees > 0
                                        ? ((company.shortage / company.employees) * 100).toFixed(2)
                                        : '0.00';

                                return (
                                    <tr
                                        key={company.name}
                                        className="hover:bg-blue-50/40 transition-colors"
                                    >
                                        <td className="px-5 py-3">
                                            <button
                                                type="button"
                                                onClick={() => handleViewDetail(company.name)}
                                                className="font-semibold text-blue-600 hover:text-blue-800 hover:underline text-left cursor-pointer"
                                            >
                                                {company.name}
                                            </button>
                                        </td>
                                        <td className="px-4 py-3 text-slate-700">
                                            <div className="flex items-center gap-1.5">
                                                <span>{company.industry}</span>
                                                <PolicyBadge industry={company.industry} />
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-slate-700">{company.town}</td>
                                        <td className="gov-num px-4 py-3 text-right text-slate-900 font-bold">
                                            {company.employees.toLocaleString()}
                                        </td>
                                        <td className="gov-num px-4 py-3 text-right">
                                            <span
                                                className={`font-semibold ${
                                                    company.shortage > 50
                                                        ? 'text-rose-700'
                                                        : company.shortage > 20
                                                          ? 'text-amber-700'
                                                          : company.shortage > 0
                                                            ? 'text-slate-800'
                                                            : 'text-slate-400'
                                                }`}
                                            >
                                                {company.shortage}
                                            </span>
                                            <span className="text-xs text-slate-500 ml-1">
                                                ({shortageRate}%)
                                            </span>
                                        </td>
                                        <td className="gov-num px-4 py-3 text-right">
                                            <span
                                                className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                                                    company.turnoverRate > 15
                                                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                        : company.turnoverRate > 8
                                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                          : 'bg-slate-100 text-slate-700 border-slate-200'
                                                }`}
                                            >
                                                {company.turnoverRate.toFixed(1)}%
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-center whitespace-nowrap">
                                            <button
                                                type="button"
                                                onClick={() => handleViewDetail(company.name)}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
                                            >
                                                <Eye className="w-3.5 h-3.5 shrink-0" />
                                                查看
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Footer with Server Pagination */}
            <div className="px-4 md:px-5 py-3 bg-slate-50/90 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs md:text-sm text-slate-600">
                <div>
                    共匹配 <strong className="gov-num text-slate-900">{totalCompanies}</strong> 家企业
                    {totalCompanies > 0 && (
                        <span>
                            ，当前显示第{' '}
                            <strong className="gov-num text-slate-800">
                                {startIdx}–{endIdx}
                            </strong>{' '}
                            家（每页 {pageSize} 家）
                        </span>
                    )}
                </div>

                {totalPages > 1 && (
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                            disabled={loading || currentPage <= 1}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs font-medium"
                        >
                            <ChevronLeft className="w-3.5 h-3.5" /> 上一页
                        </button>
                        <span className="gov-num px-2.5 text-xs font-semibold text-slate-700">
                            {currentPage} / {totalPages}
                        </span>
                        <button
                            type="button"
                            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
                            disabled={loading || currentPage >= totalPages}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs font-medium"
                        >
                            下一页 <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

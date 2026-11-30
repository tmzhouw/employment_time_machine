'use client';

import { useState, useEffect, useMemo } from 'react';
import { ArrowUpDown, Eye, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { PolicyBadge } from '@/components/ui/GovPrimitives';
import { GovSelect } from '@/components/ui/GovSelect';

interface Company {
    name: string;
    industry: string;
    town: string;
    employees: number;
    shortage: number;
    recruited: number;
    resigned: number;
    turnoverRate: number;
    monthlyShortage?: number;
    monthlyRecruited?: number;
    monthlyResigned?: number;
    cumulativeRecruited?: number;
    cumulativeResigned?: number;
    peakShortage?: number;
}

interface EnterpriseTableProps {
    companies: Company[];
}

type SortKey = keyof Company;
type SortDirection = 'asc' | 'desc' | null;

const PAGE_SIZE_OPTIONS = [
    { value: '20', label: '每页 20 家' },
    { value: '50', label: '每页 50 家' },
    { value: '0', label: '显示全部' },
];

export default function EnterpriseTable({ companies }: EnterpriseTableProps) {
    const router = useRouter();
    const [sortKey, setSortKey] = useState<SortKey | null>(null);
    const [sortDirection, setSortDirection] = useState<SortDirection>(null);
    const [selectedCompanies, setSelectedCompanies] = useState<Set<string>>(new Set());
    const [pageSize, setPageSize] = useState<number>(20);
    const [currentPage, setCurrentPage] = useState<number>(1);

    useEffect(() => {
        setCurrentPage(1);
    }, [companies, sortKey, sortDirection, pageSize]);

    const sortedCompanies = useMemo(() => {
        const list = [...companies];
        if (!sortKey || !sortDirection) return list;

        return list.sort((a, b) => {
            const aValue = a[sortKey];
            const bValue = b[sortKey];

            if (typeof aValue === 'number' && typeof bValue === 'number') {
                return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
            }

            return sortDirection === 'asc'
                ? String(aValue).localeCompare(String(bValue), 'zh-CN')
                : String(bValue).localeCompare(String(aValue), 'zh-CN');
        });
    }, [companies, sortKey, sortDirection]);

    const totalPages =
        pageSize > 0 ? Math.max(1, Math.ceil(sortedCompanies.length / pageSize)) : 1;
    const safePage = Math.min(currentPage, totalPages);

    const visibleCompanies = useMemo(() => {
        if (pageSize <= 0) return sortedCompanies;
        const start = (safePage - 1) * pageSize;
        return sortedCompanies.slice(start, start + pageSize);
    }, [sortedCompanies, pageSize, safePage]);

    const handleSort = (key: SortKey) => {
        if (sortKey === key) {
            if (sortDirection === 'asc') {
                setSortDirection('desc');
            } else if (sortDirection === 'desc') {
                setSortKey(null);
                setSortDirection(null);
            }
        } else {
            setSortKey(key);
            setSortDirection('desc');
        }
    };

    const toggleSelectCompany = (name: string) => {
        const newSelected = new Set(selectedCompanies);
        if (newSelected.has(name)) {
            newSelected.delete(name);
        } else {
            newSelected.add(name);
        }
        setSelectedCompanies(newSelected);
    };

    const allFilteredSelected =
        companies.length > 0 && companies.every((c) => selectedCompanies.has(c.name));

    const toggleSelectAll = () => {
        if (allFilteredSelected) {
            setSelectedCompanies(new Set());
        } else {
            setSelectedCompanies(new Set(companies.map((c) => c.name)));
        }
    };

    const handleViewDetail = (companyName: string) => {
        router.push(`/analysis/enterprise?company=${encodeURIComponent(companyName)}`);
    };

    const exportListToCsv = (targetList: Company[]) => {
        if (targetList.length === 0) return;

        const headers = [
            '企业名称',
            '行业类型',
            '所在乡镇',
            '在岗人数',
            '本月新招',
            '年内累计新招',
            '本月流失',
            '年内累计流失',
            '本月缺工',
            '年内缺工峰值',
        ];

        const csvRows = targetList.map((c) =>
            [
                `"${(c.name || '').replace(/"/g, '""')}"`,
                c.industry,
                c.town,
                c.employees,
                c.monthlyRecruited || c.recruited || 0,
                c.cumulativeRecruited || 0,
                c.monthlyResigned || c.resigned || 0,
                c.cumulativeResigned || 0,
                c.monthlyShortage || c.shortage || 0,
                c.peakShortage || 0,
            ].join(',')
        );

        const csvContent = '\ufeff' + [headers.join(','), ...csvRows].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute(
            'download',
            `天门重点企业监测台账_${new Date().toISOString().split('T')[0]}.csv`
        );
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleBatchExport = () => {
        const selected = sortedCompanies.filter((c) => selectedCompanies.has(c.name));
        exportListToCsv(selected);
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

    return (
        <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
            {/* Batch Actions */}
            {selectedCompanies.size > 0 && (
                <div className="bg-blue-50 border-b border-blue-100 px-5 py-3 flex items-center justify-between flex-wrap gap-2">
                    <span className="text-sm text-blue-900">
                        已勾选 <strong className="gov-num">{selectedCompanies.size}</strong> 家企业
                    </span>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={handleBatchExport}
                            className="px-3.5 py-1.5 bg-blue-600 text-white text-xs md:text-sm font-semibold rounded-lg hover:bg-blue-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                            <Download className="w-4 h-4" />
                            导出选中台账（CSV）
                        </button>
                        <button
                            type="button"
                            onClick={() => setSelectedCompanies(new Set())}
                            className="px-3 py-1.5 bg-white text-slate-700 text-xs md:text-sm rounded-lg hover:bg-slate-50 border border-slate-300 cursor-pointer"
                        >
                            取消勾选
                        </button>
                    </div>
                </div>
            )}

            {/* Mobile Card View */}
            <div className="md:hidden">
                <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={toggleSelectAll}
                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-sm text-slate-700 font-medium">
                            全选（{companies.length}家）
                        </span>
                    </div>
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
                    {visibleCompanies.map((company) => (
                        <div
                            key={company.name}
                            className="p-4 bg-white hover:bg-slate-50 transition-colors"
                        >
                            <div className="flex items-start gap-3 mb-3">
                                <input
                                    type="checkbox"
                                    checked={selectedCompanies.has(company.name)}
                                    onChange={() => toggleSelectCompany(company.name)}
                                    className="mt-1 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <div className="flex-1 min-w-0">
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
                            </div>

                            <div className="grid grid-cols-3 gap-2 pl-7">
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
            <div
                className={`hidden md:block overflow-x-auto ${
                    pageSize === 0 ? 'max-h-[680px] overflow-y-auto' : ''
                }`}
            >
                <table className="w-full min-w-[760px] text-sm border-collapse">
                    <thead
                        className={`bg-slate-50 border-b border-slate-200 ${
                            pageSize === 0
                                ? 'sticky top-0 z-10 shadow-[0_1px_0_0_rgba(226,232,240,1)]'
                                : ''
                        }`}
                    >
                        <tr>
                            <th className="px-4 py-3.5 text-left w-10 bg-slate-50">
                                <input
                                    type="checkbox"
                                    title="全选当前筛选企业"
                                    checked={allFilteredSelected}
                                    onChange={toggleSelectAll}
                                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                />
                            </th>
                            <th className="px-4 py-3.5 text-left font-semibold text-slate-700 bg-slate-50">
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
                        {visibleCompanies.length === 0 ? (
                            <tr>
                                <td colSpan={8} className="py-14 text-center text-slate-400">
                                    当前筛选条件下暂无匹配企业
                                </td>
                            </tr>
                        ) : (
                            visibleCompanies.map((company) => {
                                const shortageRate =
                                    company.employees > 0
                                        ? ((company.shortage / company.employees) * 100).toFixed(1)
                                        : '0.0';

                                return (
                                    <tr
                                        key={company.name}
                                        className="hover:bg-blue-50/40 transition-colors"
                                    >
                                        <td className="px-4 py-3">
                                            <input
                                                type="checkbox"
                                                checked={selectedCompanies.has(company.name)}
                                                onChange={() => toggleSelectCompany(company.name)}
                                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                            />
                                        </td>
                                        <td className="px-4 py-3">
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

            {/* Footer with Pagination + Quick Export */}
            <div className="px-4 md:px-5 py-3 bg-slate-50/90 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs md:text-sm text-slate-600">
                <div className="flex items-center gap-3 flex-wrap">
                    <span>
                        共计 <strong className="gov-num text-slate-900">{companies.length}</strong>{' '}
                        家企业
                    </span>
                    {companies.length > 0 && (
                        <button
                            type="button"
                            onClick={() => exportListToCsv(sortedCompanies)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                        >
                            <Download className="w-3.5 h-3.5" />
                            导出当前列表
                        </button>
                    )}
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                    <GovSelect
                        ariaLabel="每页条数"
                        value={String(pageSize)}
                        onChange={(v) => setPageSize(Number(v))}
                        options={PAGE_SIZE_OPTIONS}
                        size="sm"
                        searchable={false}
                        minMenuWidth={130}
                        className="w-[122px]"
                    />

                    {pageSize > 0 && totalPages > 1 && (
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                disabled={safePage <= 1}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <span className="gov-num px-2 text-xs font-semibold text-slate-700">
                                {safePage} / {totalPages}
                            </span>
                            <button
                                type="button"
                                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                disabled={safePage >= totalPages}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

'use client';

import { useState } from 'react';
import { ArrowUpDown, Eye, Download } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { PolicyBadge } from '@/components/ui/GovPrimitives';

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

export default function EnterpriseTable({ companies }: EnterpriseTableProps) {
    const router = useRouter();
    const [sortKey, setSortKey] = useState<SortKey | null>(null);
    const [sortDirection, setSortDirection] = useState<SortDirection>(null);
    const [selectedCompanies, setSelectedCompanies] = useState<Set<string>>(new Set());

    const sortedCompanies = [...companies].sort((a, b) => {
        if (!sortKey || !sortDirection) return 0;

        const aValue = a[sortKey];
        const bValue = b[sortKey];

        if (typeof aValue === 'number' && typeof bValue === 'number') {
            return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
        }

        return sortDirection === 'asc'
            ? String(aValue).localeCompare(String(bValue), 'zh-CN')
            : String(bValue).localeCompare(String(aValue), 'zh-CN');
    });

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
            setSortDirection('asc');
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

    const toggleSelectAll = () => {
        if (selectedCompanies.size === companies.length) {
            setSelectedCompanies(new Set());
        } else {
            setSelectedCompanies(new Set(companies.map(c => c.name)));
        }
    };

    const handleViewDetail = (companyName: string) => {
        router.push(`/analysis/enterprise?company=${encodeURIComponent(companyName)}`);
    };

    const handleBatchExport = () => {
        const selected = companies.filter(c => selectedCompanies.has(c.name));

        const headers = [
            '企业名称',
            '行业类型',
            '所在乡镇',
            '在岗人数',
            '本月新招',
            '累计新招',
            '本月流失',
            '累计流失',
            '本月缺工',
            '缺工峰值',
        ];

        const csvRows = selected.map(c =>
            [
                `"${c.name}"`,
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
        link.setAttribute('download', `天门重点企业监测台账_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const SortButton = ({ column, label, right }: { column: SortKey; label: string; right?: boolean }) => (
        <button
            onClick={() => handleSort(column)}
            className={`inline-flex items-center gap-1 hover:text-blue-600 transition-colors ${right ? 'ml-auto' : ''}`}
        >
            <span>{label}</span>
            <ArrowUpDown className={`w-3.5 h-3.5 ${sortKey === column ? 'text-blue-600' : 'text-slate-400'}`} />
        </button>
    );

    return (
        <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
            {/* Batch Actions */}
            {selectedCompanies.size > 0 && (
                <div className="bg-blue-50 border-b border-blue-100 px-5 py-3 flex items-center justify-between">
                    <span className="text-sm text-blue-900">
                        已勾选 <strong className="gov-num">{selectedCompanies.size}</strong> 家企业
                    </span>
                    <div className="flex gap-2">
                        <button
                            onClick={handleBatchExport}
                            className="px-3.5 py-1.5 bg-blue-600 text-white text-xs md:text-sm font-semibold rounded-lg hover:bg-blue-700 flex items-center gap-1.5 transition-colors"
                        >
                            <Download className="w-4 h-4" />
                            导出选中台账（CSV）
                        </button>
                        <button
                            onClick={() => setSelectedCompanies(new Set())}
                            className="px-3 py-1.5 bg-white text-slate-700 text-xs md:text-sm rounded-lg hover:bg-slate-50 border border-slate-300"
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
                            checked={selectedCompanies.size === companies.length && companies.length > 0}
                            onChange={toggleSelectAll}
                            className="rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                        />
                        <span className="text-sm text-slate-700 font-medium">全选（{companies.length}家）</span>
                    </div>
                    <button
                        onClick={() => handleSort('employees')}
                        className="text-xs flex items-center gap-1 text-slate-700 bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg font-medium"
                    >
                        排序：{sortKey === 'employees' ? '在岗人数' : sortKey === 'shortage' ? '缺工人数' : '默认'}
                        <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                </div>

                <div className="divide-y divide-slate-200/70">
                    {sortedCompanies.map(company => (
                        <div key={company.name} className="p-4 bg-white hover:bg-slate-50 transition-colors">
                            <div className="flex items-start gap-3 mb-3">
                                <input
                                    type="checkbox"
                                    checked={selectedCompanies.has(company.name)}
                                    onChange={() => toggleSelectCompany(company.name)}
                                    className="mt-1 rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                                />
                                <div className="flex-1 min-w-0">
                                    <button
                                        onClick={() => handleViewDetail(company.name)}
                                        className="text-base font-bold text-[#1E3A5F] hover:underline text-left truncate block w-full leading-snug"
                                    >
                                        {company.name}
                                    </button>
                                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 mt-1.5">
                                        <PolicyBadge industry={company.industry} />
                                        <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700">{company.industry}</span>
                                        <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700">{company.town}</span>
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
                                            company.shortage > 0 ? 'text-rose-700' : 'text-slate-900'
                                        }`}
                                    >
                                        {company.shortage || 0}
                                    </div>
                                </div>
                                <div className="bg-slate-50 border border-slate-200/60 rounded-lg p-2 text-center">
                                    <div className="text-xs text-slate-500 mb-0.5">流失率</div>
                                    <div
                                        className={`gov-num text-sm font-bold ${
                                            company.turnoverRate > 10 ? 'text-amber-700' : 'text-slate-900'
                                        }`}
                                    >
                                        {!isNaN(company.turnoverRate) ? company.turnoverRate.toFixed(1) : '0.0'}%
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                    <thead className="bg-slate-100/80 border-b border-slate-200">
                        <tr>
                            <th className="px-4 py-3.5 text-left w-10">
                                <input
                                    type="checkbox"
                                    checked={selectedCompanies.size === companies.length && companies.length > 0}
                                    onChange={toggleSelectAll}
                                    className="rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                                />
                            </th>
                            <th className="px-4 py-3.5 text-left font-semibold text-slate-700">
                                <SortButton column="name" label="企业名称" />
                            </th>
                            <th className="px-4 py-3.5 text-left font-semibold text-slate-700">
                                <SortButton column="industry" label="所属行业" />
                            </th>
                            <th className="px-4 py-3.5 text-left font-semibold text-slate-700">
                                <SortButton column="town" label="所属乡镇" />
                            </th>
                            <th className="px-4 py-3.5 text-right font-semibold text-slate-700">
                                <SortButton column="employees" label="在岗人数" right />
                            </th>
                            <th className="px-4 py-3.5 text-right font-semibold text-slate-700">
                                <SortButton column="shortage" label="缺工人数（缺工率）" right />
                            </th>
                            <th className="px-4 py-3.5 text-right font-semibold text-slate-700">
                                <SortButton column="turnoverRate" label="流失率" right />
                            </th>
                            <th className="px-4 py-3.5 text-center font-semibold text-slate-700">档案</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70">
                        {sortedCompanies.map(company => {
                            const shortageRate =
                                company.employees > 0 ? ((company.shortage / company.employees) * 100).toFixed(1) : '0.0';

                            return (
                                <tr key={company.name} className="hover:bg-blue-50/50 transition-colors">
                                    <td className="px-4 py-3.5">
                                        <input
                                            type="checkbox"
                                            checked={selectedCompanies.has(company.name)}
                                            onChange={() => toggleSelectCompany(company.name)}
                                            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                        />
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <button
                                            onClick={() => handleViewDetail(company.name)}
                                            className="font-semibold text-blue-600 hover:text-blue-800 hover:underline text-left cursor-pointer"
                                        >
                                            {company.name}
                                        </button>
                                    </td>
                                    <td className="px-4 py-3.5 text-slate-700">
                                        <div className="flex items-center gap-1.5">
                                            <span>{company.industry}</span>
                                            <PolicyBadge industry={company.industry} />
                                        </div>
                                    </td>
                                    <td className="px-4 py-3.5 text-slate-700">{company.town}</td>
                                    <td className="gov-num px-4 py-3.5 text-right text-slate-900 font-bold">
                                        {company.employees.toLocaleString()}
                                    </td>
                                    <td className="gov-num px-4 py-3.5 text-right">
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
                                        <span className="text-xs text-slate-500 ml-1">({shortageRate}%)</span>
                                    </td>
                                    <td className="gov-num px-4 py-3.5 text-right">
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
                                    <td className="px-4 py-3.5 text-center">
                                        <button
                                            onClick={() => handleViewDetail(company.name)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer"
                                        >
                                            <Eye className="w-3.5 h-3.5" />
                                            查看
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs md:text-sm text-slate-600">
                <div>
                    共计 <strong className="gov-num text-slate-900">{companies.length}</strong> 家企业
                </div>
                {sortKey && (
                    <div>
                        当前按{' '}
                        <strong>
                            {sortKey === 'name'
                                ? '企业名称'
                                : sortKey === 'employees'
                                  ? '在岗人数'
                                  : sortKey === 'shortage'
                                    ? '缺工人数'
                                    : sortKey === 'turnoverRate'
                                      ? '流失率'
                                      : sortKey}
                        </strong>{' '}
                        {sortDirection === 'asc' ? '升序' : '降序'}排列
                    </div>
                )}
            </div>
        </div>
    );
}

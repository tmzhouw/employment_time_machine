'use client';

import { useState } from 'react';
import { IndustryStat } from '@/lib/data';
import { IndustryDetailModal } from './IndustryDetailModal';
import { PolicyBadge, ChartUnitBadge } from '@/components/ui/GovPrimitives';

interface IndustryDetailTableProps {
    data: IndustryStat[];
}

export function IndustryDetailTable({ data }: IndustryDetailTableProps) {
    const [selectedIndustry, setSelectedIndustry] = useState<string | null>(null);

    return (
        <>
            <div className="bg-white rounded-xl shadow-xs border border-slate-200/90 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <h3 className="text-base md:text-lg font-bold text-slate-900">全市重点行业监测明细表</h3>
                        <p className="text-xs text-slate-600 mt-0.5">点击行业名称可调阅该行业下属重点企业名单与月度曲线</p>
                    </div>
                    <ChartUnitBadge text="单位：家 / 人 / %" />
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700">
                                <th className="text-left py-3 px-5 font-semibold">行业名称与政策定位</th>
                                <th className="text-right py-3 px-4 font-semibold">企业数</th>
                                <th className="text-right py-3 px-4 font-semibold">在岗总数</th>
                                <th className="text-right py-3 px-4 font-semibold">企均规模</th>
                                <th className="text-right py-3 px-4 font-semibold">缺工人数</th>
                                <th className="text-right py-3 px-4 font-semibold">缺工率</th>
                                <th className="text-right py-3 px-4 font-semibold">流失率</th>
                                <th className="text-left py-3 px-5 font-semibold">主要集聚乡镇</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {data.map(ind => (
                                <tr key={ind.name} className="hover:bg-blue-50/50 transition-colors">
                                    <td className="py-3.5 px-5">
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => setSelectedIndustry(ind.name)}
                                                className="font-semibold text-blue-600 hover:text-blue-800 hover:underline transition-colors cursor-pointer text-left"
                                            >
                                                {ind.name}
                                            </button>
                                            <PolicyBadge industry={ind.name} />
                                        </div>
                                    </td>
                                    <td className="gov-num py-3.5 px-4 text-right text-slate-700">{ind.companyCount}</td>
                                    <td className="gov-num py-3.5 px-4 text-right font-bold text-slate-900">
                                        {ind.totalEmployees.toLocaleString()}
                                    </td>
                                    <td className="gov-num py-3.5 px-4 text-right text-slate-700">{ind.avgEmployeesPerCompany}</td>
                                    <td className="gov-num py-3.5 px-4 text-right text-rose-700 font-semibold">
                                        {ind.shortageCount.toLocaleString()}
                                    </td>
                                    <td className="gov-num py-3.5 px-4 text-right">
                                        <span
                                            className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                                                ind.shortageRate > 5
                                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                    : ind.shortageRate > 2
                                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                      : 'bg-teal-50 text-teal-800 border-teal-200'
                                            }`}
                                        >
                                            {ind.shortageRate.toFixed(2)}%
                                        </span>
                                    </td>
                                    <td className="gov-num py-3.5 px-4 text-right">
                                        <span
                                            className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                                                ind.turnoverRate > 8
                                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                    : ind.turnoverRate > 4
                                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                      : 'bg-slate-100 text-slate-700 border-slate-200'
                                            }`}
                                        >
                                            {ind.turnoverRate.toFixed(2)}%
                                        </span>
                                    </td>
                                    <td className="py-3.5 px-5 text-slate-700 font-medium">{ind.topTown}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <IndustryDetailModal
                industryName={selectedIndustry}
                onClose={() => setSelectedIndustry(null)}
            />
        </>
    );
}

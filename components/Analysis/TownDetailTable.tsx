'use client';

import { useState } from 'react';
import { TownStat } from '@/lib/data';
import { TownDetailModal } from './TownDetailModal';
import { PolicyBadge, ChartUnitBadge } from '@/components/ui/GovPrimitives';

interface TownDetailTableProps {
    data: TownStat[];
}

export function TownDetailTable({ data }: TownDetailTableProps) {
    const [selectedTown, setSelectedTown] = useState<string | null>(null);

    return (
        <div className="bg-white rounded-xl shadow-xs border border-slate-200/90 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                    <h3 className="text-base md:text-lg font-bold text-slate-900">全市各乡镇用工监测明细表</h3>
                    <p className="text-xs text-slate-600 mt-0.5">点击乡镇名称可查看辖区内重点监测企业清单与趋势</p>
                </div>
                <ChartUnitBadge text="单位：家 / 人 / %" />
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700">
                            <th className="text-left py-3 px-5 font-semibold">乡镇（街道/园区）</th>
                            <th className="text-right py-3 px-4 font-semibold">企业数</th>
                            <th className="text-right py-3 px-4 font-semibold">在岗总数</th>
                            <th className="text-right py-3 px-4 font-semibold">缺工人数</th>
                            <th className="text-right py-3 px-4 font-semibold">缺工率</th>
                            <th className="text-right py-3 px-4 font-semibold">流失率</th>
                            <th className="text-left py-3 px-5 font-semibold">主导产业</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {data.map(town => (
                            <tr key={town.name} className="hover:bg-blue-50/50 transition-colors">
                                <td className="py-3.5 px-5 font-medium text-slate-900">
                                    <button
                                        onClick={() => setSelectedTown(town.name)}
                                        className="font-semibold text-blue-600 hover:text-blue-800 hover:underline transition-colors cursor-pointer text-left"
                                    >
                                        {town.name}
                                    </button>
                                </td>
                                <td className="gov-num py-3.5 px-4 text-right text-slate-700">{town.companyCount}</td>
                                <td className="gov-num py-3.5 px-4 text-right font-bold text-slate-900">
                                    {town.totalEmployees.toLocaleString()}
                                </td>
                                <td className="gov-num py-3.5 px-4 text-right text-rose-700 font-semibold">
                                    {town.shortageCount.toLocaleString()}
                                </td>
                                <td className="gov-num py-3.5 px-4 text-right">
                                    <span
                                        className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                                            town.shortageRate > 5
                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                : town.shortageRate > 2
                                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                  : 'bg-teal-50 text-teal-800 border-teal-200'
                                        }`}
                                    >
                                        {town.shortageRate.toFixed(2)}%
                                    </span>
                                </td>
                                <td className="gov-num py-3.5 px-4 text-right">
                                    <span
                                        className={`px-2 py-0.5 rounded text-xs font-semibold border ${
                                            town.turnoverRate > 8
                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                : town.turnoverRate > 4
                                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                                        }`}
                                    >
                                        {town.turnoverRate.toFixed(2)}%
                                    </span>
                                </td>
                                <td className="py-3.5 px-5 text-slate-700">
                                    <div className="flex items-center gap-1.5">
                                        <span className="font-medium">{town.topIndustry}</span>
                                        <PolicyBadge industry={town.topIndustry} />
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <TownDetailModal
                townName={selectedTown}
                onClose={() => setSelectedTown(null)}
            />
        </div>
    );
}

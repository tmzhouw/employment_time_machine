'use client';

import React from 'react';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import type { ReportPeriodDescriptor } from '@/lib/report-engine';

interface TalentProps {
    data: { type: string; count: number; percentage: number }[];
    salaryBenchmarks?: {
        generalAvg: number;
        techAvg: number;
        mgmtAvg: number;
        plannedRecruitment: number;
    };
    periodInfo?: ReportPeriodDescriptor;
}

const COLORS = ['#1e3a5f', '#2c5282', '#3182ce', '#4299e1', '#63b3ed'];

export function TalentAnalysis({ data, salaryBenchmarks, periodInfo }: TalentProps) {
    const endLabel = periodInfo?.endPointLabel || '期末';
    const totalShortage = data.reduce((a, b) => a + b.count, 0);
    const hasSalary = Boolean(
        salaryBenchmarks &&
            (salaryBenchmarks.generalAvg > 0 ||
                salaryBenchmarks.techAvg > 0 ||
                salaryBenchmarks.mgmtAvg > 0)
    );

    return (
        <section className="mb-6 print:mb-6">
            <h2 className="text-xl font-bold pb-2 mb-4 text-[#1e3a5f] border-b-2 border-[#1e3a5f] font-serif">
                六、人才需求分析
            </h2>

            {data.length === 0 ? (
                <div className="p-6 rounded border border-slate-200 bg-slate-50 text-center text-sm text-gray-500 mb-4">
                    当期监测企业暂未上报分类岗位缺编明细。
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-8 mb-4">
                    <div>
                        <h3 className="text-sm font-bold text-[#2c5282] mb-3">
                            图6：{endLabel}急缺岗位类型分布
                        </h3>
                        <div className="h-[230px] sm:h-[250px] w-full border border-slate-100 bg-white">
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={data}
                                        cx="50%"
                                        cy="45%"
                                        innerRadius={45}
                                        outerRadius={76}
                                        paddingAngle={2}
                                        dataKey="count"
                                        nameKey="type"
                                    >
                                        {data.map((_, index) => (
                                            <Cell
                                                key={`cell-${index}`}
                                                fill={COLORS[index % COLORS.length]}
                                            />
                                        ))}
                                    </Pie>
                                    <Tooltip
                                        formatter={(val: any, name: any) => [
                                            `${Number(val).toLocaleString()}人`,
                                            name,
                                        ]}
                                    />
                                    <Legend
                                        layout="horizontal"
                                        align="center"
                                        verticalAlign="bottom"
                                        wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
                                    />
                                    <text
                                        x="50%"
                                        y="41%"
                                        textAnchor="middle"
                                        dominantBaseline="middle"
                                        className="text-xs fill-gray-400"
                                    >
                                        急缺合计
                                    </text>
                                    <text
                                        x="50%"
                                        y="49%"
                                        textAnchor="middle"
                                        dominantBaseline="middle"
                                        className="text-base font-bold fill-[#1e3a5f]"
                                    >
                                        {totalShortage.toLocaleString()}人
                                    </text>
                                </PieChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    <div>
                        <h3 className="text-sm font-bold text-[#2c5282] mb-3">
                            表4：{endLabel}急缺岗位统计
                        </h3>
                        <div className="overflow-hidden border border-slate-200 rounded">
                            <table className="w-full text-xs">
                                <thead className="bg-[#1e3a5f] text-white">
                                    <tr>
                                        <th className="p-2 text-left font-semibold">岗位类型</th>
                                        <th className="p-2 text-right font-semibold">需求人数</th>
                                        <th className="p-2 text-right font-semibold">占比</th>
                                        {hasSalary && (
                                            <th className="p-2 text-right font-semibold">
                                                样本均薪
                                            </th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {data.map((row, idx) => {
                                        let avgSal = 0;
                                        if (salaryBenchmarks) {
                                            if (row.type.includes('普工'))
                                                avgSal = salaryBenchmarks.generalAvg;
                                            else if (row.type.includes('技工'))
                                                avgSal = salaryBenchmarks.techAvg;
                                            else if (row.type.includes('管理'))
                                                avgSal = salaryBenchmarks.mgmtAvg;
                                        }
                                        return (
                                            <tr key={idx}>
                                                <td className="p-2">{row.type}</td>
                                                <td className="p-2 text-right font-mono text-[#b8860b] font-bold">
                                                    {row.count.toLocaleString()}
                                                </td>
                                                <td className="p-2 text-right">{row.percentage}%</td>
                                                {hasSalary && (
                                                    <td className="p-2 text-right font-mono text-gray-600">
                                                        {avgSal > 0
                                                            ? `${avgSal.toLocaleString()}元`
                                                            : '—'}
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })}
                                    <tr className="bg-slate-50 font-bold">
                                        <td className="p-2">合计</td>
                                        <td className="p-2 text-right font-mono">
                                            {totalShortage.toLocaleString()}
                                        </td>
                                        <td className="p-2 text-right">100%</td>
                                        {hasSalary && <td className="p-2 text-right">—</td>}
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        {salaryBenchmarks && salaryBenchmarks.plannedRecruitment > 0 && (
                            <div className="mt-3 px-3 py-2 rounded bg-slate-50 border border-slate-200 text-xs text-gray-600">
                                下阶段企业计划招募人数合计：
                                <strong className="font-mono text-[#b8860b] ml-1">
                                    {salaryBenchmarks.plannedRecruitment.toLocaleString()}人
                                </strong>
                            </div>
                        )}
                    </div>
                </div>
            )}

            <p className="leading-relaxed text-sm text-gray-700">
                从人才需求结构来看，<strong>普工</strong>需求依然占据主体地位，反映出重点制造产业的用工特性。
                <strong>技工</strong>需求紧随其后，表明企业对技能型人才的需求日益迫切。管理及其他岗位的需求相对平稳。
            </p>
        </section>
    );
}

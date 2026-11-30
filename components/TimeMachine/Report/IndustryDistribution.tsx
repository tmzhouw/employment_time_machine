'use client';

import React from 'react';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';

interface IndustryDistProps {
    data: { name: string; value: number }[];
    totalEmployees: number;
}

const COLORS = [
    '#1e3a5f',
    '#2563eb',
    '#0ea5e9',
    '#10b981',
    '#d97706',
    '#6366f1',
    '#64748b',
    '#cbd5e1',
];

export function IndustryDistribution({ data, totalEmployees }: IndustryDistProps) {
    const tableData = data.map((d) => ({
        ...d,
        percentage: totalEmployees > 0 ? ((d.value / totalEmployees) * 100).toFixed(1) : '0.0',
    }));

    const top1 = tableData[0];
    const top2 = tableData[1];

    return (
        <section className="mb-8 print:mb-8">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-4 sm:mb-5">
                三、行业分布分析
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-7 mb-5">
                <div>
                    <h3 className="text-sm font-bold text-[#2c5282] mb-2.5">
                        图3：各行业在岗用工规模占比
                    </h3>
                    <div
                        data-word-chart="industry-pie"
                        className="h-[290px] w-full border border-slate-200/80 rounded-xl bg-white p-2"
                    >
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={data}
                                    cx="50%"
                                    cy="45%"
                                    innerRadius={54}
                                    outerRadius={86}
                                    paddingAngle={2}
                                    dataKey="value"
                                >
                                    {data.map((_, index) => (
                                        <Cell
                                            key={`cell-${index}`}
                                            fill={COLORS[index % COLORS.length]}
                                        />
                                    ))}
                                </Pie>
                                <Tooltip
                                    formatter={(val: any) => [
                                        `${Number(val).toLocaleString()} 人`,
                                        '在岗人数',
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
                                    className="text-xs fill-slate-400"
                                >
                                    在岗总规模
                                </text>
                                <text
                                    x="50%"
                                    y="49%"
                                    textAnchor="middle"
                                    dominantBaseline="middle"
                                    className="text-base font-bold fill-[#1e3a5f]"
                                >
                                    {totalEmployees.toLocaleString()}
                                </text>
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                <div>
                    <h3 className="text-sm font-bold text-[#2c5282] mb-2.5">
                        表2：分行业在岗规模及占比明细
                    </h3>
                    <div className="overflow-hidden">
                        <table className="report-table text-xs sm:text-sm w-full">
                            <thead>
                                <tr>
                                    <th>行业类别</th>
                                    <th className="text-right">在岗规模（人）</th>
                                    <th className="text-right">占比</th>
                                </tr>
                            </thead>
                            <tbody>
                                {tableData.slice(0, 10).map((row, idx) => (
                                    <tr key={idx}>
                                        <td className="font-medium">{row.name}</td>
                                        <td className="gov-num text-right font-mono">
                                            {row.value.toLocaleString()}
                                        </td>
                                        <td className="gov-num text-right">{row.percentage}%</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <p className="indent-8 leading-relaxed text-sm sm:text-base text-slate-700">
                从行业吸纳就业结构来看，
                {top1 ? (
                    <>
                        <strong>{top1.name}</strong>产业在岗规模达{' '}
                        <strong>{top1.value.toLocaleString()}</strong> 人（占比{' '}
                        <strong>{top1.percentage}%</strong>），位居全市首位
                    </>
                ) : (
                    '重点制造业稳居就业吸纳主体地位'
                )}
                {top2 ? (
                    <>
                        ；<strong>{top2.name}</strong>产业以{' '}
                        <strong>{top2.value.toLocaleString()}</strong> 人（占比{' '}
                        <strong>{top2.percentage}%</strong>）紧随其后。
                    </>
                ) : (
                    '。'
                )}
                传统优势产业与新兴成长产业协同发力，共同构筑起全市工业就业核心支撑极。
            </p>
        </section>
    );
}

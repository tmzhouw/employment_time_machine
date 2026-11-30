'use client';

import React from 'react';
import { TownComparisonChart } from './ReportCharts';
import type { ReportPeriodDescriptor } from '@/lib/report-engine';

interface TownData {
    name: string;
    employees: number;
    companies: number;
    percentage: number;
}

export function TownAnalysis({
    townData,
    periodInfo,
}: {
    townData: TownData[];
    periodInfo?: ReportPeriodDescriptor;
}) {
    const endLabel = periodInfo?.endPointLabel || '期末';

    const chartData = [...townData]
        .sort((a, b) => {
            if (a.name === '其他乡镇') return 1;
            if (b.name === '其他乡镇') return -1;
            return b.employees - a.employees;
        })
        .slice(0, 11);

    return (
        <section className="mb-8 sm:mb-10">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-4 sm:mb-5">
                五、区域分布分析
            </h2>

            <div className="mb-6" data-word-chart="town-bar">
                <TownComparisonChart
                    data={chartData}
                    title={`图4：各乡镇（园区）${endLabel}在岗用工规模对比`}
                    description={`按${endLabel}在岗人数排序的前 10 个重点乡镇及园区`}
                />
            </div>

            <div className="mb-5 overflow-x-auto">
                <h3 className="text-sm font-bold text-[#2c5282] mb-2.5">
                    表3：重点乡镇（园区）用工分布明细
                </h3>
                <table className="report-table text-xs sm:text-sm w-full">
                    <thead>
                        <tr>
                            <th>乡镇 / 园区</th>
                            <th className="text-right">监测企业数（家）</th>
                            <th className="text-right">{endLabel}在岗人数（人）</th>
                            <th className="text-right">占全市比重</th>
                        </tr>
                    </thead>
                    <tbody>
                        {townData.map((item, index) => (
                            <tr key={index}>
                                <td className="font-medium">{item.name}</td>
                                <td className="gov-num text-right">{item.companies}</td>
                                <td className="gov-num text-right">
                                    {item.employees.toLocaleString()}
                                </td>
                                <td className="gov-num text-right">{item.percentage}%</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <p className="indent-8 leading-relaxed text-sm sm:text-base text-slate-700">
                从乡镇空间承载格局来看，
                <span className="font-semibold text-[#1e3a5f]"> {townData[0]?.name} </span>
                依托重点工业园区载体，集聚监测企业 {townData[0]?.companies} 家、{endLabel}在岗{' '}
                {townData[0]?.employees.toLocaleString()} 人，占全市监测用工总量的{' '}
                {townData[0]?.percentage}%，稳居首位。
                {townData[1] && (
                    <>
                        <span className="font-semibold text-[#1e3a5f]"> {townData[1].name} </span>
                        位列第二，拥有监测企业 {townData[1].companies} 家、{endLabel}在岗{' '}
                        {townData[1].employees.toLocaleString()} 人（占比 {townData[1].percentage}%）。
                    </>
                )}
            </p>
        </section>
    );
}

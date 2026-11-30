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

const COLORS = ['#1e3a5f', '#2563eb', '#d97706', '#0ea5e9'];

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
        <section className="mb-8 print:mb-8">
            <h2 className="report-section-title text-xl sm:text-2xl pb-2 mb-4 sm:mb-5">
                {hasSalary ? '六、人才需求与薪酬参考分析' : '六、紧缺人才与招募需求分析'}
            </h2>

            {data.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-center text-sm text-slate-500 mb-4">
                    当期监测企业暂未上报分类岗位缺编明细。
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-7 mb-5">
                    <div>
                        <h3 className="text-sm font-bold text-[#2c5282] mb-2.5">
                            图5：{endLabel}急缺岗位结构占比
                        </h3>
                        <div
                            data-word-chart="talent-pie"
                            className="h-[240px] sm:h-[260px] w-full border border-slate-200/80 rounded-xl bg-white p-2"
                        >
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={data}
                                        cx="50%"
                                        cy="45%"
                                        innerRadius={48}
                                        outerRadius={78}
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
                                            `${Number(val).toLocaleString()} 人`,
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
                                        className="text-xs fill-slate-400"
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
                        <h3 className="text-sm font-bold text-[#2c5282] mb-2.5">
                            {hasSalary
                                ? `表4：${endLabel}分类急缺岗位与薪酬参考统计`
                                : `表4：${endLabel}分类急缺岗位需求统计`}
                        </h3>
                        <div className="overflow-hidden">
                            <table className="report-table text-xs sm:text-sm w-full">
                                <thead>
                                    <tr>
                                        <th>岗位类型</th>
                                        <th className="text-right">急缺人数</th>
                                        <th className="text-right">占比</th>
                                        {hasSalary && <th className="text-right">样本均薪参考</th>}
                                    </tr>
                                </thead>
                                <tbody>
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
                                                <td className="font-medium">{row.type}</td>
                                                <td className="gov-num text-right font-mono text-[#8a6a00] font-bold">
                                                    {row.count.toLocaleString()}
                                                </td>
                                                <td className="gov-num text-right">
                                                    {row.percentage}%
                                                </td>
                                                {hasSalary && (
                                                    <td className="gov-num text-right text-slate-600">
                                                        {avgSal > 0
                                                            ? `${avgSal.toLocaleString()} 元/月`
                                                            : '—'}
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })}
                                    <tr className="bg-slate-100 font-bold">
                                        <td>合计</td>
                                        <td className="gov-num text-right">
                                            {totalShortage.toLocaleString()}
                                        </td>
                                        <td className="gov-num text-right">100%</td>
                                        {hasSalary && <td className="text-right">—</td>}
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        {salaryBenchmarks && salaryBenchmarks.plannedRecruitment > 0 && (
                            <div className="mt-3 px-3.5 py-2.5 rounded-lg bg-blue-50/70 border border-blue-100 text-xs text-slate-700">
                                下阶段企业上报计划招募人数合计：
                                <strong className="gov-num text-[#1e3a5f] ml-1">
                                    {salaryBenchmarks.plannedRecruitment.toLocaleString()} 人
                                </strong>
                            </div>
                        )}
                    </div>
                </div>
            )}

            <p className="indent-8 leading-relaxed text-sm sm:text-base text-slate-700">
                从岗位紧缺结构来看，一线<strong>普工/操作工</strong>与<strong>技能型技工</strong>
                仍是当前工业企业缺口主体，既反映出订单生产对熟练操作工的刚性需求，也凸显出产业设备升级背景下机电维修、质检、数控等中高级技工的定向引育需求。
            </p>
        </section>
    );
}

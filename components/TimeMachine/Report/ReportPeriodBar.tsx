'use client';

import React, { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Calendar, Printer, FileCheck2, Sparkles } from 'lucide-react';
import clsx from 'clsx';
import type { ReportPeriodKey, ReportPeriodOption } from '@/lib/report-engine';

interface ReportPeriodBarProps {
    years: string[];
    activeYear: string;
    activePeriod: ReportPeriodKey;
    periodOptions: ReportPeriodOption[];
    periodLabel: string;
}

const MOBILE_QUARTER_SHORT: Record<string, string> = {
    Q1: '一季度',
    Q2: '二季度',
    Q3: '三季度',
    Q4: '四季度',
};

export function ReportPeriodBar({
    years,
    activeYear,
    activePeriod,
    periodOptions,
    periodLabel,
}: ReportPeriodBarProps) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const switchYear = (nextYear: string) => {
        if (nextYear === activeYear) return;
        startTransition(() => {
            router.push(`/report?year=${nextYear}`);
        });
    };

    const switchPeriod = (opt: ReportPeriodOption) => {
        if (!opt.available || opt.key === activePeriod) return;
        startTransition(() => {
            router.push(`/report?year=${activeYear}&period=${opt.key}`);
        });
    };

    const quarterOptions = periodOptions.filter((o) => o.key !== 'annual');
    const annualOption = periodOptions.find((o) => o.key === 'annual');

    return (
        <div
            className={clsx(
                'container mx-auto max-w-[210mm] mb-3.5 sm:mb-5 px-3 sm:px-0 print:hidden no-print transition-opacity',
                isPending && 'opacity-70 pointer-events-none'
            )}
        >
            <div className="bg-white/95 backdrop-blur-sm rounded-xl sm:rounded-lg border border-slate-200 shadow-sm p-3 sm:p-5 space-y-2.5 sm:space-y-3.5">
                {/* 顶部一行：年份选择 + 打印/导出 PDF 按钮（手机端紧凑单行不换行） */}
                <div className="flex items-center justify-between gap-2 pb-2.5 sm:pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 overflow-x-auto no-scrollbar">
                        <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
                            <Calendar className="w-4 h-4 text-[#1e3a5f]" />
                            报告年度
                        </span>
                        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                            {years.map((y) => {
                                const selected = y === activeYear;
                                return (
                                    <button
                                        key={y}
                                        type="button"
                                        onClick={() => switchYear(y)}
                                        className={clsx(
                                            'gov-num px-2.5 sm:px-3 py-1 rounded-full text-xs sm:text-sm font-semibold border transition-all cursor-pointer whitespace-nowrap',
                                            selected
                                                ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-xs'
                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#2c5282]/50 hover:text-[#1e3a5f]'
                                        )}
                                    >
                                        {y}
                                        <span className="hidden sm:inline">年</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#2c5282] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                        <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#eab308]" />
                        <span className="sm:hidden">导出 PDF</span>
                        <span className="hidden sm:inline">打印 / 导出 PDF</span>
                    </button>
                </div>

                {/* 手机端紧凑布局：4 季度单排分段 + 年度报告整行条 */}
                <div className="sm:hidden space-y-2">
                    <div className="grid grid-cols-4 gap-1.5 bg-slate-100/90 p-1 rounded-lg">
                        {quarterOptions.map((opt) => {
                            const isSelected = opt.key === activePeriod;
                            return (
                                <button
                                    key={opt.key}
                                    type="button"
                                    disabled={!opt.available}
                                    onClick={() => switchPeriod(opt)}
                                    className={clsx(
                                        'flex flex-col items-center justify-center py-1.5 px-1 rounded-md text-center transition-all',
                                        !opt.available
                                            ? 'text-slate-400 opacity-50 cursor-not-allowed'
                                            : isSelected
                                              ? 'bg-[#1e3a5f] text-white shadow-xs font-bold'
                                              : 'text-slate-700 hover:bg-white/80 font-medium'
                                    )}
                                >
                                    <span className="text-xs leading-tight">
                                        {MOBILE_QUARTER_SHORT[opt.key] || opt.shortLabel}
                                    </span>
                                    <span
                                        className={clsx(
                                            'gov-num text-[10px] mt-0.5 leading-none',
                                            isSelected
                                                ? 'text-slate-200'
                                                : opt.statusBadge && !opt.isComplete
                                                  ? 'text-[#b8860b]'
                                                  : 'text-slate-400'
                                        )}
                                    >
                                        {opt.statusBadge && !opt.isComplete
                                            ? opt.statusBadge
                                            : opt.subLabel}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {annualOption && (
                        <button
                            type="button"
                            disabled={!annualOption.available}
                            onClick={() => switchPeriod(annualOption)}
                            className={clsx(
                                'w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-all',
                                annualOption.key === activePeriod
                                    ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-xs font-bold'
                                    : 'bg-slate-50/90 text-slate-700 border-slate-200 font-semibold'
                            )}
                        >
                            <span className="inline-flex items-center gap-1.5">
                                <Sparkles
                                    className={clsx(
                                        'w-3.5 h-3.5 shrink-0',
                                        annualOption.key === activePeriod
                                            ? 'text-[#eab308]'
                                            : 'text-[#b8860b]'
                                    )}
                                />
                                <span>{annualOption.shortLabel}</span>
                                <span
                                    className={clsx(
                                        'gov-num text-[11px] font-normal',
                                        annualOption.key === activePeriod
                                            ? 'text-slate-200'
                                            : 'text-slate-400'
                                    )}
                                >
                                    ({annualOption.subLabel})
                                </span>
                            </span>
                            {annualOption.statusBadge && (
                                <span
                                    className={clsx(
                                        'text-[10px] px-1.5 py-0.5 rounded font-medium',
                                        annualOption.key === activePeriod
                                            ? 'bg-white/15 text-white'
                                            : annualOption.isComplete
                                              ? 'bg-[#f0f4ff] text-[#1e3a5f]'
                                              : 'bg-amber-50 text-[#b8860b] border border-amber-200/80'
                                    )}
                                >
                                    {annualOption.statusBadge}
                                </span>
                            )}
                        </button>
                    )}
                </div>

                {/* 桌面端布局：五档并排卡片 */}
                <div className="hidden sm:grid sm:grid-cols-5 gap-2">
                    {periodOptions.map((opt) => {
                        const isSelected = opt.key === activePeriod;
                        const isAnnual = opt.key === 'annual';
                        return (
                            <button
                                key={opt.key}
                                type="button"
                                disabled={!opt.available}
                                onClick={() => switchPeriod(opt)}
                                className={clsx(
                                    'relative flex flex-col items-start justify-between p-3 rounded-lg border text-left transition-all',
                                    !opt.available
                                        ? 'bg-slate-50/70 border-slate-100 text-slate-400 cursor-not-allowed opacity-60'
                                        : isSelected
                                          ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-sm cursor-pointer'
                                          : 'bg-slate-50/80 hover:bg-white text-slate-800 border-slate-200 hover:border-[#2c5282]/50 cursor-pointer'
                                )}
                            >
                                <div className="w-full flex items-center justify-between gap-1">
                                    <span className="text-sm font-bold tracking-tight flex items-center gap-1">
                                        {isAnnual && (
                                            <Sparkles
                                                className={clsx(
                                                    'w-3.5 h-3.5 shrink-0',
                                                    isSelected ? 'text-[#eab308]' : 'text-[#b8860b]'
                                                )}
                                            />
                                        )}
                                        {opt.shortLabel}
                                    </span>
                                </div>

                                <div className="mt-1.5 w-full flex items-center justify-between gap-1 flex-wrap">
                                    <span
                                        className={clsx(
                                            'gov-num text-[11px]',
                                            isSelected ? 'text-slate-200' : 'text-slate-500'
                                        )}
                                    >
                                        {opt.subLabel}
                                    </span>
                                    {opt.statusBadge && (
                                        <span
                                            className={clsx(
                                                'text-[10px] px-1.5 py-0.5 rounded font-medium leading-none',
                                                isSelected
                                                    ? 'bg-white/15 text-white'
                                                    : !opt.available
                                                      ? 'bg-slate-200/70 text-slate-500'
                                                      : opt.isComplete
                                                        ? 'bg-[#f0f4ff] text-[#1e3a5f] border border-blue-200/70'
                                                        : 'bg-amber-50/80 text-[#b8860b] border border-amber-200/80'
                                            )}
                                        >
                                            {opt.statusBadge}
                                        </span>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </div>

                {/* 当前期次状态行（桌面端完整显示，手机端精简不冗余） */}
                <div className="hidden sm:flex items-center justify-between gap-2 text-xs text-slate-500 pt-0.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5">
                        <FileCheck2 className="w-3.5 h-3.5 text-[#1e3a5f] shrink-0" />
                        当前生成期次：
                        <strong className="text-[#1e3a5f]">{periodLabel}</strong>
                    </span>
                    <span className="text-[11px] text-slate-400">
                        支持 A4 公文标准版式直接打印或另存为 PDF（Cmd/Ctrl + P）
                    </span>
                </div>
            </div>
        </div>
    );
}

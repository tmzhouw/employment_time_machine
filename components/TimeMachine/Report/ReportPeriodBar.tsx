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

    return (
        <div
            className={clsx(
                'container mx-auto max-w-[210mm] mb-5 px-2 sm:px-0 print:hidden no-print transition-opacity',
                isPending && 'opacity-70 pointer-events-none'
            )}
        >
            <div className="bg-white/95 backdrop-blur-sm rounded-lg border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3.5">
                {/* Top Row: Year Pills + Print/PDF Action */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
                            <Calendar className="w-4 h-4 text-[#1e3a5f]" />
                            报告年度
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                            {years.map((y) => {
                                const selected = y === activeYear;
                                return (
                                    <button
                                        key={y}
                                        type="button"
                                        onClick={() => switchYear(y)}
                                        className={clsx(
                                            'gov-num px-3 py-1 rounded-full text-xs sm:text-sm font-semibold border transition-all cursor-pointer',
                                            selected
                                                ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-xs'
                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#2c5282]/50 hover:text-[#1e3a5f]'
                                        )}
                                    >
                                        {y}年
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#2c5282] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
                    >
                        <Printer className="w-4 h-4 text-[#eab308]" />
                        <span>打印 / 导出 PDF</span>
                    </button>
                </div>

                {/* Second Row: 4 Quarterly Reports + 1 Annual Report Segmented Selector */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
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
                                    'relative flex flex-col items-start justify-between p-2.5 sm:p-3 rounded-lg border text-left transition-all',
                                    isAnnual && 'col-span-2 sm:col-span-1',
                                    !opt.available
                                        ? 'bg-slate-50/70 border-slate-100 text-slate-400 cursor-not-allowed opacity-60'
                                        : isSelected
                                          ? 'bg-[#1e3a5f] text-white border-[#1e3a5f] shadow-sm cursor-pointer'
                                          : 'bg-slate-50/80 hover:bg-white text-slate-800 border-slate-200 hover:border-[#2c5282]/50 cursor-pointer'
                                )}
                            >
                                <div className="w-full flex items-center justify-between gap-1">
                                    <span className="text-xs sm:text-sm font-bold tracking-tight flex items-center gap-1">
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

                {/* Current Active Scope Status Note */}
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 pt-0.5 flex-wrap">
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

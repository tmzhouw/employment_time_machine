'use client';

import React, { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Calendar, Printer, FileCheck2, Sparkles } from 'lucide-react';
import clsx from 'clsx';
import { WordExportButton } from './WordExportButton';
import type { ReportPeriodKey, ReportPeriodOption } from '@/lib/report-engine';
import type { WordReportExportPayload } from '@/lib/word-report-builder';

interface ReportPeriodBarProps {
    years: string[];
    activeYear: string;
    activePeriod: ReportPeriodKey;
    periodOptions: ReportPeriodOption[];
    exportFilenameBase: string;
    periodLabel: string;
    reportData?: WordReportExportPayload;
}

export function ReportPeriodBar({
    years,
    activeYear,
    activePeriod,
    periodOptions,
    exportFilenameBase,
    periodLabel,
    reportData,
}: ReportPeriodBarProps) {
    const router = useRouter();
    const [isPending, startTransition] = useTransition();

    const switchYear = (nextYear: string) => {
        if (nextYear === activeYear) return;
        startTransition(() => {
            // Switching year lets server pick smart default period (annual for full year, latest complete Q for partial year)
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
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
                {/* Top Row: Year Pills + Export Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
                            <Calendar className="w-4 h-4 text-blue-600" />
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
                                            'gov-num px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold border transition-all cursor-pointer',
                                            selected
                                                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-blue-300 hover:text-blue-700'
                                        )}
                                    >
                                        {y}年
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <WordExportButton
                            filenameBase={exportFilenameBase}
                            reportData={reportData}
                            inline
                        />
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                        >
                            <Printer className="w-4 h-4" />
                            <span>打印 / 导出 PDF</span>
                        </button>
                    </div>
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
                                    'relative flex flex-col items-start justify-between p-2.5 sm:p-3 rounded-xl border text-left transition-all',
                                    isAnnual && 'col-span-2 sm:col-span-1',
                                    !opt.available
                                        ? 'bg-slate-50/70 border-slate-100 text-slate-400 cursor-not-allowed opacity-60'
                                        : isSelected
                                          ? isAnnual
                                              ? 'bg-blue-900 text-white border-blue-900 shadow-sm ring-2 ring-amber-400/40 cursor-pointer'
                                              : 'bg-blue-600 text-white border-blue-600 shadow-sm cursor-pointer'
                                          : isAnnual
                                            ? 'bg-amber-50/50 hover:bg-amber-50 text-slate-800 border-amber-200/80 hover:border-amber-300 cursor-pointer'
                                            : 'bg-slate-50/80 hover:bg-white text-slate-800 border-slate-200/90 hover:border-blue-300 cursor-pointer'
                                )}
                            >
                                <div className="w-full flex items-center justify-between gap-1">
                                    <span className="text-xs sm:text-sm font-bold tracking-tight flex items-center gap-1">
                                        {isAnnual && (
                                            <Sparkles
                                                className={clsx(
                                                    'w-3.5 h-3.5 shrink-0',
                                                    isSelected ? 'text-amber-300' : 'text-amber-500'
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
                                            isSelected ? 'text-blue-100' : 'text-slate-500'
                                        )}
                                    >
                                        {opt.subLabel}
                                    </span>
                                    {opt.statusBadge && (
                                        <span
                                            className={clsx(
                                                'text-[10px] px-1.5 py-0.5 rounded-full font-semibold leading-none',
                                                isSelected
                                                    ? 'bg-white/20 text-white'
                                                    : !opt.available
                                                      ? 'bg-slate-200/70 text-slate-500'
                                                      : opt.isComplete
                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        : 'bg-amber-50 text-amber-700 border border-amber-200'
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
                        <FileCheck2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        当前生成期次：
                        <strong className="text-slate-800">{periodLabel}</strong>
                    </span>
                    <span className="text-[11px] text-slate-400">
                        支持 A4 公文版式直接打印或导出可编辑 Word 文档
                    </span>
                </div>
            </div>
        </div>
    );
}

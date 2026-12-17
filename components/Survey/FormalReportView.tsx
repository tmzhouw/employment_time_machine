'use client';

import { useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  FileDown,
  Loader2,
  Printer,
  Quote,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  SURVEY_SECTIONS,
  SURVEY_TITLE,
  type QuestionStat,
  type SurveyAnalytics,
} from '@/lib/survey-schema';
import {
  partitionSuggestions,
  type SuggestionAiAnalysis,
} from '@/lib/survey-suggestions-ai';

interface FormalReportViewProps {
  analytics: SurveyAnalytics;
  aiAnalysis: SuggestionAiAnalysis | null;
  aiLoading: boolean;
  aiStale: boolean;
  aiError: string | null;
  onAnalyzeSuggestions: (force?: boolean) => void;
}

const CN_NUMS = ['一', '二', '三', '四', '五', '六', '七', '八'];

function getTopOptions(stat: QuestionStat | undefined, limit = 3): string {
  if (!stat || stat.answeredCount === 0) return '暂无样本数据';
  const sorted = [...stat.options]
    .filter((o) => o.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
  if (sorted.length === 0) return '暂无样本数据';
  return sorted.map((o) => `“${o.label}”（${o.percentage}%）`).join('、');
}

function formatReportDate(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export function FormalReportView({
  analytics,
  aiAnalysis,
  aiLoading,
  aiStale,
  aiError,
  onAnalyzeSuggestions,
}: FormalReportViewProps) {
  const [showRawTable, setShowRawTable] = useState(false);
  const [includeRawInPrint, setIncludeRawInPrint] = useState(false);

  const statMap = Object.fromEntries(analytics.questionStats.map((s) => [s.id, s]));
  const total = analytics.totalResponses;

  const { effective: effectiveSuggestions, noise: noiseSuggestions } = useMemo(
    () => partitionSuggestions(analytics.suggestions),
    [analytics.suggestions]
  );

  const pct = (n: number, denom: number) =>
    denom > 0 ? `${(Math.round((n / denom) * 1000) / 10).toFixed(1)}%` : '0.0%';

  const handleExportPdf = () => {
    window.print();
  };

  return (
    <div className="space-y-4 print:space-y-0">
      {/* Scoped A4 print stylesheet active ONLY when this report tab is mounted.
          Loads after globals.css so it 100% isolates this report from /report's global print rules. */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 12mm 14mm 14mm 14mm;
          }

          .print-report-surface {
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
            max-width: none !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            background: #ffffff !important;
            font-size: 10.5pt !important;
            line-height: 1.6 !important;
          }

          /* Neutralize global .text-xs/.text-sm { font-size: inherit !important } leak */
          .print-report-surface .text-xs {
            font-size: 8.5pt !important;
            line-height: 1.45 !important;
          }

          .print-report-surface .text-sm {
            font-size: 9.8pt !important;
            line-height: 1.55 !important;
          }

          .print-report-surface header.survey-report-masthead {
            padding-bottom: 9pt !important;
          }

          .print-report-surface .survey-masthead-kicker {
            font-size: 8.8pt !important;
            line-height: 1.4 !important;
            letter-spacing: 0.24em !important;
            color: #9e2a2b !important;
            margin-bottom: 5pt !important;
          }

          .print-report-surface h1 {
            font-family: var(--font-noto-serif) !important;
            font-size: 17.5pt !important;
            line-height: 1.38 !important;
            white-space: normal !important;
            color: #132033 !important;
            margin-bottom: 6pt !important;
          }

          .print-report-surface .survey-masthead-meta {
            font-size: 8.5pt !important;
            line-height: 1.4 !important;
            color: #576b82 !important;
            margin-top: 6pt !important;
          }

          .print-report-surface h2 {
            font-family: var(--font-noto-serif) !important;
            font-size: 12.8pt !important;
            line-height: 1.38 !important;
            border-bottom: none !important;
            color: #1b5aa6 !important;
            margin-top: 0 !important;
            margin-bottom: 5pt !important;
            break-after: avoid !important;
            page-break-after: avoid !important;
          }

          .print-report-surface h3 {
            font-family: var(--font-geist-sans) !important;
            font-size: 11pt !important;
            line-height: 1.38 !important;
            color: #1b2c40 !important;
            margin-top: 0 !important;
            margin-bottom: 4pt !important;
            break-after: avoid !important;
            page-break-after: avoid !important;
          }

          .print-report-surface h4 {
            font-family: var(--font-geist-sans) !important;
            font-size: 10.5pt !important;
            color: #1b2c40 !important;
            margin-bottom: 4pt !important;
            break-after: avoid !important;
            page-break-after: avoid !important;
          }

          .print-report-surface p {
            font-size: 10pt !important;
            line-height: 1.65 !important;
            margin-bottom: 2pt !important;
            color: #223246 !important;
          }

          .print-report-surface .survey-prose p {
            font-size: 10.8pt !important;
            line-height: 1.82 !important;
            text-indent: 2em !important;
            margin-bottom: 4pt !important;
            color: #223246 !important;
          }

          .print-report-surface header p,
          .print-report-surface .print-no-indent {
            text-indent: 0 !important;
          }

          .print-report-surface .survey-q-title {
            font-size: 10pt !important;
            line-height: 1.45 !important;
            font-weight: 600 !important;
            color: #1a293d !important;
            margin-bottom: 0 !important;
          }

          .print-report-surface .survey-q-type,
          .print-report-surface .survey-q-count {
            font-size: 8.5pt !important;
            line-height: 1.4 !important;
            font-weight: 400 !important;
            color: #51657d !important;
          }

          .print-report-surface .survey-other-note {
            font-size: 8.5pt !important;
            line-height: 1.5 !important;
            color: #4b5f77 !important;
          }

          .print-report-surface span.survey-ai-badge {
            background-color: #1b5aa6 !important;
            color: #ffffff !important;
            font-size: 8.5pt !important;
            padding: 1.5pt 5pt !important;
            border-radius: 3pt !important;
          }

          .print-report-surface .survey-ai-cat {
            font-size: 8pt !important;
            color: #1b5aa6 !important;
          }

          .print-report-surface .survey-ai-point-body p {
            font-size: 9.8pt !important;
            line-height: 1.68 !important;
            margin-bottom: 3pt !important;
          }

          .print-report-surface .survey-ai-point-body p.survey-ai-group {
            font-size: 8.6pt !important;
            line-height: 1.5 !important;
            color: #4c627a !important;
          }

          .print-report-surface .survey-ai-point-body ul,
          .print-report-surface .survey-ai-point-body li {
            font-size: 8.6pt !important;
            line-height: 1.55 !important;
            color: #485c73 !important;
          }

          .print-report-surface .survey-print-section {
            margin-top: 11pt !important;
          }

          .print-report-surface .survey-print-stack-lg > * + * {
            margin-top: 8.5pt !important;
          }

          .print-report-surface .survey-print-stack-md > * + * {
            margin-top: 5.5pt !important;
          }

          .print-report-surface .survey-print-stack-sm > * + * {
            margin-top: 4pt !important;
          }

          .print-report-surface table {
            font-size: 9.2pt !important;
            line-height: 1.4 !important;
            margin-bottom: 0 !important;
          }

          .print-report-surface table.survey-kpi-table {
            font-size: 9.6pt !important;
          }

          .print-report-surface table.survey-kpi-table th,
          .print-report-surface table.survey-kpi-table td {
            border: 1px solid #c8d6e6 !important;
            padding: 3.8pt 7pt !important;
          }

          .print-report-surface table.survey-kpi-table thead th {
            background-color: #edf4fc !important;
            color: #1b5aa6 !important;
            font-size: 9.2pt !important;
            font-weight: 600 !important;
          }

          .print-report-surface table.survey-q-table th,
          .print-report-surface table.survey-q-table td {
            border-top: none !important;
            border-left: none !important;
            border-right: none !important;
            border-bottom: 1px solid #ebf1f8 !important;
            padding: 2.8pt 6pt !important;
          }

          .print-report-surface table.survey-q-table tbody tr:last-child td {
            border-bottom: none !important;
          }

          .print-report-surface table.survey-q-table thead th {
            background-color: #ffffff !important;
            color: #5d7188 !important;
            font-size: 8.6pt !important;
            font-weight: 500 !important;
            border-bottom: 1px solid #e1e9f3 !important;
          }

          .print-break-inside-avoid {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          .print-report-surface .survey-print-flow-card {
            break-inside: auto !important;
            page-break-inside: auto !important;
            display: block !important;
          }

          .print-report-surface .survey-print-keep-with-next {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            break-after: avoid !important;
            page-break-after: avoid !important;
          }

          .print-report-surface .survey-ai-point-body > p,
          .print-report-surface .survey-ai-point-body li {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          .print-report-surface footer.survey-report-footer {
            margin-top: 12pt !important;
            padding-top: 7pt !important;
            border-top: 1px solid #d1ddeb !important;
            font-size: 8.5pt !important;
            line-height: 1.5 !important;
            color: #6d8096 !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          .print-report-surface footer.survey-report-footer p {
            font-size: 8.5pt !important;
            line-height: 1.5 !important;
            margin-bottom: 1pt !important;
            text-indent: 0 !important;
          }
        }
      `}</style>

      {/* Action Bar (hidden when printing to PDF) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white border border-[#DCE5F0] px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-[#16253A]">正式统计分析报告（汇报存档版）</h2>
          <p className="text-xs text-[#63778E] mt-0.5">
            已按 A4 紧凑公文版式排版（智能跨页不留半页白板），支持大模型归纳第28题建言要点后导出 PDF 审阅归档。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onAnalyzeSuggestions(Boolean(aiAnalysis))}
            disabled={aiLoading || effectiveSuggestions.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#1B5AA6] bg-[#EEF5FD] text-[#1B5AA6] text-sm font-semibold hover:bg-[#DCEBFA] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {aiLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : aiAnalysis ? (
              <RefreshCw className="w-4 h-4" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {aiLoading
                ? 'AI 归纳中...'
                : aiAnalysis
                  ? '重新 AI 提炼建言'
                  : 'AI 提炼第28题要点'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B5AA6] text-white text-sm font-semibold hover:bg-[#144684] transition-colors shadow-sm cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>导出 PDF 报告</span>
          </button>
        </div>
      </div>

      {/* Formal Print-Ready A4 Document Surface */}
      <article className="print-report-surface bg-white rounded-2xl border border-[#D8E2EE] shadow-[0_4px_24px_-10px_rgba(27,90,166,0.10)] px-6 py-8 sm:px-12 sm:py-12 max-w-[920px] mx-auto text-[#1B2A3D]">
        {/* Official Civic Masthead (Font Option A: Ceremonial Zhongsong/Source Han Serif on main redhead title) */}
        <header className="survey-report-masthead text-center pb-6 border-b-2 border-[#9e2a2b] relative">
          <p className="survey-masthead-kicker text-xs tracking-[0.26em] text-[#9e2a2b] font-semibold mb-2">
            天门市人力资源和社会保障局 · 专题调研统计报告
          </p>
          <h1 className="font-editorial text-[21px] sm:text-[25px] font-bold text-[#132033] leading-snug">
            2026年度天门市外出务工经商人员
            <br />
            返乡就业创业意愿情况调查问卷统计分析报告
          </h1>
          <div className="survey-masthead-meta mt-3.5 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-xs text-[#576B82] tabular-nums">
            <span>统计截止时间：{formatReportDate()}</span>
            <span>有效回收样本：{total} 份</span>
            <span>平均作答用时：{analytics.avgDurationSeconds} 秒</span>
          </div>
        </header>

        {/* Executive Summary */}
        <section className="survey-print-section mt-7 space-y-4 survey-print-stack-sm">
          <h2 className="font-editorial text-[17px] font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3">
            一、调研概况与核心结论
          </h2>

          {total === 0 ? (
            <p className="text-sm text-[#5A6E85] leading-relaxed indent-7">
              当前尚未回收到有效答卷。待受访人员通过二维码参与填报后，本报告将自动汇总生成完整的数据分析结论与分项统计表，可直接导出为 PDF 存档汇报。
            </p>
          ) : (
            <div className="survey-prose space-y-2.5 survey-print-stack-sm text-[14.5px] leading-[1.9] text-[#223246]">
              <p className="indent-7">
                本次《{SURVEY_TITLE}》累计回收有效匿名答卷{' '}
                <strong className="text-[#1B5AA6] tabular-nums">{total}</strong> 份（今日新增{' '}
                <strong className="tabular-nums">{analytics.todayResponses}</strong> 份）。在全部受访外出务工经商人员中，明确表示有返乡意愿（计划1年内或2–3年内返乡）的共{' '}
                <strong className="text-[#1B5AA6] tabular-nums">
                  {analytics.returnWillingCount}
                </strong>{' '}
                人，占样本总量的{' '}
                <strong className="text-[#1B5AA6] tabular-nums">
                  {analytics.returnWillingRate.toFixed(1)}%
                </strong>
                ；处于观望、意愿较低或无意愿状态的共{' '}
                <strong className="tabular-nums">{analytics.noReturnReasonCount}</strong> 人。
              </p>
              <p className="indent-7">
                从返乡发展方向看，意向返乡<strong>就业</strong>的有{' '}
                <strong className="tabular-nums">{analytics.employmentIntentCount}</strong> 人（占{' '}
                {pct(analytics.employmentIntentCount, total)}），意向返乡<strong>创业</strong>的有{' '}
                <strong className="tabular-nums">{analytics.entrepreneurshipIntentCount}</strong>{' '}
                人（占 {pct(analytics.entrepreneurshipIntentCount, total)}），暂时不确定的有{' '}
                <strong className="tabular-nums">{analytics.undecidedIntentCount}</strong> 人（占{' '}
                {pct(analytics.undecidedIntentCount, total)}）。
              </p>
              <p className="indent-7">
                调研显示，吸引外出人员返乡就业创业的核心驱动因素集中在：{getTopOptions(statMap.q14)}
                。暂无返乡意愿群体的主要顾虑在于：{getTopOptions(statMap.q13)}
                。政策服务诉求方面，受访者最希望政府提供的本地化就业服务为：
                {getTopOptions(statMap.q26, 2)}；最希望获得的返乡创业支持集中在：
                {getTopOptions(statMap.q27, 2)}。
              </p>
            </div>
          )}

          {/* Executive Key Indicators Table */}
          <div className="overflow-x-auto pt-1.5 print-break-inside-avoid">
            <table className="survey-kpi-table w-full border-collapse text-sm border border-[#C8D6E6]">
              <thead>
                <tr className="bg-[#EDF4FC] text-[#1B5AA6]">
                  <th className="border border-[#C8D6E6] px-3.5 py-2 text-left font-semibold">
                    核心统计指标
                  </th>
                  <th className="border border-[#C8D6E6] px-3.5 py-2 text-right font-semibold">
                    人数 / 数值
                  </th>
                  <th className="border border-[#C8D6E6] px-3.5 py-2 text-right font-semibold">
                    占比 / 说明
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                <tr>
                  <td className="border border-[#C8D6E6] px-3.5 py-2">有效答卷总份数</td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right font-semibold">
                    {total} 份
                  </td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right text-[#556980]">
                    今日新增 {analytics.todayResponses} 份
                  </td>
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="border border-[#C8D6E6] px-3.5 py-2">
                    有返乡意愿人数（1年内 / 2–3年内）
                  </td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right font-semibold">
                    {analytics.returnWillingCount} 人
                  </td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right">
                    {analytics.returnWillingRate.toFixed(1)}%
                  </td>
                </tr>
                <tr>
                  <td className="border border-[#C8D6E6] px-3.5 py-2">意向返乡就业人数</td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right font-semibold">
                    {analytics.employmentIntentCount} 人
                  </td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right">
                    {pct(analytics.employmentIntentCount, total)}
                  </td>
                </tr>
                <tr className="bg-[#F8FAFC]">
                  <td className="border border-[#C8D6E6] px-3.5 py-2">意向返乡创业人数</td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right font-semibold">
                    {analytics.entrepreneurshipIntentCount} 人
                  </td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right">
                    {pct(analytics.entrepreneurshipIntentCount, total)}
                  </td>
                </tr>
                <tr>
                  <td className="border border-[#C8D6E6] px-3.5 py-2">就业/创业方向暂不确定</td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right font-semibold">
                    {analytics.undecidedIntentCount} 人
                  </td>
                  <td className="border border-[#C8D6E6] px-3.5 py-2 text-right">
                    {pct(analytics.undecidedIntentCount, total)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Detailed Section-by-Section Statistical Tables */}
        <section className="survey-print-section mt-9 space-y-7 survey-print-stack-lg">
          <h2 className="font-editorial text-[17px] font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3">
            二、各维度分题统计明细
          </h2>

          {SURVEY_SECTIONS.map((sec) => {
            const secStats = analytics.questionStats.filter((q) => q.sectionId === sec.id);
            if (secStats.length === 0) return null;

            return (
              <div key={sec.id} className="space-y-4 survey-print-stack-md">
                {/* Font Option A: Clean semi-bold sans-serif for sub-section headers */}
                <h3 className="font-sans text-[15px] font-semibold text-[#1B2C40] tracking-tight pb-1.5 border-b border-[#D1DDEB]">
                  （{sec.roman}）{sec.title}
                </h3>

                <div className="space-y-4 survey-print-stack-md">
                  {secStats.map((stat) => {
                    // Short cards (<= 5 options and no lengthy "other" text) stay intact;
                    // Long cards (>= 6 options or with "other" entries) flow cleanly across pages without leaving half-page blanks.
                    const isCompactCard =
                      stat.options.length <= 5 && stat.otherEntries.length === 0;

                    return (
                      <div
                        key={stat.id}
                        className={clsx(
                          'rounded-lg border border-[#D1DDEB] overflow-hidden print:overflow-visible',
                          isCompactCard ? 'print-break-inside-avoid' : 'survey-print-flow-card'
                        )}
                      >
                        <div className="survey-print-keep-with-next bg-[#F1F6FC] px-4 py-2 flex items-center justify-between gap-3 border-b border-[#D1DDEB]">
                          <p className="survey-q-title print-no-indent font-sans text-[13.5px] font-semibold text-[#1A293D]">
                            第 {stat.number} 题：{stat.title}
                            <span className="survey-q-type ml-1.5 font-normal text-xs text-[#5D7188]">
                              （{stat.type === 'multiple' ? '多选' : '单选'}）
                            </span>
                          </p>
                          <span className="survey-q-count text-xs text-[#51657D] shrink-0 whitespace-nowrap tabular-nums">
                            本题作答：{stat.answeredCount} 人
                          </span>
                        </div>

                        <table className="survey-q-table w-full border-collapse text-[13px]">
                          <thead>
                            <tr className="bg-white text-[#5D7188] border-b border-[#E1E9F3]">
                              <th className="px-3.5 py-1.5 text-left font-medium">选项内容</th>
                              <th className="px-3 py-1.5 text-right font-medium w-20">小计</th>
                              <th className="px-3 py-1.5 text-right font-medium w-20">占比</th>
                              <th className="px-3.5 py-1.5 text-left font-medium w-32 sm:w-44">
                                分布示意
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EBF1F8] tabular-nums">
                            {stat.options.map((opt) => (
                              <tr key={opt.code} className="bg-white">
                                <td className="px-3.5 py-1.5 text-[#233448] leading-snug">
                                  <span className="font-semibold text-[#1B5AA6] mr-1">
                                    {opt.code}.
                                  </span>
                                  {opt.label}
                                </td>
                                <td className="px-3 py-1.5 text-right font-medium text-[#1C2C40]">
                                  {opt.count}
                                </td>
                                <td className="px-3 py-1.5 text-right text-[#465A72]">
                                  {opt.percentage.toFixed(1)}%
                                </td>
                                <td className="px-3.5 py-1.5">
                                  <div className="h-2 w-full rounded-full bg-[#E8EFF7] overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-[#1B5AA6]"
                                      style={{ width: `${Math.min(100, opt.percentage)}%` }}
                                    />
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        {stat.otherEntries.length > 0 && (
                          <div className="survey-other-note bg-[#F8FAFC] px-4 py-2 border-t border-[#E1E9F3] text-xs text-[#4B5F77] leading-relaxed">
                            <span className="font-semibold text-[#1B5AA6]">“其他”补充内容：</span>
                            {stat.otherEntries.join('；')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>

        {/* Section 3: AI-Synthesized Open Suggestions Analysis */}
        <section className="survey-print-section mt-9 space-y-4 survey-print-stack-md">
          <div className="survey-print-keep-with-next flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial text-[17px] font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3">
              三、受访人员意见与建议综合研判（第28题）
            </h2>

            {analytics.suggestions.length > 0 && (
              <div className="no-print flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAnalyzeSuggestions(Boolean(aiAnalysis))}
                  disabled={aiLoading || effectiveSuggestions.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EAF2FC] text-[#1B5AA6] hover:bg-[#D8E9FA] text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {aiLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {aiLoading
                      ? '大模型深度归纳中...'
                      : aiAnalysis
                        ? aiStale
                          ? '检测到新建议 · 重新归纳'
                          : '重新生成 AI 归纳'
                        : '大模型智能归纳要点'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {analytics.suggestions.length === 0 ? (
            <p className="text-sm text-[#5A6E85] italic">暂无填写开放式意见与建议。</p>
          ) : (
            <div className="space-y-3.5 survey-print-stack-md">
              {/* Sample Screening Summary Strip */}
              <div className="print-break-inside-avoid rounded-xl bg-[#F4F8FD] border border-[#D4E2F2] px-4 py-2.5 text-xs text-[#3C526B] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                  <span>
                    原始填写：<strong className="text-[#16253A]">{analytics.suggestions.length}</strong> 条
                  </span>
                  <span>
                    自动过滤“无/暂无/满意”等占位回复：
                    <strong className="text-[#6B7E94]">{noiseSuggestions.length}</strong> 条
                  </span>
                  <span>
                    实质性有效建言：
                    <strong className="text-[#1B5AA6]">{effectiveSuggestions.length}</strong> 条
                  </span>
                </div>
                {aiAnalysis && (
                  <span className="text-[11px] text-[#60748B] tabular-nums">
                    由 {aiAnalysis.modelName} 提炼于 {formatReportDate(aiAnalysis.generatedAt)}
                  </span>
                )}
              </div>

              {aiError && (
                <div className="no-print rounded-xl bg-[#FFF5F5] border border-[#F4C2C2] px-4 py-3 text-xs text-[#B83232] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{aiError}</span>
                </div>
              )}

              {/* Loading Skeleton */}
              {aiLoading && (
                <div className="no-print rounded-xl border border-[#D4E2F2] bg-[#F8FBFF] p-8 flex flex-col items-center justify-center gap-2.5 text-center">
                  <Loader2 className="w-6 h-6 text-[#1B5AA6] animate-spin" />
                  <p className="text-sm font-semibold text-[#1B5AA6]">
                    正在调用 DeepSeek-V4-Pro 深度思考模型对 {effectiveSuggestions.length} 条实质性建言结合受访者画像进行语义聚类与政策研判…
                  </p>
                  <p className="text-xs text-[#64788F]">
                    深度推理预计耗时 25–50 秒，完成后将自动缓存并直接用于 PDF 正式汇报打印
                  </p>
                </div>
              )}

              {/* Prompt to generate if not yet generated */}
              {!aiLoading && !aiAnalysis && (
                <div className="no-print rounded-xl border border-dashed border-[#B7CEE8] bg-[#F8FBFF] p-6 text-center space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-[#EAF2FC] text-[#1B5AA6] flex items-center justify-center mx-auto">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#16253A]">
                      将 {effectiveSuggestions.length} 条零散建言一键提炼为 5–6 条核心汇报要点
                    </p>
                    <p className="text-xs text-[#60748B] mt-1">
                      自动过滤 {noiseSuggestions.length} 条“无/没有/暂无”等无效回复，生成公文级诉求归类、政策建议与代表性乡亲原声。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAnalyzeSuggestions(false)}
                    disabled={effectiveSuggestions.length === 0}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B5AA6] text-white text-sm font-semibold hover:bg-[#144684] transition-colors shadow-sm cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>立即启动大模型智能分析</span>
                  </button>
                </div>
              )}

              {/* AI Synthesized Executive Summary & Themes (A4 Print Ready, Smart Page Flow) */}
              {aiAnalysis && (
                <div className="space-y-3.5 survey-print-stack-md">
                  {/* Overall Prose Summary */}
                  {aiAnalysis.overallSummary && (
                    <div className="survey-prose print-break-inside-avoid rounded-xl bg-[#FBFDFF] border border-[#D4E2F2] px-5 py-3.5">
                      <p className="indent-7 text-[14.5px] leading-[1.9] text-[#1F3045]">
                        {aiAnalysis.overallSummary}
                      </p>
                    </div>
                  )}

                  {/* Theme Cards: allow flowing across page boundary at paragraph level so no half-page gaps occur */}
                  <div className="space-y-3.5 survey-print-stack-md">
                    {aiAnalysis.themes.map((theme, idx) => (
                      <div
                        key={`${theme.title}-${idx}`}
                        className="survey-print-flow-card rounded-xl border border-[#D1DDEB] bg-white overflow-hidden print:overflow-visible"
                      >
                        <div className="survey-print-keep-with-next bg-[#F1F6FC] px-4 py-2.5 border-b border-[#D1DDEB] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="survey-ai-badge inline-flex items-center justify-center px-2 py-0.5 rounded bg-[#1B5AA6] text-white text-xs font-bold shrink-0">
                              要点{CN_NUMS[idx] ?? idx + 1}
                            </span>
                            <h3 className="font-sans text-[14.5px] font-semibold text-[#14253B] tracking-tight leading-snug">
                              {theme.title}
                            </h3>
                            <span className="survey-ai-cat px-2 py-0.5 rounded-full bg-white border border-[#C6DAEF] text-[#1B5AA6] text-[11px] font-medium shrink-0">
                              {theme.category}
                            </span>
                          </div>
                          <span className="survey-q-count text-xs text-[#4C627A] tabular-nums shrink-0 font-medium">
                            约提及 <strong className="text-[#1B5AA6]">{theme.mentionCount}</strong> 次（占有效建言{' '}
                            {theme.sharePct.toFixed(1)}%）
                          </span>
                        </div>

                        <div className="survey-ai-point-body px-4 py-3 space-y-2 survey-print-stack-sm text-[13.5px] leading-[1.78] text-[#233448]">
                          {theme.targetGroup && (
                            <p className="survey-ai-group print-no-indent text-xs text-[#4C627A] bg-[#F7FAFE] border border-[#E1ECF8] rounded-lg px-3 py-1.5">
                              <strong className="text-[#1B5AA6]">重点反映群体：</strong>
                              {theme.targetGroup}
                            </p>
                          )}
                          <p className="print-no-indent">
                            <strong className="text-[#1B5AA6]">核心诉求：</strong>
                            {theme.summary}
                          </p>
                          <p className="print-no-indent">
                            <strong className="text-[#9d6a1a]">政策建议：</strong>
                            {theme.policyAdvice}
                          </p>

                          {theme.typicalQuotes.length > 0 && (
                            <div className="pt-1.5 border-t border-[#EBF1F8] space-y-1">
                              <div className="survey-print-keep-with-next flex items-center gap-1 text-[11.5px] font-semibold text-[#5A6E85]">
                                <Quote className="w-3 h-3 text-[#1B5AA6]" />
                                <span>代表性原声摘录：</span>
                              </div>
                              <ul className="space-y-0.5 pl-4 list-disc text-xs text-[#485C73] leading-relaxed">
                                {theme.typicalQuotes.map((q, qIdx) => (
                                  <li key={qIdx}>“{q}”</li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Optional Toggle for Raw Effective Suggestions Appendix */}
              <div className="no-print pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5EDF6]">
                <button
                  type="button"
                  onClick={() => setShowRawTable((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B5AA6] hover:underline cursor-pointer"
                >
                  {showRawTable ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                  <span>
                    {showRawTable
                      ? '收起有效原始建言附表'
                      : `展开查看 ${effectiveSuggestions.length} 条有效原始建言明细（已自动过滤“无/暂无”等无效回复）`}
                  </span>
                </button>

                <label className="inline-flex items-center gap-1.5 text-xs text-[#546880] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeRawInPrint}
                    onChange={(e) => setIncludeRawInPrint(e.target.checked)}
                    className="rounded border-[#B9CDE4] text-[#1B5AA6]"
                  />
                  <span>导出 PDF 时一并打印有效原始建言附表</span>
                </label>
              </div>

              {(showRawTable || includeRawInPrint) && (
                <div className={showRawTable ? '' : 'hidden print:block'}>
                  <h4 className="font-sans text-sm font-semibold text-[#1B2C40] mb-2">
                    附表：有效意见与建议原文摘录（共 {effectiveSuggestions.length} 条，已剔除无效占位回复）
                  </h4>
                  <table className="survey-kpi-table w-full border-collapse text-[13px] border border-[#C8D6E6]">
                    <thead>
                      <tr className="bg-[#EDF4FC] text-[#1B5AA6]">
                        <th className="border border-[#C8D6E6] px-3 py-2 text-center w-14">序号</th>
                        <th className="border border-[#C8D6E6] px-3 py-2 text-left">意见与建议内容</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveSuggestions.map((item, idx) => (
                        <tr key={item.id} className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                          <td className="border border-[#C8D6E6] px-3 py-2 text-center tabular-nums text-[#5A6E85]">
                            {idx + 1}
                          </td>
                          <td className="border border-[#C8D6E6] px-3 py-2 text-[#1F3045] leading-relaxed whitespace-pre-wrap">
                            {item.text}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Formal Report Footer */}
        <footer className="survey-report-footer mt-10 pt-5 border-t border-[#D1DDEB] flex flex-col items-center text-center gap-1.5 text-xs text-[#6D8096]">
          <p className="print-no-indent font-medium text-[#3C526B]">
            天门市人力资源和社会保障局
          </p>
          <p className="print-no-indent text-[#5A6E85] leading-relaxed">
            {SURVEY_TITLE}
          </p>
          <p className="print-no-indent inline-flex items-center justify-center gap-1.5 text-[11.5px] text-[#7A8DA2] tabular-nums mt-0.5">
            <Printer className="w-3.5 h-3.5 shrink-0 no-print" />
            <span>生成日期：{formatReportDate()}</span>
          </p>
        </footer>
      </article>
    </div>
  );
}

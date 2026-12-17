'use client';

import { FileDown, Printer } from 'lucide-react';
import {
  SURVEY_SECTIONS,
  SURVEY_TITLE,
  type QuestionStat,
  type SurveyAnalytics,
} from '@/lib/survey-schema';

interface FormalReportViewProps {
  analytics: SurveyAnalytics;
}

function getTopOptions(stat: QuestionStat | undefined, limit = 3): string {
  if (!stat || stat.answeredCount === 0) return '暂无样本数据';
  const sorted = [...stat.options]
    .filter((o) => o.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
  if (sorted.length === 0) return '暂无样本数据';
  return sorted.map((o) => `“${o.label}”（${o.percentage}%）`).join('、');
}

function formatReportDate(): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
}

export function FormalReportView({ analytics }: FormalReportViewProps) {
  const statMap = Object.fromEntries(analytics.questionStats.map((s) => [s.id, s]));
  const total = analytics.totalResponses;

  const pct = (n: number, denom: number) =>
    denom > 0 ? `${(Math.round((n / denom) * 1000) / 10).toFixed(1)}%` : '0.0%';

  const handleExportPdf = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {/* Action Bar (hidden when printing to PDF) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white border border-[#DCE5F0] px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-[#16253A]">正式统计分析报告（汇报存档版）</h2>
          <p className="text-xs text-[#63778E] mt-0.5">
            已按 A4 公文版式排版，点击右侧按钮可直接导出或另存为 PDF 文件提交领导审阅与归档。
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportPdf}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B5AA6] text-white text-sm font-semibold hover:bg-[#144684] transition-colors shrink-0 shadow-sm cursor-pointer"
        >
          <FileDown className="w-4 h-4" />
          <span>导出 PDF 报告</span>
        </button>
      </div>

      {/* Formal Print-Ready A4 Document Surface */}
      <article className="print-report-surface bg-white rounded-2xl border border-[#D8E2EE] shadow-[0_4px_24px_-10px_rgba(27,90,166,0.10)] px-6 py-8 sm:px-12 sm:py-12 max-w-[920px] mx-auto text-[#1B2A3D]">
        {/* Official Civic Masthead */}
        <header className="text-center pb-6 border-b-2 border-[#9e2a2b] relative">
          <p className="text-xs tracking-[0.28em] text-[#9e2a2b] font-semibold mb-2">
            天门市人力资源和社会保障局 · 专题调研统计报告
          </p>
          <h1 className="font-editorial text-[22px] sm:text-[26px] font-bold text-[#132033] leading-snug">
            {SURVEY_TITLE}
            <br />
            统计分析报告
          </h1>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-xs text-[#576B82]">
            <span>统计截止时间：{formatReportDate()}</span>
            <span>有效回收样本：{total} 份</span>
            <span>平均作答用时：{analytics.avgDurationSeconds} 秒</span>
          </div>
        </header>

        {/* Executive Summary */}
        <section className="mt-7 space-y-4">
          <h2 className="font-editorial text-[17px] font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3">
            一、调研概况与核心结论
          </h2>

          {total === 0 ? (
            <p className="text-sm text-[#5A6E85] leading-relaxed indent-7">
              当前尚未回收到有效答卷。待受访人员通过二维码参与填报后，本报告将自动汇总生成完整的数据分析结论与分项统计表，可直接导出为 PDF 存档汇报。
            </p>
          ) : (
            <div className="space-y-3 text-[14.5px] leading-[1.9] text-[#223246]">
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
          <div className="overflow-x-auto pt-2 print-break-inside-avoid">
            <table className="w-full border-collapse text-sm border border-[#C8D6E6]">
              <thead>
                <tr className="bg-[#EDF4FC] text-[#1B5AA6]">
                  <th className="border border-[#C8D6E6] px-3.5 py-2.5 text-left font-semibold">
                    核心统计指标
                  </th>
                  <th className="border border-[#C8D6E6] px-3.5 py-2.5 text-right font-semibold">
                    人数 / 数值
                  </th>
                  <th className="border border-[#C8D6E6] px-3.5 py-2.5 text-right font-semibold">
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
        <section className="mt-9 space-y-8">
          <h2 className="font-editorial text-[17px] font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3">
            二、各维度分题统计明细
          </h2>

          {SURVEY_SECTIONS.map((sec) => {
            const secStats = analytics.questionStats.filter((q) => q.sectionId === sec.id);
            if (secStats.length === 0) return null;

            return (
              <div key={sec.id} className="space-y-4">
                <h3 className="font-editorial text-[15.5px] font-bold text-[#1B2C40] pb-1.5 border-b border-[#D1DDEB]">
                  （{sec.roman}）{sec.title}
                </h3>

                <div className="space-y-5">
                  {secStats.map((stat) => (
                    <div
                      key={stat.id}
                      className="print-break-inside-avoid rounded-lg border border-[#D1DDEB] overflow-hidden"
                    >
                      <div className="bg-[#F1F6FC] px-4 py-2.5 flex items-center justify-between gap-2 border-b border-[#D1DDEB]">
                        <p className="print-no-indent text-[13.5px] font-semibold text-[#1A293D]">
                          第 {stat.number} 题：{stat.title}
                          <span className="ml-1.5 font-normal text-xs text-[#5D7188]">
                            （{stat.type === 'multiple' ? '多选' : '单选'}）
                          </span>
                        </p>
                        <span className="text-xs text-[#51657D] shrink-0 tabular-nums">
                          本题作答：{stat.answeredCount} 人
                        </span>
                      </div>

                      <table className="w-full border-collapse text-[13px]">
                        <thead>
                          <tr className="bg-white text-[#5D7188] border-b border-[#E1E9F3]">
                            <th className="px-3.5 py-2 text-left font-medium">选项内容</th>
                            <th className="px-3 py-2 text-right font-medium w-20">小计</th>
                            <th className="px-3 py-2 text-right font-medium w-20">占比</th>
                            <th className="px-3.5 py-2 text-left font-medium w-32 sm:w-44">
                              分布示意
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EBF1F8] tabular-nums">
                          {stat.options.map((opt) => (
                            <tr key={opt.code} className="bg-white">
                              <td className="px-3.5 py-2 text-[#233448] leading-snug">
                                <span className="font-semibold text-[#1B5AA6] mr-1">
                                  {opt.code}.
                                </span>
                                {opt.label}
                              </td>
                              <td className="px-3 py-2 text-right font-medium text-[#1C2C40]">
                                {opt.count}
                              </td>
                              <td className="px-3 py-2 text-right text-[#465A72]">
                                {opt.percentage.toFixed(1)}%
                              </td>
                              <td className="px-3.5 py-2">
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
                        <div className="bg-[#F8FAFC] px-4 py-2 border-t border-[#E1E9F3] text-xs text-[#4B5F77]">
                          <span className="font-semibold text-[#1B5AA6]">“其他”补充内容：</span>
                          {stat.otherEntries.join('；')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </section>

        {/* Open Suggestions Appendix */}
        <section className="mt-9 space-y-4">
          <h2 className="font-editorial text-[17px] font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3">
            三、受访人员意见与建议摘录（第28题）
          </h2>

          {analytics.suggestions.length === 0 ? (
            <p className="text-sm text-[#5A6E85] italic">暂无填写开放式意见与建议。</p>
          ) : (
            <table className="w-full border-collapse text-[13px] border border-[#C8D6E6]">
              <thead>
                <tr className="bg-[#EDF4FC] text-[#1B5AA6]">
                  <th className="border border-[#C8D6E6] px-3 py-2 text-center w-14">序号</th>
                  <th className="border border-[#C8D6E6] px-3 py-2 text-left">意见与建议内容</th>
                </tr>
              </thead>
              <tbody>
                {analytics.suggestions.map((item, idx) => (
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
          )}
        </section>

        {/* Formal Report Footer */}
        <footer className="mt-10 pt-4 border-t border-[#D1DDEB] flex items-center justify-between text-xs text-[#6D8096]">
          <span>天门市人力资源和社会保障局 · {SURVEY_TITLE}</span>
          <span className="inline-flex items-center gap-1">
            <Printer className="w-3.5 h-3.5 no-print" />
            生成日期：{formatReportDate()}
          </span>
        </footer>
      </article>
    </div>
  );
}

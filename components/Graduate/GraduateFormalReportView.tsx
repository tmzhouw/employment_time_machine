'use client';

import type { GraduateAnalytics } from '@/lib/graduate-schema';

interface GraduateFormalReportViewProps {
  analytics: GraduateAnalytics;
}

export function GraduateFormalReportView({ analytics }: GraduateFormalReportViewProps) {
  const generatedDate = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  return (
    <article className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-10 print:border-0 print:shadow-none print:p-0 text-slate-900 max-w-4xl mx-auto">
      {/* Red Official Header */}
      <header className="text-center border-b-2 border-[#B91C1C] pb-5 mb-6">
        <p className="text-xs font-semibold tracking-[0.22em] text-[#B91C1C] mb-2">
          天门市人力资源和社会保障局 · 离校未就业高校毕业生实名制服务专报
        </p>
        <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          2026届高校毕业生电话回访与就业去向统计简报
        </h1>
        <p className="text-xs text-slate-500 mt-2.5">
          统计截止时间：{generatedDate} · 实名制名单基数：{analytics.totalRoster.toLocaleString()} 人
        </p>
      </header>

      {/* Section 1: Overall Progress */}
      <section className="mb-7">
        <h2 className="font-editorial text-lg font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3 mb-3">
          一、总体回访进展与就业去向概况
        </h2>
        <p className="text-sm leading-7 text-slate-700 mb-4">
          截至统计时点，本批纳入实名制跟踪服务的 2026 届高校毕业生共{' '}
          <strong>{analytics.totalRoster.toLocaleString()}</strong> 人（其中低保、脱贫、残疾等困难毕业生{' '}
          <strong>{analytics.difficultyTotal}</strong> 人）。累计已外呼跟进{' '}
          <strong>{analytics.dialedCount.toLocaleString()}</strong> 人（总体推进率{' '}
          <strong>{analytics.progressRate}%</strong>），其中完成有效接通并核实去向{' '}
          <strong>{analytics.completedCount.toLocaleString()}</strong> 人，确认空号/拒访联系不上（099）{' '}
          <strong>{analytics.unreachableCount.toLocaleString()}</strong> 人，暂未接通转入二次回拨{' '}
          <strong>{analytics.retryCount.toLocaleString()}</strong> 人，待首次拨打{' '}
          <strong>{analytics.pendingCount.toLocaleString()}</strong> 人。
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-center">
            <div className="text-xs text-slate-500">已核实去向（终态）</div>
            <div className="text-xl font-bold text-slate-900 mt-1">
              {analytics.settledCount.toLocaleString()}
              <span className="text-xs font-normal text-slate-500 ml-1">
                ({analytics.completionRate}%)
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-center">
            <div className="text-xs text-emerald-800">已就业人数</div>
            <div className="text-xl font-bold text-emerald-700 mt-1">
              {analytics.employedCount.toLocaleString()}
              <span className="text-xs font-normal text-emerald-700 ml-1">
                ({analytics.employmentRateAmongReached}%)
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-center">
            <div className="text-xs text-amber-800">未就业待帮扶</div>
            <div className="text-xl font-bold text-amber-700 mt-1">
              {analytics.unemployedCount.toLocaleString()}
              <span className="text-xs font-normal text-amber-700 ml-1">人</span>
            </div>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 text-center">
            <div className="text-xs text-[#1B5AA6]">困难生去向落实率</div>
            <div className="text-xl font-bold text-[#1B5AA6] mt-1">
              {analytics.difficultyEmploymentRate}%
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3.5 py-2 border border-slate-200/80">
          统计口径说明：按就业局最新口径，<strong>011-023（常规就业/创业/灵活就业）共 {analytics.employedWorkCount} 人</strong>
          {' '}与{' '}
          <strong>031-应征入伍、032-升学、033-出国 共 {analytics.employedSpecialCount} 人</strong>
          均合并计入「已就业」人数（合计 {analytics.employedCount} 人，占已接通核实人数比例为{' '}
          {analytics.employmentRateAmongReached}%）。
        </p>
      </section>

      {/* Section 2: Destination Breakdown Table */}
      <section className="mb-7">
        <h2 className="font-editorial text-lg font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3 mb-3">
          二、毕业生去向结构分布（E列标准代码）
        </h2>
        {analytics.destinationBreakdown.length === 0 ? (
          <p className="text-sm text-slate-400 italic py-4">暂无已完成回访的去向统计数据。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-100 text-slate-700">
                  <th className="border border-slate-200 px-3 py-2 text-left">就业去向代码（E列）</th>
                  <th className="border border-slate-200 px-3 py-2 text-right w-24">人数</th>
                  <th className="border border-slate-200 px-3 py-2 text-right w-28">占比（终态）</th>
                </tr>
              </thead>
              <tbody>
                {analytics.destinationBreakdown.map((item) => (
                  <tr key={item.label} className="hover:bg-slate-50/50">
                    <td className="border border-slate-200 px-3 py-2 font-medium">{item.label}</td>
                    <td className="border border-slate-200 px-3 py-2 text-right font-mono">
                      {item.count}
                    </td>
                    <td className="border border-slate-200 px-3 py-2 text-right font-mono text-slate-600">
                      {item.percent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 3: Difficulty Graduates & Service Outcomes */}
      <section className="mb-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <h2 className="font-editorial text-lg font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3 mb-3">
            三、困难毕业生专项帮扶情况
          </h2>
          <ul className="text-sm space-y-2 text-slate-700 leading-relaxed">
            <li>
              · 困难毕业生总数：<strong>{analytics.difficultyTotal}</strong> 人
            </li>
            <li>
              · 已接通核实：<strong>{analytics.difficultyCompleted}</strong> 人（核实率{' '}
              <strong>{analytics.difficultyProgressRate}%</strong>）
            </li>
            <li>
              · 已就业 / 升学入伍：<strong>{analytics.difficultyEmployed}</strong> 人（已接通就业率{' '}
              <strong>{analytics.difficultyEmploymentRate}%</strong>）
            </li>
            <li>
              · 未就业待持续帮扶：<strong>{analytics.difficultyUnemployed}</strong> 人；联系不上：
              <strong>{analytics.difficultyUnreachable}</strong> 人
            </li>
          </ul>
        </div>

        <div>
          <h2 className="font-editorial text-lg font-bold text-[#1B5AA6] border-l-4 border-[#1B5AA6] pl-3 mb-3">
            四、留天门就业与公共服务成效
          </h2>
          <ul className="text-sm space-y-2 text-slate-700 leading-relaxed">
            <li>
              · 已在天门本地就业：<strong>{analytics.tianmenEmployedCount}</strong> 人；省外就业：
              <strong>{analytics.outProvinceEmployedCount}</strong> 人
            </li>
            <li>
              · 未就业有意向留天门发展：<strong>{analytics.tianmenIntentionCount}</strong> 人
            </li>
            <li>
              · 完成三项核心政策宣讲：<strong>{analytics.policyExplainedCount}</strong> 人次
            </li>
            <li>
              · 现场推介岗位：<strong>{analytics.jobRecommendedCount}</strong> 人；登记免费培训意向：
              <strong>{analytics.trainingInterestedCount}</strong> 人；建立微信联系：
              <strong>{analytics.wechatAddedCount}</strong> 人
            </li>
          </ul>
        </div>
      </section>

      {/* Section 4: Top Regions */}
      {(analytics.employmentLocationBreakdown.length > 0 ||
        analytics.intentionCityBreakdown.length > 0) && (
        <section className="mb-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <h3 className="font-bold text-sm text-slate-800 mb-2">已就业主要流向城市（前 8 名）</h3>
            <div className="space-y-1.5">
              {analytics.employmentLocationBreakdown.slice(0, 8).map((c) => (
                <div
                  key={c.label}
                  className="flex items-center justify-between text-xs border-b border-slate-100 pb-1"
                >
                  <span>{c.label}</span>
                  <span className="font-mono text-slate-600">
                    {c.count} 人 ({c.percent}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-800 mb-2">未就业求职意向地区（前 8 名）</h3>
            <div className="space-y-1.5">
              {analytics.intentionCityBreakdown.slice(0, 8).map((c) => (
                <div
                  key={c.label}
                  className="flex items-center justify-between text-xs border-b border-slate-100 pb-1"
                >
                  <span>{c.label}</span>
                  <span className="font-mono text-slate-600">
                    {c.count} 人 ({c.percent}%)
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <footer className="pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-400">
        <span>天门市就业局 · 2026届高校毕业生回访与去向登记系统自动生成</span>
        <span>支持原表黄色列一键无损回填导出</span>
      </footer>
    </article>
  );
}

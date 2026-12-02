'use client';

import { useState, useActionState, useEffect } from 'react';
import { submitReport } from './actions';
import { Loader2, CheckCircle2, ChevronRight, Info, AlertTriangle } from 'lucide-react';
import { PolicyBadge } from '@/components/ui/GovPrimitives';

const initialState: any = {
    error: '',
    success: false,
};

interface PortalFormProps {
    company: any;
    baseEmployees: number;
    alreadySubmitted: boolean;
    reportMonth: string;
    lastReport?: any;
    rejectReason?: string | null;
}

export default function PortalForm({
    company,
    baseEmployees,
    alreadySubmitted,
    reportMonth,
    lastReport,
    rejectReason,
}: PortalFormProps) {
    const [state, formAction, isPending] = useActionState(submitReport, initialState);
    const [isSuccess, setIsSuccess] = useState(alreadySubmitted);

    const [baseHires, setBaseHires] = useState<number | string>(baseEmployees);
    const [newHires, setNewHires] = useState<number | string>(
        lastReport && alreadySubmitted ? lastReport.recruited_new : ''
    );
    const [resignations, setResignations] = useState<number | string>(
        lastReport && alreadySubmitted ? lastReport.resigned_total : ''
    );
    const [currentTotal, setCurrentTotal] = useState(baseEmployees);

    const existingShortage = (lastReport && alreadySubmitted && lastReport.shortage_detail) || {};
    const [shortageGeneral, setShortageGeneral] = useState<number | string>(
        lastReport && alreadySubmitted ? (existingShortage.general ?? 0) : ''
    );
    const [shortageTech, setShortageTech] = useState<number | string>(
        lastReport && alreadySubmitted ? (existingShortage.tech ?? 0) : ''
    );
    const [shortageMgmt, setShortageMgmt] = useState<number | string>(
        lastReport && alreadySubmitted ? (existingShortage.management ?? existingShortage.mgmt ?? 0) : ''
    );

    const shortageTotal =
        (Number(shortageGeneral) || 0) + (Number(shortageTech) || 0) + (Number(shortageMgmt) || 0);

    const [plannedRecruitment, setPlannedRecruitment] = useState<number | string>(
        lastReport && alreadySubmitted ? (lastReport.planned_recruitment ?? 0) : ''
    );

    useEffect(() => {
        if (state?.success) {
            setIsSuccess(true);
        }
    }, [state]);

    useEffect(() => {
        if (!alreadySubmitted) {
            const calculatedTotal =
                (Number(baseHires) || 0) + (Number(newHires) || 0) - (Number(resignations) || 0);
            setCurrentTotal(Math.max(0, calculatedTotal));
        } else if (lastReport) {
            setCurrentTotal(lastReport.employees_total);
        }
    }, [baseHires, newHires, resignations, alreadySubmitted, lastReport]);

    const displayMonth = reportMonth.slice(0, 7).replace('-', '年') + '月';

    if (isSuccess && !alreadySubmitted) {
        return (
            <div className="bg-white rounded-2xl shadow-xs border border-slate-200 p-8 text-center mt-6">
                <CheckCircle2 className="w-16 h-16 text-teal-700 mx-auto mb-4" />
                <h2 className="text-2xl font-bold text-slate-900 mb-2">直报提交成功</h2>
                <p className="text-slate-600 mb-6 text-sm md:text-base">
                    感谢配合，<strong>{company.name}</strong> {displayMonth} 用工月报数据已成功归档上报。
                </p>
                <button
                    onClick={() => window.location.reload()}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
                >
                    查看已报送回执
                </button>
            </div>
        );
    }

    const inputClass =
        'gov-num w-full min-h-[44px] px-3.5 py-2 border border-slate-200 rounded-xl bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal disabled:bg-slate-100 disabled:text-slate-600';

    return (
        <div className="space-y-4 mt-4">
            {rejectReason && (
                <div className="bg-rose-50 border border-rose-200 border-l-4 border-l-rose-600 rounded-xl p-4 md:p-5 flex gap-3 items-start animate-in">
                    <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                    <div>
                        <h3 className="text-sm font-bold text-rose-900 mb-1">
                            报表审核退回提示：请核实修改后重新上报
                        </h3>
                        <p className="text-sm text-rose-800 leading-relaxed">退回说明：{rejectReason}</p>
                    </div>
                </div>
            )}

            <div className="bg-white rounded-2xl shadow-xs border border-slate-100 overflow-hidden">
                {/* Report Card Header */}
                <div className="bg-blue-50/70 px-5 py-4 md:px-6 md:py-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-lg md:text-xl font-bold text-slate-900">
                            {displayMonth} 企业用工运行统计月报
                        </h2>
                        <div className="flex flex-wrap items-center gap-2 text-xs md:text-sm text-slate-600 mt-1">
                            <span className="font-medium text-slate-800">{company.name}</span>
                            <span>·</span>
                            <span>{company.industry}</span>
                            <PolicyBadge industry={company.industry} />
                        </div>
                    </div>
                    {alreadySubmitted ? (
                        <span className="bg-teal-50 text-teal-800 px-3 py-1 rounded-md text-xs font-bold border border-teal-200">
                            当月已完成上报
                        </span>
                    ) : (
                        <span className="bg-amber-50 text-amber-800 px-3 py-1 rounded-md text-xs font-bold border border-amber-200">
                            本期尚未报送
                        </span>
                    )}
                </div>

                <form action={formAction} className="p-5 md:p-6 space-y-6">
                    <input type="hidden" name="reportMonth" value={reportMonth} />
                    <input type="hidden" name="employeesTotal" value={currentTotal} />

                    {/* Section 1: Auto Calculate */}
                    <div className="p-4 md:p-5 bg-slate-50/80 rounded-xl border border-slate-200">
                        <div className="flex items-center gap-2.5 mb-4 pb-2.5 border-b border-slate-200/80">
                            <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-sans text-xs font-bold">
                                一
                            </span>
                            <h3 className="text-base font-bold text-slate-900">在岗人员规模核算（系统自动平衡校验）</h3>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-5">
                            <div>
                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                                    上月末实有在岗人数
                                </label>
                                {!lastReport && !alreadySubmitted ? (
                                    <div>
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            min="0"
                                            value={baseHires}
                                            onChange={e => setBaseHires(e.target.value)}
                                            className={inputClass}
                                            placeholder="录入初始在岗基数"
                                        />
                                        <p className="text-xs text-blue-600 mt-1.5 font-medium flex items-center gap-1">
                                            <Info className="w-3.5 h-3.5 shrink-0" />
                                            首次填报需录入上月末基数
                                        </p>
                                    </div>
                                ) : (
                                    <div className="gov-num min-h-[44px] px-3.5 py-2 rounded-lg bg-slate-100 border border-slate-200 flex items-baseline justify-between">
                                        <span className="text-xl font-bold text-slate-800">{baseEmployees}</span>
                                        <span className="text-xs text-slate-500">人（上期结转）</span>
                                    </div>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                    本月新招入职人数
                                </label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        name="recruitedNew"
                                        min="0"
                                        value={newHires}
                                        onChange={e => setNewHires(e.target.value)}
                                        placeholder="0"
                                        className={`${inputClass} pr-10`}
                                        disabled={alreadySubmitted}
                                    />
                                    <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">人</span>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                                    本月离职流失人数
                                </label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        name="resignedTotal"
                                        min="0"
                                        value={resignations}
                                        onChange={e => setResignations(e.target.value)}
                                        placeholder="0"
                                        className={`${inputClass} pr-10`}
                                        disabled={alreadySubmitted}
                                    />
                                    <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">人</span>
                                </div>
                            </div>
                        </div>

                        <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-3 rounded-lg border">
                            <div className="text-xs md:text-sm text-slate-700 font-medium">
                                核算本月末实有在岗人数
                                <span className="text-xs text-slate-500 ml-1">（= 上月末 + 本月新招 − 本月流失）</span>
                            </div>
                            <div className="gov-num text-2xl md:text-3xl font-bold text-blue-600">
                                {currentTotal.toLocaleString()}
                                <span className="text-sm font-medium text-slate-600 ml-1">人</span>
                            </div>
                        </div>
                    </div>

                    {/* Section 2: Shortage & Recruitment Plan */}
                    <div className="p-4 md:p-5 bg-slate-50/80 rounded-xl border border-slate-200">
                        <div className="flex items-center gap-2.5 mb-4 pb-2.5 border-b border-slate-200/80">
                            <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-sans text-xs font-bold">
                                二
                            </span>
                            <h3 className="text-base font-bold text-slate-900">当前紧缺工种与招聘需求计划</h3>
                        </div>

                        <div className="mb-5">
                            <label className="block text-sm font-semibold text-slate-800 mb-3">
                                1. 分岗位编制缺口人数（若不缺工可填 0）
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-3">
                                <div>
                                    <label className="block text-xs font-medium text-slate-600 mb-1.5">普工 / 操作工缺口</label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            name="shortageGeneral"
                                            min="0"
                                            value={shortageGeneral}
                                            onChange={e => setShortageGeneral(e.target.value)}
                                            placeholder="0"
                                            className={`${inputClass} pr-10`}
                                            disabled={alreadySubmitted}
                                        />
                                        <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">人</span>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-slate-600 mb-1.5">技能人才（技工）缺口</label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            name="shortageTech"
                                            min="0"
                                            value={shortageTech}
                                            onChange={e => setShortageTech(e.target.value)}
                                            placeholder="0"
                                            className={`${inputClass} pr-10`}
                                            disabled={alreadySubmitted}
                                        />
                                        <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">人</span>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-slate-600 mb-1.5">管理 / 销售人员缺口</label>
                                    <div className="relative">
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            name="shortageMgmt"
                                            min="0"
                                            value={shortageMgmt}
                                            onChange={e => setShortageMgmt(e.target.value)}
                                            placeholder="0"
                                            className={`${inputClass} pr-10`}
                                            disabled={alreadySubmitted}
                                        />
                                        <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">人</span>
                                    </div>
                                </div>
                            </div>
                            <div className="text-right text-xs md:text-sm text-slate-600">
                                紧缺人数合计（自动汇总）：
                                <span className="gov-num text-base md:text-lg font-bold text-rose-700 ml-1">
                                    {shortageTotal}
                                </span>{' '}
                                人
                            </div>
                        </div>

                        <div className="pt-4 border-t border-slate-200">
                            <label className="block text-sm font-semibold text-slate-800 mb-1">
                                2. 近期实际计划招募人数
                            </label>
                            <p className="text-xs text-slate-600 mb-3">
                                结合当月排产计划与招工安排，近期实际拟新招录人数（用于人社部门专场招聘对接）
                            </p>
                            <div className="relative w-full sm:w-56">
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    name="plannedRecruitment"
                                    min="0"
                                    value={plannedRecruitment}
                                    onChange={e => setPlannedRecruitment(e.target.value)}
                                    className={`${inputClass} pr-10 text-base`}
                                    disabled={alreadySubmitted}
                                    placeholder="填写计划招录人数"
                                />
                                <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">人</span>
                            </div>
                        </div>
                    </div>

                    {/* Section 3: Salary */}
                    <div className="p-4 md:p-5 bg-slate-50/80 rounded-xl border border-slate-200">
                        <div className="flex items-center gap-2.5 mb-4 pb-2.5 border-b border-slate-200/80">
                            <span className="px-2 py-0.5 rounded bg-blue-600 text-white font-sans text-xs font-bold">
                                三
                            </span>
                            <h3 className="text-base font-bold text-slate-900">重点岗位月均综合实发薪资（抽样参考）</h3>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                                    普工综合实发月薪
                                </label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        name="salaryGeneral"
                                        min="0"
                                        defaultValue={lastReport && alreadySubmitted ? lastReport.salary_general : ''}
                                        placeholder="如：4500"
                                        className={`${inputClass} pr-14`}
                                        disabled={alreadySubmitted}
                                    />
                                    <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">元/月</span>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                                    技工综合实发月薪
                                </label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        name="salaryTech"
                                        min="0"
                                        defaultValue={lastReport && alreadySubmitted ? lastReport.salary_tech : ''}
                                        placeholder="如：6500"
                                        className={`${inputClass} pr-14`}
                                        disabled={alreadySubmitted}
                                    />
                                    <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">元/月</span>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                                    管理/销售实发月薪
                                </label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        name="salaryMgmt"
                                        min="0"
                                        defaultValue={lastReport && alreadySubmitted ? existingShortage.salary_mgmt : ''}
                                        placeholder="如：5500"
                                        className={`${inputClass} pr-14`}
                                        disabled={alreadySubmitted}
                                    />
                                    <span className="absolute right-3.5 top-3 text-slate-500 text-xs font-medium">元/月</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {state?.error && (
                        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
                            {state.error}
                        </div>
                    )}

                    {!alreadySubmitted && (
                        <button
                            type="submit"
                            disabled={isPending}
                            className="w-full min-h-[48px] bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3.5 px-4 rounded-xl shadow-xs transition-colors flex justify-center items-center gap-2 disabled:opacity-70 cursor-pointer"
                        >
                            {isPending ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    正在校验并上报月度数据…
                                </>
                            ) : (
                                <>
                                    确认无误并提交本期月报
                                    <ChevronRight className="w-5 h-5" />
                                </>
                            )}
                        </button>
                    )}
                </form>
            </div>
        </div>
    );
}

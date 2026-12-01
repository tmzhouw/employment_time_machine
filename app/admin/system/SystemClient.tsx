'use client';

import { useState, useMemo } from 'react';
import { Clock, Activity, ShieldCheck, Filter, X } from 'lucide-react';
import { GovSelect, GovSelectOption } from '@/components/ui/GovSelect';

const actionMap: Record<string, { label: string; color: string; badge: string }> = {
    CREATE_ENTERPRISE: { label: '新建企业档案', color: 'text-emerald-700', badge: 'bg-emerald-100' },
    UPDATE_ENTERPRISE: { label: '更新企业信息', color: 'text-amber-700', badge: 'bg-amber-100' },
    UPDATE_PHONE: { label: '变更底座账号', color: 'text-amber-700', badge: 'bg-amber-100' },
    CREATE_MANAGER: { label: '分配政府专员', color: 'text-blue-700', badge: 'bg-blue-100' },
    RESET_PASSWORD: { label: '强制重置密码', color: 'text-rose-700', badge: 'bg-rose-100' },
    CHANGE_OWN_PASSWORD: { label: '修改自身密码', color: 'text-sky-700', badge: 'bg-sky-100' },
    APPROVE_REPORT: { label: '审批通过报告', color: 'text-green-700', badge: 'bg-green-100' },
    REJECT_REPORT: { label: '驳回退回报告', color: 'text-red-700', badge: 'bg-red-100' },
    IMPORT_EXCEL_REPORTS: { label: '批量导入月报', color: 'text-blue-700', badge: 'bg-blue-100' },
    VIEW_COMPANY_PHONE: { label: '调阅企业电话', color: 'text-blue-800', badge: 'bg-blue-100' },
    HISTORY_QUOTA_LIMIT: { label: '历史明细触顶', color: 'text-amber-800', badge: 'bg-amber-100' },
    SCRAPER_ALERT: { label: '高频抓取熔断', color: 'text-rose-800', badge: 'bg-rose-200' },
    EDIT_REPORT_CONCLUSION: { label: '审定报告结论', color: 'text-blue-800', badge: 'bg-blue-100' },
    REGENERATE_REPORT_CONCLUSION: { label: '重生成报告结论', color: 'text-amber-800', badge: 'bg-amber-100' },
};

const auditTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
});

const DAY_OPTIONS: GovSelectOption[] = [
    { value: '0', label: '全部时间' },
    { value: '1', label: '最近 1 天' },
    { value: '7', label: '最近 7 天' },
    { value: '30', label: '最近 30 天' },
    { value: '90', label: '最近 90 天' },
];

export default function SystemClient({ initialData }: { initialData: any }) {
    const { logs } = initialData;

    const [filterAction, setFilterAction] = useState<string>('');
    const [filterDays, setFilterDays] = useState<number>(0);

    const actionOptions = useMemo<GovSelectOption[]>(() => {
        const countMap = new Map<string, number>();
        (logs || []).forEach((log: any) => {
            countMap.set(log.action, (countMap.get(log.action) || 0) + 1);
        });
        const sorted = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
        return [
            { value: '', label: '全部操作类型', count: (logs || []).length, countSuffix: '条' },
            ...sorted.map(([type, cnt]) => ({
                value: type,
                label: actionMap[type]?.label || type,
                count: cnt,
                countSuffix: '条',
            })),
        ];
    }, [logs]);

    const filteredLogs = useMemo(() => {
        if (!logs) return [];
        return logs.filter((log: any) => {
            if (filterAction && log.action !== filterAction) return false;
            if (filterDays > 0) {
                const logDate = new Date(log.created_at);
                const cutoff = new Date();
                cutoff.setDate(cutoff.getDate() - filterDays);
                if (logDate < cutoff) return false;
            }
            return true;
        });
    }, [logs, filterAction, filterDays]);

    const hasFilters = Boolean(filterAction) || filterDays > 0;

    return (
        <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden h-full flex flex-col">
            <div className="p-5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between shrink-0">
                <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                        <Activity className="w-5 h-5 text-blue-600" />
                        操作审计日志
                    </h2>
                    <p className="text-sm text-slate-500 mt-1">
                        全局记录系统内的敏感业务操作指令，保障数据资产安全追溯。
                    </p>
                </div>
                <ShieldCheck className="w-8 h-8 text-emerald-500/20" />
            </div>

            {/* Filters */}
            <div className="px-5 py-3 border-b border-slate-100 bg-white flex flex-wrap items-center gap-3 shrink-0">
                <Filter className="w-4 h-4 text-slate-400 shrink-0" />
                <GovSelect
                    ariaLabel="操作类型筛选"
                    value={filterAction}
                    onChange={setFilterAction}
                    options={actionOptions}
                    size="sm"
                    highlightActive
                    defaultValueForHighlight=""
                    searchable={false}
                    minMenuWidth={200}
                    className="w-[172px]"
                />
                <GovSelect
                    ariaLabel="时间范围筛选"
                    value={String(filterDays)}
                    onChange={(v) => setFilterDays(Number(v))}
                    options={DAY_OPTIONS}
                    size="sm"
                    highlightActive
                    defaultValueForHighlight="0"
                    searchable={false}
                    minMenuWidth={150}
                    className="w-[140px]"
                />
                {hasFilters && (
                    <button
                        type="button"
                        onClick={() => {
                            setFilterAction('');
                            setFilterDays(0);
                        }}
                        className="text-xs text-slate-500 hover:text-rose-600 flex items-center gap-1 ml-1 cursor-pointer"
                    >
                        <X className="w-3.5 h-3.5" /> 清除筛选
                    </button>
                )}
                <span className="gov-num text-xs text-slate-400 ml-auto">
                    共 {filteredLogs.length} 条{hasFilters ? `（筛选自 ${logs?.length || 0} 条）` : ''}
                </span>
            </div>

            <div className="p-6 flex-1 overflow-y-auto bg-slate-50/30">
                {filteredLogs.length === 0 ? (
                    <div className="text-center py-20">
                        <Clock className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                        <p className="text-slate-500 font-medium text-lg">
                            {hasFilters ? '没有符合条件的日志记录' : '暂无审计日志记录'}
                        </p>
                        {hasFilters && (
                            <button
                                type="button"
                                onClick={() => {
                                    setFilterAction('');
                                    setFilterDays(0);
                                }}
                                className="mt-3 text-sm text-blue-600 hover:text-blue-800 underline cursor-pointer"
                            >
                                清除筛选条件
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="space-y-6 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-slate-200 before:to-transparent max-w-4xl mx-auto">
                        {filteredLogs.map((log: any) => {
                            const date = new Date(log.created_at);
                            const style = actionMap[log.action] || {
                                label: log.action,
                                color: 'text-slate-700',
                                badge: 'bg-slate-100',
                            };

                            return (
                                <div
                                    key={log.id}
                                    className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active"
                                >
                                    <div className="flex items-center justify-center w-10 h-10 rounded-full border-4 border-white bg-slate-100 text-slate-500 shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 z-10 transition-transform group-hover:scale-110">
                                        <Clock className="w-4 h-4" />
                                    </div>

                                    <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] bg-white p-5 rounded-xl border border-slate-100 shadow-xs transition-shadow group-hover:shadow-md">
                                        <div className="flex items-center justify-between mb-3 border-b border-slate-50 pb-2">
                                            <span
                                                className={`text-xs font-bold px-2 py-0.5 rounded ${style.badge} ${style.color}`}
                                            >
                                                {style.label}
                                            </span>
                                            <time className="font-mono text-xs text-slate-400 font-medium" suppressHydrationWarning>
                                                {Number.isNaN(date.getTime()) ? '-' : auditTimeFormatter.format(date)}
                                            </time>
                                        </div>
                                        <div className="text-sm text-slate-700 leading-relaxed">
                                            操作人{' '}
                                            <span className="font-semibold text-slate-900 border-b border-slate-300 border-dashed">
                                                {log.admin_name}
                                            </span>
                                            {log.target_company_name ? (
                                                <>
                                                    {' '}
                                                    对实体{' '}
                                                    <span className="font-semibold text-blue-600">
                                                        {log.target_company_name}
                                                    </span>{' '}
                                                </>
                                            ) : (
                                                <>
                                                    {' '}
                                                    对账号{' '}
                                                    <span className="font-semibold text-blue-600">
                                                        {log.target_user_name ||
                                                            log.details?.username}
                                                    </span>{' '}
                                                </>
                                            )}
                                            执行了系统指令。
                                        </div>
                                        {log.details && Object.keys(log.details).length > 0 && (
                                            <div className="mt-4 bg-slate-50 p-3 rounded-md text-xs font-mono text-slate-600 border border-slate-200 overflow-x-auto">
                                                <pre>{JSON.stringify(log.details, null, 2)}</pre>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

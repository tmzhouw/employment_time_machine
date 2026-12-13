'use client';

import { useState, useMemo } from 'react';
import {
    Clock,
    Activity,
    ShieldAlert,
    Filter,
    X,
    Search,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    UserCheck,
    Copy,
    Check,
    FileCode2,
    Building2,
    User,
    Globe,
} from 'lucide-react';
import { GovSelect, GovSelectOption } from '@/components/ui/GovSelect';

const PAGE_SIZE = 20;

interface ActionMeta {
    label: string;
    badgeClass: string;
    highRisk?: boolean;
}

const actionMap: Record<string, ActionMeta> = {
    CREATE_ENTERPRISE: {
        label: '新建企业档案',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    UPDATE_ENTERPRISE: {
        label: '更新企业信息',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    UPDATE_PHONE: {
        label: '变更底座账号',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    EDIT_REPORT_DATA: {
        label: '审核校准月报',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    APPROVE_REPORT: {
        label: '审批通过报告',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    REJECT_REPORT: {
        label: '驳回退回报告',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        highRisk: true,
    },
    IMPORT_EXCEL_REPORTS: {
        label: '批量导入月报',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    CREATE_MANAGER: {
        label: '新增乡镇专员',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    CREATE_VIEWER: {
        label: '新增决策查阅',
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    },
    CREATE_ADMIN: {
        label: '新增市级总管',
        badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
        highRisk: true,
    },
    ENABLE_USER: {
        label: '启用系统账号',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    DISABLE_USER: {
        label: '停用系统账号',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        highRisk: true,
    },
    RESET_PASSWORD: {
        label: '强制重置密码',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        highRisk: true,
    },
    CHANGE_OWN_PASSWORD: {
        label: '修改自身密码',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    VIEW_COMPANY_PHONE: {
        label: '调阅企业电话',
        badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    },
    HISTORY_QUOTA_LIMIT: {
        label: '历史明细触顶',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        highRisk: true,
    },
    SCRAPER_ALERT: {
        label: '高频抓取熔断',
        badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
        highRisk: true,
    },
    EDIT_REPORT_CONCLUSION: {
        label: '审定报告结论',
        badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    },
    REGENERATE_REPORT_CONCLUSION: {
        label: '重生成报告结论',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    BIND_WECHAT: {
        label: '绑定微信小程序',
        badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    UNBIND_WECHAT: {
        label: '解绑微信小程序',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    MP_SUBMIT_REPORT: {
        label: '小程序月报直报',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    DB_MIGRATION: {
        label: '数据库结构迁移',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    },
};

const DETAIL_KEY_LABELS: Record<string, string> = {
    reportMonth: '报表月份',
    correctedEmployees: '核定在岗人数',
    reason: '驳回原因',
    importedCount: '成功导入家数',
    unmatchedCount: '未匹配跳过家数',
    username: '目标账号',
    role: '角色权限',
    desc: '备注说明',
    phone: '联系手机号',
    name: '企业名称',
    is_active: '账号状态',
    periodKey: '报告期次',
    action: '执行动作',
    mode: '执行模式',
    companyName: '企业名称',
    count: '计数',
    limit: '限额',
    payload: '变更载荷',
    channel: '认证渠道',
    selfUnbind: '本人解绑',
    employeesTotal: '在岗总人数',
    recruitedNew: '本月新招',
    resignedTotal: '本月流失',
    shortageTotal: '急缺总人数',
    plannedRecruitment: '计划招聘人数',
};

const auditTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

const DAY_OPTIONS: GovSelectOption[] = [
    { value: '0', label: '全部时间' },
    { value: '1', label: '最近 1 天' },
    { value: '7', label: '最近 7 天' },
    { value: '30', label: '最近 30 天' },
    { value: '90', label: '最近 90 天' },
];

function formatAuditTime(val: string | null | undefined): string {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '—';
    return auditTimeFormatter.format(d);
}

function hasDetailObject(details: any): boolean {
    return Boolean(details && typeof details === 'object' && Object.keys(details).length > 0);
}

function formatDetailValue(key: string, value: any): string {
    if (value === null || value === undefined || value === '') return '—';
    if (key === 'is_active') return value ? '启用' : '停用';
    if (typeof value === 'boolean') return value ? '是' : '否';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
}

function buildCompactSummary(log: any): string {
    const d = log.details;
    if (!d || typeof d !== 'object') return '已记录系统安全审计指令';
    const parts: string[] = [];
    if (d.reportMonth) parts.push(`月份 ${d.reportMonth}`);
    if (d.correctedEmployees !== undefined && d.correctedEmployees !== null) {
        parts.push(`核定在岗 ${d.correctedEmployees} 人`);
    }
    if (d.reason) parts.push(`原因：${String(d.reason)}`);
    if (typeof d.importedCount === 'number') parts.push(`导入 ${d.importedCount} 家`);
    if (typeof d.unmatchedCount === 'number' && d.unmatchedCount > 0) {
        parts.push(`跳过 ${d.unmatchedCount} 家`);
    }
    if (d.periodKey) parts.push(`期次 ${d.periodKey}`);
    if (d.role) parts.push(`角色 ${d.role}`);
    if (d.desc) parts.push(String(d.desc));
    if (d.phone) parts.push(`手机号 ${d.phone}`);
    if (typeof d.is_active === 'boolean') parts.push(d.is_active ? '状态切换为启用' : '状态切换为停用');

    if (parts.length > 0) return parts.join(' · ');
    if (d.action) return String(d.action);
    return `包含 ${Object.keys(d).length} 项结构化审计字段`;
}

export default function SystemClient({ initialData }: { initialData: any }) {
    const logs: any[] = useMemo(() => initialData?.logs || [], [initialData]);

    const [filterAction, setFilterAction] = useState<string>('');
    const [filterDays, setFilterDays] = useState<number>(0);
    const [cutoffMs, setCutoffMs] = useState<number | null>(null);
    const [keyword, setKeyword] = useState<string>('');
    const [page, setPage] = useState<number>(1);
    const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const actionOptions = useMemo<GovSelectOption[]>(() => {
        const countMap = new Map<string, number>();
        logs.forEach((log) => {
            countMap.set(log.action, (countMap.get(log.action) || 0) + 1);
        });
        const sorted = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
        return [
            { value: '', label: '全部操作类型', count: logs.length, countSuffix: '条' },
            ...sorted.map(([type, cnt]) => ({
                value: type,
                label: actionMap[type]?.label || type,
                count: cnt,
                countSuffix: '条',
            })),
        ];
    }, [logs]);

    const summaryStats = useMemo(() => {
        const adminSet = new Set<string>();
        let highRiskCount = 0;
        for (const log of logs) {
            if (log.admin_name) adminSet.add(log.admin_name);
            if (actionMap[log.action]?.highRisk) highRiskCount++;
        }
        return {
            total: logs.length,
            highRiskCount,
            uniqueAdmins: adminSet.size,
        };
    }, [logs]);

    const filteredLogs = useMemo(() => {
        const kw = keyword.trim().toLowerCase();
        return logs.filter((log) => {
            if (filterAction && log.action !== filterAction) return false;
            if (cutoffMs !== null) {
                const logTime = new Date(log.created_at).getTime();
                if (Number.isNaN(logTime) || logTime < cutoffMs) return false;
            }
            if (kw) {
                const actionLabel = (actionMap[log.action]?.label || log.action || '').toLowerCase();
                const haystack = [
                    log.admin_name,
                    log.target_company_name,
                    log.target_user_name,
                    log.action,
                    actionLabel,
                    log.details ? JSON.stringify(log.details) : '',
                ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(kw)) return false;
            }
            return true;
        });
    }, [logs, filterAction, cutoffMs, keyword]);

    const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const paginatedLogs = useMemo(() => {
        const start = (safePage - 1) * PAGE_SIZE;
        return filteredLogs.slice(start, start + PAGE_SIZE);
    }, [filteredLogs, safePage]);

    const startIdx = filteredLogs.length > 0 ? (safePage - 1) * PAGE_SIZE + 1 : 0;
    const endIdx = Math.min(safePage * PAGE_SIZE, filteredLogs.length);
    const hasFilters = Boolean(filterAction) || filterDays > 0 || Boolean(keyword.trim());

    const expandablePageIds = useMemo(
        () => paginatedLogs.filter((l) => hasDetailObject(l.details)).map((l) => String(l.id)),
        [paginatedLogs]
    );
    const allPageExpanded =
        expandablePageIds.length > 0 && expandablePageIds.every((id) => expandedIds[id]);

    const toggleExpand = (id: string) => {
        setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const toggleExpandAllPage = () => {
        setExpandedIds((prev) => {
            const next = { ...prev };
            const targetVal = !allPageExpanded;
            expandablePageIds.forEach((id) => {
                next[id] = targetVal;
            });
            return next;
        });
    };

    const handleCopyJson = async (id: string, details: any) => {
        try {
            await navigator.clipboard.writeText(JSON.stringify(details, null, 2));
            setCopiedId(id);
            setTimeout(() => {
                setCopiedId((cur) => (cur === id ? null : cur));
            }, 2000);
        } catch {
            // Clipboard unavailable
        }
    };

    const clearFilters = () => {
        setFilterAction('');
        setFilterDays(0);
        setCutoffMs(null);
        setKeyword('');
        setPage(1);
    };

    return (
        <div className="space-y-5">
            {/* 4 张纯白审计概览指标卡 + .gov-num */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5 flex items-start justify-between gap-2">
                    <div>
                        <p className="text-xs md:text-sm text-slate-500 font-medium">近期审计记录</p>
                        <p className="gov-num text-2xl md:text-3xl font-bold text-slate-900 mt-1">
                            {summaryStats.total}
                            <span className="text-xs font-normal text-slate-400 ml-1">条</span>
                        </p>
                    </div>
                    <div className="p-2.5 bg-blue-50 rounded-xl shrink-0">
                        <Activity className="w-5 h-5 text-blue-600" />
                    </div>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5 flex items-start justify-between gap-2">
                    <div>
                        <p className="text-xs md:text-sm text-slate-500 font-medium">当前筛选命中</p>
                        <p className="gov-num text-2xl md:text-3xl font-bold text-slate-900 mt-1">
                            {filteredLogs.length}
                            <span className="text-xs font-normal text-slate-400 ml-1">条</span>
                        </p>
                    </div>
                    <div className="p-2.5 bg-sky-50 rounded-xl shrink-0">
                        <Filter className="w-5 h-5 text-sky-600" />
                    </div>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5 flex items-start justify-between gap-2">
                    <div>
                        <p className="text-xs md:text-sm text-slate-500 font-medium">风控与敏感操作</p>
                        <p className="gov-num text-2xl md:text-3xl font-bold text-slate-900 mt-1">
                            {summaryStats.highRiskCount}
                            <span className="text-xs font-normal text-slate-400 ml-1">条</span>
                        </p>
                    </div>
                    <div className="p-2.5 bg-rose-50 rounded-xl shrink-0">
                        <ShieldAlert className="w-5 h-5 text-rose-500" />
                    </div>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5 flex items-start justify-between gap-2">
                    <div>
                        <p className="text-xs md:text-sm text-slate-500 font-medium">涉及操作账号</p>
                        <p className="gov-num text-2xl md:text-3xl font-bold text-slate-900 mt-1">
                            {summaryStats.uniqueAdmins}
                            <span className="text-xs font-normal text-slate-400 ml-1">个</span>
                        </p>
                    </div>
                    <div className="p-2.5 bg-amber-50 rounded-xl shrink-0">
                        <UserCheck className="w-5 h-5 text-amber-600" />
                    </div>
                </div>
            </div>

            {/* 结构化政务审计列表 + 可折叠详情 */}
            <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                {/* 筛选与工具栏 */}
                <div className="px-4 md:px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <Activity className="w-4 h-4 text-blue-600 shrink-0" />
                        <h2 className="text-sm md:text-base font-bold text-slate-900">
                            操作审计明细台账
                        </h2>
                        <span className="gov-num text-xs px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100 font-semibold">
                            {filteredLogs.length} 条记录
                        </span>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap">
                        <div className="relative flex-1 min-w-[200px] sm:w-60">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="text"
                                value={keyword}
                                onChange={(e) => {
                                    setKeyword(e.target.value);
                                    setPage(1);
                                }}
                                placeholder="搜索操作人、企业或关键字…"
                                className="w-full pl-9 pr-8 py-1.5 min-h-[36px] text-xs md:text-sm bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-slate-900 placeholder:text-slate-400"
                            />
                            {keyword && (
                                <button
                                    type="button"
                                    aria-label="清空搜索"
                                    onClick={() => {
                                        setKeyword('');
                                        setPage(1);
                                    }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>

                        <GovSelect
                            ariaLabel="操作类型筛选"
                            value={filterAction}
                            onChange={(val) => {
                                setFilterAction(val);
                                setPage(1);
                            }}
                            options={actionOptions}
                            size="sm"
                            highlightActive
                            defaultValueForHighlight=""
                            searchable={actionOptions.length > 8}
                            searchPlaceholder="搜索操作类型…"
                            minMenuWidth={210}
                            className="w-[172px]"
                        />

                        <GovSelect
                            ariaLabel="时间范围筛选"
                            value={String(filterDays)}
                            onChange={(v) => {
                                const days = Number(v);
                                setFilterDays(days);
                                setCutoffMs(days > 0 ? Date.now() - days * 86400 * 1000 : null);
                                setPage(1);
                            }}
                            options={DAY_OPTIONS}
                            size="sm"
                            highlightActive
                            defaultValueForHighlight="0"
                            searchable={false}
                            minMenuWidth={145}
                            className="w-[136px]"
                        />

                        {hasFilters && (
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" /> 清空筛选
                            </button>
                        )}

                        {expandablePageIds.length > 0 && (
                            <button
                                type="button"
                                onClick={toggleExpandAllPage}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                            >
                                <ChevronDown
                                    className={`w-3.5 h-3.5 transition-transform ${
                                        allPageExpanded ? 'rotate-180' : ''
                                    }`}
                                />
                                {allPageExpanded ? '收起本页详情' : '展开本页详情'}
                            </button>
                        )}
                    </div>
                </div>

                {filteredLogs.length === 0 ? (
                    <div className="text-center py-16 px-6">
                        <Clock className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                        <p className="text-slate-600 font-semibold text-base">
                            {hasFilters ? '当前筛选条件下暂无匹配的审计记录' : '暂无操作审计日志记录'}
                        </p>
                        {hasFilters && (
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="mt-3 inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition-colors cursor-pointer"
                            >
                                清除全部筛选条件
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        {/* Desktop Structured Header */}
                        <div className="hidden md:grid md:grid-cols-12 gap-3 px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs md:text-sm font-semibold text-slate-700">
                            <div className="col-span-2">操作时间</div>
                            <div className="col-span-2">操作类型</div>
                            <div className="col-span-2">操作人</div>
                            <div className="col-span-4">作用对象与摘要</div>
                            <div className="col-span-2 text-right">详情报文</div>
                        </div>

                        {/* Structured Audit Rows */}
                        <div className="divide-y divide-slate-100">
                            {paginatedLogs.map((log) => {
                                const idStr = String(log.id);
                                const meta: ActionMeta = actionMap[log.action] || {
                                    label: log.action || '系统指令',
                                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                                };
                                const hasDetails = hasDetailObject(log.details);
                                const isExpanded = Boolean(expandedIds[idStr]);
                                const targetKind = log.target_company_name
                                    ? 'company'
                                    : log.target_user_name || log.details?.username
                                      ? 'user'
                                      : 'system';
                                const targetName =
                                    log.target_company_name ||
                                    log.target_user_name ||
                                    log.details?.username ||
                                    '全局系统';
                                const compactSummary = buildCompactSummary(log);

                                return (
                                    <div
                                        key={idStr}
                                        className={`transition-colors ${
                                            isExpanded ? 'bg-blue-50/25' : 'hover:bg-blue-50/40'
                                        }`}
                                    >
                                        <div className="px-4 md:px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 md:gap-3 items-start md:items-center text-sm">
                                            {/* 操作时间 */}
                                            <div
                                                className="md:col-span-2 gov-num font-mono text-xs text-slate-500 whitespace-nowrap"
                                                suppressHydrationWarning
                                            >
                                                {formatAuditTime(log.created_at)}
                                            </div>

                                            {/* 操作类型 */}
                                            <div className="md:col-span-2 flex items-center gap-1.5 flex-wrap">
                                                <span
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border whitespace-nowrap ${meta.badgeClass}`}
                                                >
                                                    {meta.highRisk && (
                                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                                                    )}
                                                    {meta.label}
                                                </span>
                                            </div>

                                            {/* 操作人 */}
                                            <div className="md:col-span-2 flex items-center gap-1.5 min-w-0">
                                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200/80 text-xs font-semibold truncate">
                                                    {log.admin_name || '系统'}
                                                </span>
                                            </div>

                                            {/* 作用对象与摘要 */}
                                            <div className="md:col-span-4 min-w-0 space-y-0.5">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    {targetKind === 'company' ? (
                                                        <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                                    ) : targetKind === 'user' ? (
                                                        <User className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                    ) : (
                                                        <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                    )}
                                                    <span className="font-semibold text-slate-900 truncate text-xs md:text-sm">
                                                        {targetName}
                                                    </span>
                                                </div>
                                                <p className="text-xs text-slate-500 truncate" title={compactSummary}>
                                                    {compactSummary}
                                                </p>
                                            </div>

                                            {/* 可折叠详情触发 */}
                                            <div className="md:col-span-2 flex items-center md:justify-end">
                                                {hasDetails ? (
                                                    <button
                                                        type="button"
                                                        aria-expanded={isExpanded}
                                                        onClick={() => toggleExpand(idStr)}
                                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap border ${
                                                            isExpanded
                                                                ? 'bg-blue-600 text-white border-blue-600'
                                                                : 'bg-blue-50 text-blue-600 hover:bg-blue-100 border-blue-100'
                                                        }`}
                                                    >
                                                        <span>{isExpanded ? '收起详情' : '查看详情'}</span>
                                                        <ChevronDown
                                                            className={`w-3.5 h-3.5 transition-transform duration-150 ${
                                                                isExpanded ? 'rotate-180' : ''
                                                            }`}
                                                        />
                                                    </button>
                                                ) : (
                                                    <span className="text-xs text-slate-400">无附加详情</span>
                                                )}
                                            </div>
                                        </div>

                                        {/* 折叠详情面板：结构化键值 + 原始 JSON 报文 */}
                                        {hasDetails && isExpanded && (
                                            <div className="px-4 md:px-5 pb-4 pt-1">
                                                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-3">
                                                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70">
                                                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                                                            <FileCode2 className="w-3.5 h-3.5 text-blue-600" />
                                                            <span>审计详情快照</span>
                                                            <span className="font-mono font-normal text-slate-400">
                                                                ({log.action})
                                                            </span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCopyJson(idStr, log.details)}
                                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-medium transition-colors cursor-pointer"
                                                        >
                                                            {copiedId === idStr ? (
                                                                <>
                                                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                                                    <span className="text-emerald-700">已复制</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Copy className="w-3.5 h-3.5" />
                                                                    <span>复制 JSON</span>
                                                                </>
                                                            )}
                                                        </button>
                                                    </div>

                                                    {/* 结构化键值网格 */}
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                                        {Object.entries(log.details).map(([k, v]) => (
                                                            <div
                                                                key={k}
                                                                className="bg-white rounded-lg border border-slate-200/70 px-3 py-2"
                                                            >
                                                                <div className="text-[11px] font-medium text-slate-400">
                                                                    {DETAIL_KEY_LABELS[k] || k}
                                                                </div>
                                                                <div className="gov-num text-xs font-semibold text-slate-800 mt-0.5 break-all">
                                                                    {formatDetailValue(k, v)}
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>

                                                    {/* 原始 JSON 报文 */}
                                                    <div className="bg-white border border-slate-200/80 rounded-lg p-3 overflow-x-auto">
                                                        <pre className="text-xs font-mono text-slate-600 leading-relaxed">
                                                            {JSON.stringify(log.details, null, 2)}
                                                        </pre>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Unified Pagination Footer */}
                        <div className="px-4 md:px-5 py-3 bg-slate-50/90 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs md:text-sm text-slate-600">
                            <div>
                                共匹配{' '}
                                <strong className="gov-num text-slate-900">{filteredLogs.length}</strong> 条审计记录
                                {hasFilters && (
                                    <span className="text-slate-400">
                                        （筛选自最近 {logs.length} 条）
                                    </span>
                                )}
                                {filteredLogs.length > 0 && (
                                    <span>
                                        ，当前显示第{' '}
                                        <strong className="gov-num text-slate-800">
                                            {startIdx}–{endIdx}
                                        </strong>{' '}
                                        条
                                    </span>
                                )}
                            </div>
                            {totalPages > 1 && (
                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={safePage <= 1}
                                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs font-medium transition-colors"
                                    >
                                        <ChevronLeft className="w-3.5 h-3.5" /> 上一页
                                    </button>
                                    <span className="gov-num px-2.5 text-xs font-semibold text-slate-700">
                                        {safePage} / {totalPages}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={safePage >= totalPages}
                                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs font-medium transition-colors"
                                    >
                                        下一页 <ChevronRight className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

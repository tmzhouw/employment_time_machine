'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
    CheckCircle2,
    Clock,
    Building2,
    Search,
    AlertTriangle,
    Edit2,
    ChevronLeft,
    ChevronRight,
    XCircle,
    Copy,
    Upload,
    FileSpreadsheet,
    X,
    Calendar,
    RotateCcw,
    TrendingUp,
    BarChart2,
    Target,
    Info,
} from 'lucide-react';
import { approveReport, rejectReport, matchCompaniesForImport, importExcelReports } from './actions';
import {
    parseMonthlyReportExcel,
    downloadExcelTemplate,
    type ParsedExcelReportRow,
} from '@/lib/excel-parser';
import { GovSelect, GovSelectOption } from '@/components/ui/GovSelect';

const STATUS_ORDER: Record<string, number> = { SUBMITTED: 0, REJECTED: 1, PENDING: 2, APPROVED: 3 };

const PAGE_SIZE_OPTIONS: GovSelectOption[] = [
    { value: '20', label: '每页 20 条' },
    { value: '50', label: '每页 50 条' },
    { value: '100', label: '每页 100 条' },
];

const shanghaiDateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

function formatUpdatedAt(val: string | null | undefined): string {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '—';
    return shanghaiDateTimeFormatter.format(d);
}

export default function AdminClient({
    initialData,
    reportMonth,
    currentMonth,
}: {
    initialData: any[];
    reportMonth: string;
    currentMonth: string;
}) {
    const router = useRouter();
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedTown, setSelectedTown] = useState('全部');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [copyTip, setCopyTip] = useState<string | null>(null);
    const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    // Excel Import Modal State
    const [showImportModal, setShowImportModal] = useState(false);
    const [parsedRows, setParsedRows] = useState<ParsedExcelReportRow[]>([]);
    const [importPreview, setImportPreview] = useState<{
        matchedCount: number;
        unmatchedNames: string[];
    } | null>(null);
    const [importFileName, setImportFileName] = useState('');
    const [isImporting, setIsImporting] = useState(false);
    const [importMsg, setImportMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

    // Audit & Edit Modal State
    const [editingReport, setEditingReport] = useState<any>(null);
    const [correctedEmployees, setCorrectedEmployees] = useState<string>('');
    const [recruitedNew, setRecruitedNew] = useState<string>('');
    const [resignedTotal, setResignedTotal] = useState<string>('');
    const [shortageGeneral, setShortageGeneral] = useState<string>('');
    const [shortageTech, setShortageTech] = useState<string>('');
    const [shortageMgmt, setShortageMgmt] = useState<string>('');
    const [plannedRecruitment, setPlannedRecruitment] = useState<string>('');
    const [isSaving, setIsSaving] = useState(false);
    const [modalError, setModalError] = useState<string | null>(null);

    // Reject state
    const [showRejectForm, setShowRejectForm] = useState(false);
    const [rejectReason, setRejectReason] = useState('');

    // Month navigation
    const [yearStr, monthStr] = reportMonth.split('-');
    const displayYear = yearStr;
    const displayMonth = monthStr;

    const navigateMonth = (delta: number) => {
        let y = parseInt(yearStr, 10);
        let m = parseInt(monthStr, 10) + delta;
        if (m > 12) {
            m = 1;
            y++;
        }
        if (m < 1) {
            m = 12;
            y--;
        }
        const newMonth = `${y}-${String(m).padStart(2, '0')}-01`;
        router.push(`/admin?month=${newMonth}`);
    };

    const isCurrentMonth = () => reportMonth === currentMonth;

    const closeAuditModal = () => {
        setEditingReport(null);
        setShowRejectForm(false);
        setModalError(null);
    };

    useEffect(() => {
        if (!editingReport && !showImportModal) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (editingReport) closeAuditModal();
                if (showImportModal) setShowImportModal(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [editingReport, showImportModal]);

    const townSelectOptions = useMemo<GovSelectOption[]>(() => {
        const countMap = new Map<string, number>();
        initialData.forEach((r) => {
            if (r.town) {
                countMap.set(r.town, (countMap.get(r.town) || 0) + 1);
            }
        });
        const sorted = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
        return [
            { value: '全部', label: '全部乡镇', count: initialData.length },
            ...sorted.map(([t, cnt]) => ({ value: t, label: t, count: cnt })),
        ];
    }, [initialData]);

    useEffect(() => {
        setPage(1);
    }, [reportMonth]);

    const filtered = useMemo(() => {
        const keyword = searchTerm.trim();
        return initialData
            .filter((r) => {
                if (selectedTown !== '全部' && r.town !== selectedTown) return false;
                if (!keyword) return true;
                return (
                    r.name.includes(keyword) ||
                    (r.town && r.town.includes(keyword)) ||
                    (keyword === '预警' && r.hasWarning) ||
                    (keyword === '待审' && r.status === 'SUBMITTED') ||
                    (keyword === '未报' && r.status === 'PENDING') ||
                    (keyword === '驳回' && r.status === 'REJECTED')
                );
            })
            .sort((a, b) => {
                const aOrder = STATUS_ORDER[a.status] ?? 9;
                const bOrder = STATUS_ORDER[b.status] ?? 9;
                if (aOrder !== bOrder) return aOrder - bOrder;
                if (a.hasWarning && !b.hasWarning) return -1;
                if (!a.hasWarning && b.hasWarning) return 1;
                return 0;
            });
    }, [initialData, selectedTown, searchTerm]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(page, totalPages);
    const paginatedRows = useMemo(() => {
        const start = (safePage - 1) * pageSize;
        return filtered.slice(start, start + pageSize);
    }, [filtered, safePage, pageSize]);

    const handleCopyUrgeNotice = async () => {
        const urgeList = filtered.filter((r) => r.status === 'PENDING' || r.status === 'REJECTED');
        if (urgeList.length === 0) {
            setCopyTip('当前筛选范围内企业已全部完成填报，无需催报');
            setTimeout(() => setCopyTip(null), 3500);
            return;
        }

        const grouped = new Map<string, string[]>();
        urgeList.forEach((item) => {
            const townName = item.town || '未划分乡镇';
            const label = item.status === 'REJECTED' ? `${item.name}（已驳回需重报）` : item.name;
            const arr = grouped.get(townName) || [];
            arr.push(label);
            grouped.set(townName, arr);
        });

        const lines: string[] = [
            `【天门市重点企业用工月报催报通知】`,
            `各乡镇专干、有关企业联络员：`,
            `截至目前，${displayYear}年${displayMonth}月用工监测尚有 ${urgeList.length} 家企业待完成填报（含退回修改），请及时登录直报端核实提交：`,
            '',
        ];

        Array.from(grouped.entries()).forEach(([townName, names]) => {
            lines.push(`【${townName}】（${names.length}家）：`);
            names.forEach((n, idx) => {
                lines.push(`${idx + 1}. ${n}`);
            });
            lines.push('');
        });

        const finalText = lines.join('\n').trim();
        try {
            await navigator.clipboard.writeText(finalText);
            setCopyTip(`已复制 ${urgeList.length} 家待报企业分组催报通知到剪贴板`);
        } catch {
            setCopyTip('浏览器剪贴板受限，请手动允许剪贴板权限后重试');
        }
        setTimeout(() => setCopyTip(null), 4000);
    };

    const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setImportMsg(null);
        setImportFileName(file.name);
        try {
            const buf = await file.arrayBuffer();
            const rows = await parseMonthlyReportExcel(buf);
            if (rows.length === 0) {
                setParsedRows([]);
                setImportPreview(null);
                setImportMsg({
                    type: 'error',
                    text: '未能从表格中解析到有效企业行，请核对表头或下载标准模板',
                });
                return;
            }
            setParsedRows(rows);
            const preview = await matchCompaniesForImport(rows.map((r) => r.companyName));
            setImportPreview(preview);
        } catch (err: any) {
            setImportMsg({
                type: 'error',
                text: '解析 Excel 失败：' + (err?.message || '文件格式异常'),
            });
        }
    };

    const handleConfirmImport = async () => {
        if (parsedRows.length === 0) return;
        setIsImporting(true);
        setImportMsg(null);
        try {
            const res = await importExcelReports(reportMonth, parsedRows);
            setImportMsg({
                type: 'success',
                text: `成功导入并更新 ${res.importedCount} 家企业 ${displayYear}年${displayMonth}月 报表数据`,
            });
            setParsedRows([]);
            setImportPreview(null);
            router.refresh();
            setTimeout(() => {
                setShowImportModal(false);
                setImportMsg(null);
                setImportFileName('');
            }, 1400);
        } catch (err: any) {
            setImportMsg({ type: 'error', text: err?.message || '批量导入失败' });
        } finally {
            setIsImporting(false);
        }
    };

    const metrics = useMemo(() => {
        let submitted = 0;
        let pending = 0;
        let warnings = 0;
        let rejected = 0;
        for (const r of initialData) {
            if (r.status === 'APPROVED' || r.status === 'SUBMITTED') submitted++;
            else if (r.status === 'PENDING') pending++;
            else if (r.status === 'REJECTED') rejected++;
            if (r.hasWarning && r.status === 'SUBMITTED') warnings++;
        }
        return {
            total: initialData.length,
            submitted,
            pending,
            warnings,
            rejected,
        };
    }, [initialData]);

    const completionRate = metrics.total > 0 ? ((metrics.submitted / metrics.total) * 100).toFixed(1) : '0.0';

    const handleApprove = async () => {
        if (!editingReport) return;
        setIsSaving(true);
        setModalError(null);
        const companyName = editingReport.name;
        try {
            await approveReport(
                editingReport.id,
                reportMonth,
                correctedEmployees ? parseInt(correctedEmployees, 10) : undefined,
                recruitedNew ? parseInt(recruitedNew, 10) : 0,
                resignedTotal ? parseInt(resignedTotal, 10) : 0,
                {
                    general: parseInt(shortageGeneral, 10) || 0,
                    tech: parseInt(shortageTech, 10) || 0,
                    management: parseInt(shortageMgmt, 10) || 0,
                },
                parseInt(plannedRecruitment, 10) || 0
            );
            closeAuditModal();
            setStatusBanner({
                type: 'success',
                text: `已完成「${companyName}」${displayYear}年${displayMonth}月 报表审核并入库`,
            });
            router.refresh();
        } catch (err: any) {
            setModalError('审核操作失败：' + (err?.message || '请稍后重试'));
        } finally {
            setIsSaving(false);
        }
    };

    const handleReject = async () => {
        if (!editingReport || !rejectReason.trim()) return;
        setIsSaving(true);
        setModalError(null);
        const companyName = editingReport.name;
        try {
            await rejectReport(editingReport.id, reportMonth, rejectReason);
            closeAuditModal();
            setRejectReason('');
            setStatusBanner({
                type: 'success',
                text: `已驳回退回「${companyName}」${displayYear}年${displayMonth}月 报表，企业端将收到修改提醒`,
            });
            router.refresh();
        } catch (err: any) {
            setModalError('驳回操作失败：' + (err?.message || '请稍后重试'));
        } finally {
            setIsSaving(false);
        }
    };

    const startIdx = filtered.length > 0 ? (safePage - 1) * pageSize + 1 : 0;
    const endIdx = Math.min(safePage * pageSize, filtered.length);

    return (
        <div className="space-y-5">
            {statusBanner && (
                <div
                    className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium ${
                        statusBanner.type === 'error'
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                >
                    <span className="flex items-center gap-2">
                        {statusBanner.type === 'error' ? (
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                        {statusBanner.text}
                    </span>
                    <button
                        type="button"
                        aria-label="关闭提示"
                        onClick={() => setStatusBanner(null)}
                        className="opacity-70 hover:opacity-100 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* 月份控制条 — 对齐前台 CockpitFilterBar */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-xs px-4 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 shrink-0">
                        <Calendar className="w-4 h-4 text-blue-600" />
                        监测月份
                    </span>
                    <div className="inline-flex items-center gap-1.5">
                        <button
                            type="button"
                            aria-label="查看上一月"
                            onClick={() => navigateMonth(-1)}
                            className="p-1.5 rounded-full bg-slate-50 border border-slate-200 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 text-slate-600 transition-all cursor-pointer"
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>
                        <div className="gov-num px-4 py-1.5 rounded-full bg-blue-600 text-white border border-blue-600 shadow-xs text-xs md:text-sm font-semibold">
                            {displayYear}年{displayMonth}月
                        </div>
                        <button
                            type="button"
                            aria-label="查看下一月"
                            onClick={() => navigateMonth(1)}
                            disabled={isCurrentMonth()}
                            className="p-1.5 rounded-full bg-slate-50 border border-slate-200 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 text-slate-600 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-slate-50 disabled:hover:border-slate-200 disabled:hover:text-slate-600"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap justify-between lg:justify-end">
                    <div className="text-xs text-slate-500 bg-blue-50/70 border border-blue-100 rounded-full px-3 py-1 font-medium">
                        当前视图：
                        <span className="text-blue-900 font-semibold">
                            {selectedTown === '全部' ? '所辖全部乡镇' : selectedTown}
                        </span>
                        <span className="mx-1.5 text-blue-300">|</span>
                        <span className="gov-num text-blue-700 font-bold">{metrics.total}</span> 家企业
                        <span className="mx-1.5 text-blue-300">|</span>
                        填报率 <span className="gov-num text-blue-700 font-bold">{completionRate}%</span>
                    </div>

                    {!isCurrentMonth() && (
                        <button
                            type="button"
                            onClick={() => router.push('/admin')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>回到当前月份</span>
                        </button>
                    )}
                </div>
            </div>

            {/* 4 张 KPI 卡片 — 纯白通透风格 + .gov-num */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5 flex flex-col justify-between transition-all hover:shadow-sm hover:border-slate-200/80">
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <p className="text-xs md:text-sm text-slate-500 font-medium">责任企业总数</p>
                            <p className="gov-num text-2xl md:text-3xl font-bold text-slate-900 mt-1.5">
                                {metrics.total.toLocaleString()}
                                <span className="text-xs md:text-sm font-normal text-slate-400 ml-1">家</span>
                            </p>
                        </div>
                        <div className="p-2.5 bg-blue-50 rounded-xl shrink-0">
                            <Building2 className="w-5 h-5 text-blue-600" />
                        </div>
                    </div>
                    <p className="text-xs text-slate-400 mt-3 pt-2 border-t border-slate-100">
                        覆盖本月应报重点工业企业
                    </p>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5 flex flex-col justify-between transition-all hover:shadow-sm hover:border-slate-200/80">
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <p className="text-xs md:text-sm text-slate-500 font-medium">已填报</p>
                            <p className="gov-num text-2xl md:text-3xl font-bold text-slate-900 mt-1.5">
                                {metrics.submitted.toLocaleString()}
                                <span className="text-xs md:text-sm font-normal text-slate-400 ml-1">家</span>
                            </p>
                        </div>
                        <div className="p-2.5 bg-emerald-50 rounded-xl shrink-0">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        </div>
                    </div>
                    <p className="text-xs text-slate-400 mt-3 pt-2 border-t border-slate-100">
                        含已通过与待审核企业报表
                    </p>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5 flex flex-col justify-between transition-all hover:shadow-sm hover:border-slate-200/80">
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <p className="text-xs md:text-sm text-slate-500 font-medium">未填报</p>
                            <p className="gov-num text-2xl md:text-3xl font-bold text-slate-900 mt-1.5">
                                {metrics.pending.toLocaleString()}
                                <span className="text-xs md:text-sm font-normal text-slate-400 ml-1">家</span>
                            </p>
                        </div>
                        <div className="p-2.5 bg-amber-50 rounded-xl shrink-0">
                            <Clock className="w-5 h-5 text-amber-600" />
                        </div>
                    </div>
                    <div className="mt-3 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                        {metrics.warnings > 0 || metrics.rejected > 0 ? (
                            <>
                                {metrics.warnings > 0 && (
                                    <span className="gov-num inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                        待审异常 {metrics.warnings}
                                    </span>
                                )}
                                {metrics.rejected > 0 && (
                                    <span className="gov-num inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                        已驳回 {metrics.rejected}
                                    </span>
                                )}
                            </>
                        ) : (
                            <span className="text-xs text-slate-400">暂无待审异常与驳回记录</span>
                        )}
                    </div>
                </div>

                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-4 md:p-5 flex flex-col justify-between transition-all hover:shadow-sm hover:border-slate-200/80">
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <p className="text-xs md:text-sm text-slate-500 font-medium">月度填报率</p>
                            <p className="gov-num text-2xl md:text-3xl font-bold text-blue-700 mt-1.5">
                                {completionRate}
                                <span className="text-sm md:text-base font-semibold text-blue-500 ml-0.5">%</span>
                            </p>
                        </div>
                        <div className="p-2.5 bg-blue-50 rounded-xl shrink-0">
                            <TrendingUp className="w-5 h-5 text-blue-600" />
                        </div>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-slate-100">
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-gradient-to-r from-blue-600 to-amber-500 rounded-full transition-all"
                                style={{ width: `${Math.min(100, Number(completionRate) || 0)}%` }}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* 监测名单表格 — 统一表头/悬浮/对齐/分页样式 */}
            <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                <div className="px-4 md:px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <h3 className="text-sm md:text-base font-bold text-slate-900">月度数据报送监测名单</h3>
                        {copyTip && (
                            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                                {copyTip}
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2.5 w-full lg:w-auto flex-wrap">
                        <GovSelect
                            ariaLabel="按乡镇筛选"
                            value={selectedTown}
                            onChange={(val) => {
                                setSelectedTown(val);
                                setPage(1);
                            }}
                            options={townSelectOptions}
                            highlightActive
                            searchPlaceholder="搜索乡镇…"
                            minMenuWidth={200}
                            className="w-[152px]"
                        />
                        <div className="relative flex-1 min-w-[210px] sm:w-64">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="text"
                                placeholder="搜索企业、乡镇，或输入“未报”“预警”“驳回”…"
                                className="w-full pl-9 pr-8 py-2 min-h-[40px] border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all bg-white text-slate-900 placeholder:text-slate-400"
                                value={searchTerm}
                                onChange={(e) => {
                                    setSearchTerm(e.target.value);
                                    setPage(1);
                                }}
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    aria-label="清空搜索"
                                    onClick={() => {
                                        setSearchTerm('');
                                        setPage(1);
                                    }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={handleCopyUrgeNotice}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-amber-50 border border-amber-200 text-amber-800 rounded-xl hover:bg-amber-100 text-sm font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                        >
                            <Copy className="w-4 h-4" /> 一键复制催报通知
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setShowImportModal(true);
                                setImportMsg(null);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] bg-blue-600 border border-blue-600 text-white rounded-xl hover:bg-blue-700 text-sm font-semibold transition-colors shrink-0 whitespace-nowrap shadow-xs cursor-pointer"
                        >
                            <Upload className="w-4 h-4" /> Excel 月报导入
                        </button>
                    </div>
                </div>

                <div className="overflow-x-auto max-h-[600px]">
                    <table className="w-full min-w-[780px] text-sm border-collapse whitespace-nowrap">
                        <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                            <tr>
                                <th className="px-5 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50 w-1/3">
                                    企业名称
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    所属乡镇
                                </th>
                                <th className="px-4 py-3.5 text-right text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    本月人数
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    填报进度 / 状态
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    最后更新
                                </th>
                                <th className="px-4 py-3.5 text-center text-xs md:text-sm font-semibold text-slate-700 bg-slate-50 w-28">
                                    操作
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {paginatedRows.map((r) => (
                                <tr
                                    key={r.id}
                                    className={`transition-colors ${
                                        r.hasWarning && r.status === 'SUBMITTED'
                                            ? 'bg-rose-50/35 hover:bg-rose-50/65'
                                            : r.status === 'REJECTED'
                                              ? 'bg-amber-50/30 hover:bg-amber-50/60'
                                              : 'hover:bg-blue-50/40'
                                    }`}
                                >
                                    <td className="px-5 py-3.5 font-semibold text-slate-900">{r.name}</td>
                                    <td className="px-4 py-3.5 text-slate-700">{r.town || '—'}</td>
                                    <td className="gov-num px-4 py-3.5 text-right font-semibold text-slate-900">
                                        {r.currentEmployees > 0 ? r.currentEmployees.toLocaleString() : '—'}
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            {r.status === 'APPROVED' ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    <CheckCircle2 className="w-3.5 h-3.5" /> 已通过
                                                </span>
                                            ) : r.status === 'SUBMITTED' ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                                    <Clock className="w-3.5 h-3.5" /> 待人工审核
                                                </span>
                                            ) : r.status === 'REJECTED' ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                                    <XCircle className="w-3.5 h-3.5" /> 已驳回
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                                    待处理
                                                </span>
                                            )}

                                            {r.hasWarning && r.status === 'SUBMITTED' && (
                                                <span
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-100 text-rose-700 border border-rose-200"
                                                    title={r.warningDetails}
                                                >
                                                    <AlertTriangle className="w-3 h-3" /> 异动过大
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td
                                        className="gov-num px-4 py-3.5 text-slate-500 text-xs"
                                        suppressHydrationWarning
                                    >
                                        {formatUpdatedAt(r.updatedAt)}
                                    </td>
                                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                                        {parseInt(yearStr, 10) >= 2026 &&
                                        (r.status === 'SUBMITTED' ||
                                            r.status === 'APPROVED' ||
                                            r.status === 'REJECTED') ? (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setEditingReport(r);
                                                    setModalError(null);
                                                    setRecruitedNew(r.recruitedNew?.toString() || '0');
                                                    setResignedTotal(r.resignedTotal?.toString() || '0');
                                                    setShortageGeneral(
                                                        r.shortageDetail?.general?.toString() || '0'
                                                    );
                                                    setShortageTech(
                                                        r.shortageDetail?.tech?.toString() || '0'
                                                    );
                                                    setShortageMgmt(
                                                        r.shortageDetail?.management?.toString() || '0'
                                                    );
                                                    setPlannedRecruitment(
                                                        r.plannedRecruitment?.toString() || '0'
                                                    );
                                                    setCorrectedEmployees(r.currentEmployees.toString());
                                                    setShowRejectForm(false);
                                                    setRejectReason('');
                                                }}
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
                                            >
                                                <Edit2 className="w-3.5 h-3.5 shrink-0" />
                                                {r.status === 'APPROVED'
                                                    ? '修正'
                                                    : r.status === 'REJECTED'
                                                      ? '重审'
                                                      : '去审核'}
                                            </button>
                                        ) : (
                                            <span className="text-xs text-slate-300">—</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                            {filtered.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="px-6 py-14 text-center text-slate-400 text-sm">
                                        当前筛选条件下暂无匹配企业记录
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Unified Pagination Footer */}
                <div className="px-4 md:px-5 py-3 bg-slate-50/90 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs md:text-sm text-slate-600">
                    <div className="flex items-center gap-3 flex-wrap">
                        <span>
                            共匹配 <strong className="gov-num text-slate-900">{filtered.length}</strong> 家企业
                            {filtered.length > 0 && (
                                <span>
                                    ，当前显示第{' '}
                                    <strong className="gov-num text-slate-800">
                                        {startIdx}–{endIdx}
                                    </strong>{' '}
                                    条
                                </span>
                            )}
                        </span>
                        <GovSelect
                            ariaLabel="每页条数"
                            value={String(pageSize)}
                            onChange={(val) => {
                                setPageSize(Number(val) || 20);
                                setPage(1);
                            }}
                            options={PAGE_SIZE_OPTIONS}
                            size="sm"
                            searchable={false}
                            minMenuWidth={132}
                            className="w-[132px]"
                        />
                    </div>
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
                </div>
            </div>

            {/* 人工审核与校准 Modal — 统一皇家蓝 + 琥珀金顶栏 */}
            {editingReport && (
                <div
                    className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in"
                    onClick={closeAuditModal}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="人工审核与数据校准"
                        className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] zoom-in-95"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="bg-blue-900 text-white px-6 py-4 border-b-4 border-amber-500 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="p-2 rounded-lg bg-white/10 text-amber-400 shrink-0">
                                    <Edit2 className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-base md:text-lg font-bold truncate">
                                        人工审核与数据校准
                                    </h3>
                                    <p className="text-xs text-blue-200 truncate">
                                        {editingReport.name} · {displayYear}年{displayMonth}月
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                aria-label="关闭弹窗"
                                onClick={closeAuditModal}
                                className="p-1.5 rounded-full hover:bg-white/10 text-blue-200 hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-5 overflow-y-auto flex-1">
                            {modalError && (
                                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                    <span>{modalError}</span>
                                </div>
                            )}

                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                                <div className="text-xs font-medium text-slate-500 mb-1">目标企业</div>
                                <p className="text-base font-bold text-slate-900">{editingReport.name}</p>

                                {editingReport.hasWarning && (
                                    <div className="mt-3 p-3 bg-rose-50 rounded-lg border border-rose-200 flex gap-2 items-start">
                                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-sm font-bold text-rose-800">触发波动预警</p>
                                            <p className="text-xs text-rose-700 mt-0.5 leading-relaxed">
                                                {editingReport.warningDetails}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Reference Number */}
                            <div className="flex items-center gap-2 text-sm bg-blue-50/70 px-3.5 py-2.5 rounded-xl border border-blue-100">
                                <BarChart2 className="w-4 h-4 text-blue-600 shrink-0" />
                                <span className="text-slate-600 font-medium">参考数据：</span>
                                <span className="text-slate-700">
                                    上月末在职{' '}
                                    <span className="gov-num font-bold text-blue-700">
                                        {(editingReport.prevEmployees || 0).toLocaleString()}
                                    </span>{' '}
                                    人
                                </span>
                            </div>

                            {/* Reject Form (toggleable) */}
                            {showRejectForm ? (
                                <div className="space-y-3 p-4 bg-rose-50/80 rounded-xl border border-rose-200">
                                    <h4 className="text-sm font-bold text-rose-800 flex items-center gap-2">
                                        <XCircle className="w-4 h-4" /> 驳回此月度报表
                                    </h4>
                                    <textarea
                                        value={rejectReason}
                                        onChange={(e) => setRejectReason(e.target.value)}
                                        placeholder="请输入驳回原因，企业登录直报端后将看到此整改说明…"
                                        rows={3}
                                        className="w-full px-3.5 py-2.5 border border-rose-300 rounded-xl focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none text-sm bg-white resize-none text-slate-900"
                                    />
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={handleReject}
                                            disabled={isSaving || !rejectReason.trim()}
                                            className="flex-1 py-2 bg-rose-600 text-white rounded-xl hover:bg-rose-700 font-semibold disabled:opacity-50 transition-colors text-sm cursor-pointer"
                                        >
                                            {isSaving ? '驳回中…' : '确认驳回'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setShowRejectForm(false);
                                                setModalError(null);
                                            }}
                                            className="px-4 py-2 text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 font-medium text-sm cursor-pointer"
                                        >
                                            取消
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    {/* Core Audit Metrics */}
                                    <div className="space-y-4">
                                        <h4 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                                            人员流动核实表
                                        </h4>

                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                                                    本月新招入职
                                                </label>
                                                <div className="relative">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={recruitedNew}
                                                        onChange={(e) => {
                                                            setRecruitedNew(e.target.value);
                                                            const base = editingReport.prevEmployees || 0;
                                                            const currentNew = parseInt(
                                                                e.target.value || '0',
                                                                10
                                                            );
                                                            const currentResigned = parseInt(
                                                                resignedTotal || '0',
                                                                10
                                                            );
                                                            setCorrectedEmployees(
                                                                Math.max(
                                                                    0,
                                                                    base + currentNew - currentResigned
                                                                ).toString()
                                                            );
                                                        }}
                                                        className="gov-num w-full px-3.5 py-2 pr-8 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all text-sm font-semibold text-slate-900"
                                                    />
                                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
                                                        人
                                                    </span>
                                                </div>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                                                    本月离职流失
                                                </label>
                                                <div className="relative">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={resignedTotal}
                                                        onChange={(e) => {
                                                            setResignedTotal(e.target.value);
                                                            const base = editingReport.prevEmployees || 0;
                                                            const currentNew = parseInt(
                                                                recruitedNew || '0',
                                                                10
                                                            );
                                                            const currentResigned = parseInt(
                                                                e.target.value || '0',
                                                                10
                                                            );
                                                            setCorrectedEmployees(
                                                                Math.max(
                                                                    0,
                                                                    base + currentNew - currentResigned
                                                                ).toString()
                                                            );
                                                        }}
                                                        className="gov-num w-full px-3.5 py-2 pr-8 border border-rose-200 rounded-xl bg-rose-50/20 focus:bg-white focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none transition-all text-sm font-semibold text-slate-900"
                                                    />
                                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
                                                        人
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="bg-slate-50 px-4 py-3 rounded-xl border border-slate-200 flex justify-between items-center">
                                            <div>
                                                <span className="block text-xs font-bold text-slate-700">
                                                    本月末在职总数
                                                </span>
                                                <span className="block text-[11px] text-slate-400 mt-0.5">
                                                    依据上月基数与本月流向自动推算
                                                </span>
                                            </div>
                                            <div className="gov-num text-2xl font-bold text-blue-700">
                                                {Number(correctedEmployees || 0).toLocaleString()}
                                                <span className="text-xs font-normal text-slate-500 ml-1">
                                                    人
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Service Needs */}
                                    <div className="space-y-4 pt-4 border-t border-slate-100">
                                        <h4 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2 flex justify-between items-center">
                                            <span>企业服务诉求核实</span>
                                            <span className="gov-num text-xs font-semibold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                                                缺编总计：
                                                {(parseInt(shortageGeneral, 10) || 0) +
                                                    (parseInt(shortageTech, 10) || 0) +
                                                    (parseInt(shortageMgmt, 10) || 0)}{' '}
                                                人
                                            </span>
                                        </h4>

                                        <div className="grid grid-cols-3 gap-3">
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-600 mb-1">
                                                    缺普工
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={shortageGeneral}
                                                    onChange={(e) => setShortageGeneral(e.target.value)}
                                                    className="gov-num w-full px-3 py-2 border border-amber-200 rounded-xl bg-amber-50/20 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none text-sm font-semibold text-slate-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-600 mb-1">
                                                    缺技工
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={shortageTech}
                                                    onChange={(e) => setShortageTech(e.target.value)}
                                                    className="gov-num w-full px-3 py-2 border border-amber-200 rounded-xl bg-amber-50/20 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none text-sm font-semibold text-slate-900"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-600 mb-1">
                                                    缺管理/销售
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={shortageMgmt}
                                                    onChange={(e) => setShortageMgmt(e.target.value)}
                                                    className="gov-num w-full px-3 py-2 border border-amber-200 rounded-xl bg-amber-50/20 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none text-sm font-semibold text-slate-900"
                                                />
                                            </div>
                                        </div>

                                        <div>
                                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                                                <Target className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                <span>计划/急需招聘人数</span>
                                            </label>
                                            <div className="relative w-1/2">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={plannedRecruitment}
                                                    onChange={(e) => setPlannedRecruitment(e.target.value)}
                                                    className="gov-num w-full px-3.5 py-2 pr-8 border border-amber-300 rounded-xl bg-amber-50/30 focus:bg-white focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 outline-none font-bold text-amber-800 text-sm"
                                                />
                                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-amber-600 text-xs">
                                                    人
                                                </span>
                                            </div>
                                        </div>

                                        <div className="flex items-start gap-2 text-xs text-slate-600 leading-relaxed bg-blue-50/60 p-3 rounded-xl border border-blue-100">
                                            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                                            <span>
                                                缺工结构将自动求和计入全市用工监测大盘。确认审核通过后，当前校准数值将作为权威归档值生效。
                                            </span>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="px-6 py-4 bg-slate-50 flex justify-between items-center border-t border-slate-100 shrink-0">
                            {!showRejectForm && editingReport.status === 'SUBMITTED' ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowRejectForm(true);
                                        setModalError(null);
                                    }}
                                    className="px-3.5 py-2 text-rose-700 hover:text-rose-800 border border-rose-200 bg-rose-50 hover:bg-rose-100 rounded-xl font-semibold transition-colors text-sm inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                    <XCircle className="w-4 h-4" /> 驳回退回
                                </button>
                            ) : (
                                <div />
                            )}
                            <div className="flex gap-2.5 ml-auto">
                                <button
                                    type="button"
                                    onClick={closeAuditModal}
                                    className="px-4 py-2 text-slate-600 hover:text-slate-900 font-medium text-sm transition-colors cursor-pointer"
                                >
                                    取消
                                </button>
                                {!showRejectForm && (
                                    <button
                                        type="button"
                                        onClick={handleApprove}
                                        disabled={isSaving}
                                        className="px-5 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 font-semibold disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 shadow-xs text-sm cursor-pointer"
                                    >
                                        <CheckCircle2 className="w-4 h-4" />
                                        {isSaving ? '处理中…' : '审核通过并入库'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Excel 月报批量导入 Modal — 统一皇家蓝 + 琥珀金顶栏 */}
            {showImportModal && (
                <div
                    className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in"
                    onClick={() => setShowImportModal(false)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Excel 月报批量导入"
                        className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] zoom-in-95"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="bg-blue-900 text-white px-6 py-4 border-b-4 border-amber-500 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="p-2 rounded-lg bg-white/10 text-amber-400 shrink-0">
                                    <FileSpreadsheet className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-base md:text-lg font-bold">Excel 月报批量导入</h3>
                                    <p className="text-xs text-blue-200 truncate">
                                        目标归档月份：
                                        <span className="gov-num font-bold text-white">
                                            {displayYear}年{displayMonth}月
                                        </span>
                                        （自动匹配并批量覆盖入库）
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                aria-label="关闭弹窗"
                                onClick={() => setShowImportModal(false)}
                                className="p-1.5 rounded-full hover:bg-white/10 text-blue-200 hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4 overflow-y-auto flex-1">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-blue-50/70 border border-blue-100 rounded-xl p-4">
                                <div className="text-xs text-slate-600 leading-relaxed">
                                    支持标准 Excel 导入模板及天门市重点工业企业月度用工详表，导入后状态默认标记为「已通过」并记录审计日志。
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        void downloadExcelTemplate();
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 text-xs font-semibold shrink-0 cursor-pointer"
                                >
                                    下载标准模板 (.xlsx)
                                </button>
                            </div>

                            <label className="block border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-xl p-6 text-center cursor-pointer transition-colors bg-slate-50/60">
                                <Upload className="w-8 h-8 text-blue-600 mx-auto mb-2" />
                                <p className="text-sm font-semibold text-slate-800">
                                    {importFileName
                                        ? `已选择文件：${importFileName}`
                                        : '点击选择本地 .xlsx / .xls 月报表格'}
                                </p>
                                <p className="text-xs text-slate-400 mt-1">
                                    系统将在浏览器内先行解析校验企业名单，确认后再写入数据库
                                </p>
                                <input
                                    type="file"
                                    accept=".xlsx,.xls"
                                    onChange={handleExcelFileSelect}
                                    className="hidden"
                                />
                            </label>

                            {importPreview && (
                                <div className="space-y-3">
                                    <div className="grid grid-cols-3 gap-3 text-center">
                                        <div className="bg-slate-50 border border-slate-100 rounded-xl p-3">
                                            <div className="text-xs text-slate-500">解析有效行</div>
                                            <div className="gov-num text-xl font-bold text-slate-900 mt-0.5">
                                                {parsedRows.length}
                                            </div>
                                        </div>
                                        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3">
                                            <div className="text-xs text-emerald-700">匹配成功企业</div>
                                            <div className="gov-num text-xl font-bold text-emerald-700 mt-0.5">
                                                {importPreview.matchedCount}
                                            </div>
                                        </div>
                                        <div className="bg-amber-50 border border-amber-100 rounded-xl p-3">
                                            <div className="text-xs text-amber-700">未匹配跳过</div>
                                            <div className="gov-num text-xl font-bold text-amber-700 mt-0.5">
                                                {importPreview.unmatchedNames.length}
                                            </div>
                                        </div>
                                    </div>

                                    {importPreview.unmatchedNames.length > 0 && (
                                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
                                            <p className="font-semibold mb-1">
                                                以下企业名称未在当前账号权限库中匹配到（导入时将自动跳过）：
                                            </p>
                                            <p className="text-amber-800 leading-relaxed">
                                                {importPreview.unmatchedNames.slice(0, 12).join('、')}
                                                {importPreview.unmatchedNames.length > 12
                                                    ? ` 等共 ${importPreview.unmatchedNames.length} 家`
                                                    : ''}
                                            </p>
                                        </div>
                                    )}

                                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                                            解析数据预览（前 5 条）
                                        </div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-xs text-left whitespace-nowrap border-collapse">
                                                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                                                    <tr>
                                                        <th className="px-3.5 py-2 font-semibold">企业名称</th>
                                                        <th className="px-3.5 py-2 text-right font-semibold">在岗</th>
                                                        <th className="px-3.5 py-2 text-right font-semibold">新招</th>
                                                        <th className="px-3.5 py-2 text-right font-semibold">流失</th>
                                                        <th className="px-3.5 py-2 text-right font-semibold">计划招募</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {parsedRows.slice(0, 5).map((r, i) => (
                                                        <tr key={i} className="hover:bg-blue-50/40">
                                                            <td className="px-3.5 py-2 font-medium text-slate-800">
                                                                {r.companyName}
                                                            </td>
                                                            <td className="gov-num px-3.5 py-2 text-right text-slate-900 font-semibold">
                                                                {r.employeesTotal}
                                                            </td>
                                                            <td className="gov-num px-3.5 py-2 text-right text-emerald-600 font-semibold">
                                                                {r.recruitedNew}
                                                            </td>
                                                            <td className="gov-num px-3.5 py-2 text-right text-rose-600 font-semibold">
                                                                {r.resignedTotal}
                                                            </td>
                                                            <td className="gov-num px-3.5 py-2 text-right text-amber-700 font-semibold">
                                                                {r.plannedRecruitment}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {importMsg && (
                                <div
                                    className={`p-3 rounded-xl text-sm font-medium ${
                                        importMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}
                                >
                                    {importMsg.text}
                                </div>
                            )}
                        </div>

                        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3 shrink-0">
                            <button
                                type="button"
                                onClick={() => setShowImportModal(false)}
                                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                disabled={isImporting || !importPreview || importPreview.matchedCount === 0}
                                onClick={handleConfirmImport}
                                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer shadow-xs"
                            >
                                {isImporting
                                    ? '正在写入数据库…'
                                    : `确认导入 (${importPreview?.matchedCount || 0} 家)`}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

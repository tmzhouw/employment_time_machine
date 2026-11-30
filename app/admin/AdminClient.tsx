'use client';

import { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
    CheckCircle2,
    Clock,
    Building2,
    Search,
    Download,
    AlertTriangle,
    Edit2,
    ChevronLeft,
    ChevronRight,
    XCircle,
    Copy,
    Upload,
    FileSpreadsheet,
    X,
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
    if (!val) return '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '-';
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

    const [editingReport, setEditingReport] = useState<any>(null);
    const [correctedEmployees, setCorrectedEmployees] = useState<string>('');
    const [recruitedNew, setRecruitedNew] = useState<string>('');
    const [resignedTotal, setResignedTotal] = useState<string>('');
    const [shortageGeneral, setShortageGeneral] = useState<string>('');
    const [shortageTech, setShortageTech] = useState<string>('');
    const [shortageMgmt, setShortageMgmt] = useState<string>('');
    const [plannedRecruitment, setPlannedRecruitment] = useState<string>('');
    const [isSaving, setIsSaving] = useState(false);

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
        if (m > 12) { m = 1; y++; }
        if (m < 1) { m = 12; y--; }
        const newMonth = `${y}-${String(m).padStart(2, '0')}-01`;
        router.push(`/admin?month=${newMonth}`);
    };

    const isCurrentMonth = () => reportMonth === currentMonth;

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
            lines.push(`📍 ${townName}（${names.length}家）：`);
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
                setImportMsg({ type: 'error', text: '未能从表格中解析到有效企业行，请核对表头或下载标准模板' });
                return;
            }
            setParsedRows(rows);
            const preview = await matchCompaniesForImport(rows.map((r) => r.companyName));
            setImportPreview(preview);
        } catch (err: any) {
            setImportMsg({ type: 'error', text: '解析 Excel 失败: ' + (err?.message || '文件格式异常') });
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
                text: `成功导入并更新 ${res.importedCount} 家企业 ${displayYear}年${displayMonth}月 报表数据！`,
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
    const completionRate = metrics.total > 0 ? ((metrics.submitted / metrics.total) * 100).toFixed(1) : 0;

    const handleApprove = async () => {
        if (!editingReport) return;
        setIsSaving(true);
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
                    management: parseInt(shortageMgmt, 10) || 0
                },
                parseInt(plannedRecruitment, 10) || 0
            );
            setEditingReport(null);
            router.refresh();
        } catch (err: any) {
            alert('操作失败: ' + err.message);
        } finally {
            setIsSaving(false);
        }
    };

    const handleReject = async () => {
        if (!editingReport || !rejectReason.trim()) return;
        setIsSaving(true);
        try {
            await rejectReport(editingReport.id, reportMonth, rejectReason);
            setEditingReport(null);
            setShowRejectForm(false);
            setRejectReason('');
            router.refresh();
        } catch (err: any) {
            alert('驳回失败: ' + err.message);
        } finally {
            setIsSaving(false);
        }
    };

    // CSV Export
    const handleExport = () => {
        const headers = ['企业名称', '所属乡镇', '上月在职', '本月新招', '本月离职', '本月在职', '缺普工', '缺技工', '缺管理', '缺编合计', '计划招聘', '状态'];
        const escapeCell = (v: any) => {
            const s = String(v);
            if (s.includes(',') || s.includes('"') || s.includes('\n')) {
                return `"${s.replace(/"/g, '""')}"`;
            }
            return s;
        };
        const rows = filtered.map(r => [
            r.name,
            r.town || '',
            r.prevEmployees || 0,
            r.recruitedNew || 0,
            r.resignedTotal || 0,
            r.currentEmployees || 0,
            r.shortageDetail?.general || 0,
            r.shortageDetail?.tech || 0,
            r.shortageDetail?.management || 0,
            (r.shortageDetail?.general || 0) + (r.shortageDetail?.tech || 0) + (r.shortageDetail?.management || 0),
            r.plannedRecruitment || 0,
            r.status === 'APPROVED' ? '已通过' : r.status === 'SUBMITTED' ? '待审核' : r.status === 'REJECTED' ? '已驳回' : '未填报'
        ]);

        const BOM = '\uFEFF';
        const csvContent = BOM + [headers.map(escapeCell).join(','), ...rows.map(row => row.map(escapeCell).join(','))].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `yonggong_${displayYear}_${displayMonth}.csv`);
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 100);
    };

    return (
        <div className="space-y-6">
            {/* Month Picker */}
            <div className="flex items-center gap-3">
                <button
                    onClick={() => navigateMonth(-1)}
                    className="p-2 rounded-lg bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 shadow-sm transition-colors"
                >
                    <ChevronLeft className="w-5 h-5" />
                </button>
                <div className="px-5 py-2 bg-white rounded-lg border border-gray-200 shadow-sm font-bold text-gray-800 text-lg tabular-nums">
                    {displayYear}年{displayMonth}月
                </div>
                <button
                    onClick={() => navigateMonth(1)}
                    disabled={isCurrentMonth()}
                    className="p-2 rounded-lg bg-white border border-gray-200 hover:bg-gray-50 text-gray-600 shadow-sm transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                >
                    <ChevronRight className="w-5 h-5" />
                </button>
                {!isCurrentMonth() && (
                    <button
                        onClick={() => router.push('/admin')}
                        className="text-xs text-blue-600 hover:text-blue-800 font-semibold ml-2 underline underline-offset-2"
                    >
                        回到当前月份
                    </button>
                )}
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-5">
                    <div className="text-sm font-medium text-slate-500 mb-1 flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-blue-600" /> 责任企业总数
                    </div>
                    <div className="gov-num text-3xl font-bold text-slate-900">{metrics.total}</div>
                </div>
                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-5">
                    <div className="text-sm font-medium text-emerald-600 mb-1 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4" /> 已填报
                    </div>
                    <div className="gov-num text-3xl font-bold text-emerald-600">{metrics.submitted}</div>
                </div>
                <div className="bg-white rounded-xl shadow-xs border border-slate-100 p-5 flex flex-col justify-between">
                    <div>
                        <div className="text-sm font-medium text-amber-600 mb-1 flex items-center gap-2">
                            <Clock className="w-4 h-4" /> 未填报
                        </div>
                        <div className="gov-num text-3xl font-bold text-amber-600">{metrics.pending}</div>
                    </div>
                    {(metrics.warnings > 0 || metrics.rejected > 0) && (
                        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                            {metrics.warnings > 0 && (
                                <span className="gov-num inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-600 border border-rose-100">
                                    待审异常 {metrics.warnings}
                                </span>
                            )}
                            {metrics.rejected > 0 && (
                                <span className="gov-num inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-100">
                                    已驳回 {metrics.rejected}
                                </span>
                            )}
                        </div>
                    )}
                </div>
                <div className="bg-gradient-to-br from-blue-600 to-blue-700 rounded-xl shadow-sm p-5 text-white flex flex-col justify-between">
                    <div className="text-sm font-medium text-blue-100 mb-1">
                        月度填报率
                    </div>
                    <div>
                        <div className="gov-num text-3xl font-bold text-white">{completionRate}%</div>
                        <div className="w-full h-1.5 bg-white/20 rounded-full mt-2 overflow-hidden">
                            <div
                                className="h-full bg-amber-400 rounded-full transition-all"
                                style={{ width: `${Math.min(100, Number(completionRate) || 0)}%` }}
                            />
                        </div>
                    </div>
                </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-xl shadow-xs border border-slate-200/90 overflow-hidden mt-6">
                <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row justify-between items-start lg:items-center bg-slate-50/80 gap-3">
                    <div className="flex items-center gap-3 flex-wrap">
                        <h3 className="font-bold text-slate-900">月度数据报送监测名单</h3>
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
                        <div className="relative flex-1 min-w-[200px] sm:w-64">
                            <input
                                type="text"
                                placeholder="搜索企业、乡镇，或输入“未报”“预警”“驳回”…"
                                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-shadow bg-white"
                                value={searchTerm}
                                onChange={(e) => {
                                    setSearchTerm(e.target.value);
                                    setPage(1);
                                }}
                            />
                            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                        </div>
                        <button
                            type="button"
                            onClick={handleCopyUrgeNotice}
                            className="flex items-center gap-1.5 px-3 py-2 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg hover:bg-amber-100 text-sm font-semibold transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                        >
                            <Copy className="w-4 h-4" /> 一键复制催报通知
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setShowImportModal(true);
                                setImportMsg(null);
                            }}
                            className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 border border-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-semibold transition-colors shrink-0 whitespace-nowrap shadow-xs cursor-pointer"
                        >
                            <Upload className="w-4 h-4" /> Excel 月报导入
                        </button>
                        <button
                            type="button"
                            onClick={handleExport}
                            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 text-sm font-medium transition-colors shrink-0 whitespace-nowrap shadow-xs cursor-pointer"
                        >
                            <Download className="w-4 h-4" /> 导出本页
                        </button>
                    </div>
                </div>
                <div className="overflow-x-auto max-h-[600px]">
                    <table className="w-full text-left text-sm whitespace-nowrap">
                        <thead className="bg-slate-50/80 sticky top-0 z-10 shadow-sm backdrop-blur">
                            <tr>
                                <th className="px-6 py-3 font-medium text-slate-500 w-1/3">企业名称</th>
                                <th className="px-6 py-3 font-medium text-slate-500">所属乡镇</th>
                                <th className="px-6 py-3 font-medium text-slate-500">本月人数</th>
                                <th className="px-6 py-3 font-medium text-slate-500">填报进度 / 状态</th>
                                <th className="px-6 py-3 font-medium text-slate-500">最后更新</th>
                                <th className="px-6 py-3 font-medium text-slate-500 w-24">操作</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                            {paginatedRows.map((r) => (
                                <tr key={r.id} className={`transition-colors ${r.hasWarning && r.status === 'SUBMITTED' ? 'bg-red-50/30 hover:bg-red-50/60' : r.status === 'REJECTED' ? 'bg-orange-50/30 hover:bg-orange-50/60' : 'hover:bg-slate-50'}`}>
                                    <td className="px-6 py-4 font-medium text-gray-900">{r.name}</td>
                                    <td className="px-6 py-4 text-gray-600">{r.town || '无'}</td>
                                    <td className="px-6 py-4 font-mono text-gray-700">
                                        {r.currentEmployees > 0 ? r.currentEmployees : '-'}
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="flex flex-col gap-2 items-start">
                                            {r.status === 'APPROVED' ? (
                                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-green-50 text-green-700 border border-green-200">
                                                    <CheckCircle2 className="w-3.5 h-3.5" /> 已通过
                                                </div>
                                            ) : r.status === 'SUBMITTED' ? (
                                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                                                    <Clock className="w-3.5 h-3.5" /> 待人工审核
                                                </div>
                                            ) : r.status === 'REJECTED' ? (
                                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-red-50 text-red-700 border border-red-200">
                                                    <XCircle className="w-3.5 h-3.5" /> 已驳回
                                                </div>
                                            ) : (
                                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200">
                                                    待处理
                                                </div>
                                            )}

                                            {r.hasWarning && r.status === 'SUBMITTED' && (
                                                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-red-100 text-red-700 border border-red-200" title={r.warningDetails}>
                                                    <AlertTriangle className="w-3 h-3" /> 异动过大
                                                </div>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-6 py-4 text-gray-500 text-xs" suppressHydrationWarning>
                                        {formatUpdatedAt(r.updatedAt)}
                                    </td>
                                    <td className="px-6 py-4">
                                        {parseInt(yearStr) >= 2026 && (r.status === 'SUBMITTED' || r.status === 'APPROVED' || r.status === 'REJECTED') && (
                                            <button
                                                onClick={() => {
                                                    setEditingReport(r);
                                                    setRecruitedNew(r.recruitedNew?.toString() || '0');
                                                    setResignedTotal(r.resignedTotal?.toString() || '0');
                                                    setShortageGeneral(r.shortageDetail?.general?.toString() || '0');
                                                    setShortageTech(r.shortageDetail?.tech?.toString() || '0');
                                                    setShortageMgmt(r.shortageDetail?.management?.toString() || '0');
                                                    setPlannedRecruitment(r.plannedRecruitment?.toString() || '0');
                                                    setCorrectedEmployees(r.currentEmployees.toString());
                                                    setShowRejectForm(false);
                                                    setRejectReason('');
                                                }}
                                                className="text-blue-600 hover:text-blue-800 flex items-center gap-1 text-sm font-medium p-1.5 hover:bg-blue-50 rounded-md transition-colors border border-transparent hover:border-blue-100 cursor-pointer"
                                            >
                                                <Edit2 className="w-4 h-4" /> {r.status === 'APPROVED' ? '修正' : r.status === 'REJECTED' ? '重审' : '去审核'}
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                            {filtered.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="px-6 py-12 text-center text-gray-500">
                                        无法找到匹配的企业记录
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {filtered.length > 0 && (
                    <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
                        <div className="flex items-center gap-3 flex-wrap">
                            <span>
                                共 <span className="font-bold text-slate-900">{filtered.length}</span> 家企业，当前显示第{' '}
                                <span className="font-semibold text-slate-800">
                                    {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)}
                                </span>{' '}
                                条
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
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium"
                            >
                                <ChevronLeft className="w-3.5 h-3.5" /> 上一页
                            </button>
                            <span className="px-2.5 py-1 font-semibold text-slate-700 tabular-nums">
                                {safePage} / {totalPages}
                            </span>
                            <button
                                type="button"
                                disabled={safePage >= totalPages}
                                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium"
                            >
                                下一页 <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Audit & Edit Modal */}
            {editingReport && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl w-full max-w-md shadow-xl overflow-hidden animate-in fade-in zoom-in duration-200 max-h-[90vh] overflow-y-auto">
                        <div className="px-6 py-5 border-b border-gray-100 flex justify-between items-center bg-slate-50/50 sticky top-0 z-10">
                            <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                <Edit2 className="w-5 h-5 text-blue-600" />人工审核与校准
                            </h3>
                            <button onClick={() => { setEditingReport(null); setShowRejectForm(false); }} className="text-gray-400 hover:text-gray-600 transition-colors text-xl">×</button>
                        </div>
                        <div className="p-6 space-y-5">
                            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                                <h4 className="text-sm font-medium text-gray-500 mb-1">目标企业</h4>
                                <p className="text-base font-bold text-gray-900">{editingReport.name}</p>

                                {editingReport.hasWarning && (
                                    <div className="mt-3 p-3 bg-red-50 rounded-lg border border-red-100 flex gap-2 items-start">
                                        <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="text-sm font-bold text-red-800">触发波动预警</p>
                                            <p className="text-xs text-red-600 mt-0.5 leading-relaxed">{editingReport.warningDetails}</p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Reference Number */}
                            <div className="flex items-center gap-2 text-sm bg-blue-50/60 p-3 rounded-lg border border-blue-100">
                                <span className="text-gray-500">📊 参考数据：</span>
                                <span className="font-medium text-gray-700">
                                    上月末在职 <span className="font-bold text-blue-700">{editingReport.prevEmployees || 0}</span> 人
                                </span>
                            </div>

                            {/* Reject Form (toggleable) */}
                            {showRejectForm ? (
                                <div className="space-y-3 p-4 bg-red-50 rounded-xl border border-red-200">
                                    <h4 className="text-sm font-bold text-red-800 flex items-center gap-2">
                                        <XCircle className="w-4 h-4" /> 驳回此报告
                                    </h4>
                                    <textarea
                                        value={rejectReason}
                                        onChange={e => setRejectReason(e.target.value)}
                                        placeholder="请输入驳回原因，企业将看到此消息..."
                                        rows={3}
                                        className="w-full px-3 py-2 border border-red-300 rounded-lg focus:ring-2 focus:ring-red-500/20 focus:border-red-500 outline-none text-sm bg-white resize-none"
                                    />
                                    <div className="flex gap-2">
                                        <button
                                            onClick={handleReject}
                                            disabled={isSaving || !rejectReason.trim()}
                                            className="flex-1 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium disabled:opacity-50 transition-colors text-sm"
                                        >
                                            {isSaving ? '驳回中...' : '确认驳回'}
                                        </button>
                                        <button
                                            onClick={() => setShowRejectForm(false)}
                                            className="px-4 py-2 text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 font-medium text-sm"
                                        >
                                            取消
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    {/* Core Audit Metrics */}
                                    <div className="space-y-4 pt-2">
                                        <h4 className="text-sm font-semibold text-gray-900 border-b border-gray-100 pb-2">人员流动核实表</h4>

                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-600 mb-1">本月新招入职</label>
                                                <div className="relative">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={recruitedNew}
                                                        onChange={e => {
                                                            setRecruitedNew(e.target.value);
                                                            const base = editingReport.prevEmployees || 0;
                                                            const currentNew = parseInt(e.target.value || '0', 10);
                                                            const currentResigned = parseInt(resignedTotal || '0', 10);
                                                            setCorrectedEmployees(Math.max(0, base + currentNew - currentResigned).toString());
                                                        }}
                                                        className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all font-mono"
                                                    />
                                                    <span className="absolute right-3 top-2 text-gray-400 text-xs mt-0.5">人</span>
                                                </div>
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-600 mb-1">本月离职流失</label>
                                                <div className="relative">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={resignedTotal}
                                                        onChange={e => {
                                                            setResignedTotal(e.target.value);
                                                            const base = editingReport.prevEmployees || 0;
                                                            const currentNew = parseInt(recruitedNew || '0', 10);
                                                            const currentResigned = parseInt(e.target.value || '0', 10);
                                                            setCorrectedEmployees(Math.max(0, base + currentNew - currentResigned).toString());
                                                        }}
                                                        className="w-full px-3 py-2 border border-red-200 rounded-lg focus:ring-2 focus:ring-red-500/20 focus:border-red-500 outline-none transition-all font-mono"
                                                    />
                                                    <span className="absolute right-3 top-2 text-gray-400 text-xs mt-0.5">人</span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 flex justify-between items-center">
                                            <div>
                                                <span className="block text-xs font-bold text-gray-600">本月末在职总数</span>
                                                <span className="block text-[10px] text-gray-400">系统自动推算 (不可改)</span>
                                            </div>
                                            <div className="text-2xl font-mono font-bold text-blue-700">
                                                {correctedEmployees}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Service Needs */}
                                    <div className="space-y-4 pt-4 border-t border-gray-100">
                                        <h4 className="text-sm font-semibold text-gray-900 border-b border-gray-100 pb-2 flex justify-between items-center">
                                            <span>企业服务诉求核实</span>
                                            <span className="text-xs text-orange-600 bg-orange-50 px-2 py-0.5 rounded border border-orange-100">
                                                缺编总计: {(parseInt(shortageGeneral, 10) || 0) + (parseInt(shortageTech, 10) || 0) + (parseInt(shortageMgmt, 10) || 0)} 人
                                            </span>
                                        </h4>

                                        <div className="grid grid-cols-3 gap-3 mb-2">
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-500 mb-1">缺普工</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={shortageGeneral}
                                                    onChange={e => setShortageGeneral(e.target.value)}
                                                    className="w-full px-2 py-1.5 border border-orange-200 rounded focus:ring-1 focus:ring-orange-500 outline-none font-mono text-sm"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-500 mb-1">缺技工</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={shortageTech}
                                                    onChange={e => setShortageTech(e.target.value)}
                                                    className="w-full px-2 py-1.5 border border-orange-200 rounded focus:ring-1 focus:ring-orange-500 outline-none font-mono text-sm"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-gray-500 mb-1">缺管理/销售</label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={shortageMgmt}
                                                    onChange={e => setShortageMgmt(e.target.value)}
                                                    className="w-full px-2 py-1.5 border border-orange-200 rounded focus:ring-1 focus:ring-orange-500 outline-none font-mono text-sm"
                                                />
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-xs font-semibold text-gray-700 mb-1">🎯 计划/急需招聘人数</label>
                                            <div className="relative w-1/2">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={plannedRecruitment}
                                                    onChange={e => setPlannedRecruitment(e.target.value)}
                                                    className="w-full px-3 py-2 border-2 border-orange-200 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none font-bold text-orange-700"
                                                />
                                                <span className="absolute right-3 top-2.5 text-orange-400 text-xs mt-0.5">人</span>
                                            </div>
                                        </div>

                                        <p className="text-xs text-gray-500 leading-relaxed bg-orange-50/50 p-2 rounded border border-orange-100/50 mt-4">
                                            ℹ️ 缺工结构将自动求和计入企业用工大盘。以上修改数据后点击立卷，将作为政府服务的权威认定值。
                                        </p>
                                    </div>
                                </>
                            )}
                        </div>
                        <div className="px-6 py-4 bg-gray-50 flex justify-between items-center rounded-b-2xl border-t border-gray-100 sticky bottom-0">
                            {!showRejectForm && editingReport.status === 'SUBMITTED' && (
                                <button
                                    onClick={() => setShowRejectForm(true)}
                                    className="px-4 py-2 text-red-600 hover:text-red-800 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg font-medium transition-colors text-sm flex items-center gap-1.5"
                                >
                                    <XCircle className="w-4 h-4" /> 驳回退回
                                </button>
                            )}
                            {showRejectForm && <div />}
                            <div className="flex gap-3 ml-auto">
                                <button
                                    onClick={() => { setEditingReport(null); setShowRejectForm(false); }}
                                    className="px-4 py-2 text-gray-600 hover:text-gray-900 font-medium transition-colors"
                                >
                                    取消
                                </button>
                                {!showRejectForm && (
                                    <button
                                        onClick={handleApprove}
                                        disabled={isSaving}
                                        className="px-5 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium disabled:opacity-50 transition-colors flex items-center gap-2 shadow-sm"
                                    >
                                        <CheckCircle2 className="w-4 h-4" />
                                        {isSaving ? '处理中...' : '审核通过并入库'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Excel 月报批量导入 Modal */}
            {showImportModal && (
                <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-100 overflow-hidden">
                        <div className="bg-blue-900 text-white px-6 py-4 border-b-4 border-amber-500 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <FileSpreadsheet className="w-5 h-5 text-amber-400" />
                                <div>
                                    <h3 className="text-lg font-bold">Excel 月报批量导入</h3>
                                    <p className="text-xs text-blue-200">
                                        目标归档月份：<span className="font-bold text-white">{displayYear}年{displayMonth}月</span>（自动匹配并批量覆盖入库）
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowImportModal(false)}
                                className="p-1.5 rounded-full hover:bg-white/10 text-blue-200 hover:text-white transition-colors cursor-pointer"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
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
                                    {importFileName ? `已选择文件：${importFileName}` : '点击选择本地 .xlsx / .xls 月报表格'}
                                </p>
                                <p className="text-xs text-slate-400 mt-1">系统将在浏览器内先行解析校验企业名单，确认后再写入数据库</p>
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
                                            <div className="gov-num text-xl font-bold text-slate-900 mt-0.5">{parsedRows.length}</div>
                                        </div>
                                        <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3">
                                            <div className="text-xs text-emerald-700">匹配成功企业</div>
                                            <div className="gov-num text-xl font-bold text-emerald-700 mt-0.5">{importPreview.matchedCount}</div>
                                        </div>
                                        <div className="bg-amber-50 border border-amber-100 rounded-xl p-3">
                                            <div className="text-xs text-amber-700">未匹配跳过</div>
                                            <div className="gov-num text-xl font-bold text-amber-700 mt-0.5">{importPreview.unmatchedNames.length}</div>
                                        </div>
                                    </div>

                                    {importPreview.unmatchedNames.length > 0 && (
                                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
                                            <p className="font-semibold mb-1">以下企业名称未在当前账号权限库中匹配到（导入时将自动跳过）：</p>
                                            <p className="text-amber-800 leading-relaxed">
                                                {importPreview.unmatchedNames.slice(0, 12).join('、')}
                                                {importPreview.unmatchedNames.length > 12 ? ` 等共 ${importPreview.unmatchedNames.length} 家` : ''}
                                            </p>
                                        </div>
                                    )}

                                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                                        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                                            解析数据预览（前 5 条）
                                        </div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-xs text-left whitespace-nowrap">
                                                <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                                                    <tr>
                                                        <th className="px-3 py-2">企业名称</th>
                                                        <th className="px-3 py-2 text-right">在岗</th>
                                                        <th className="px-3 py-2 text-right">新招</th>
                                                        <th className="px-3 py-2 text-right">流失</th>
                                                        <th className="px-3 py-2 text-right">计划招募</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {parsedRows.slice(0, 5).map((r, i) => (
                                                        <tr key={i}>
                                                            <td className="px-3 py-2 font-medium text-slate-800">{r.companyName}</td>
                                                            <td className="gov-num px-3 py-2 text-right">{r.employeesTotal}</td>
                                                            <td className="gov-num px-3 py-2 text-right text-emerald-600">{r.recruitedNew}</td>
                                                            <td className="gov-num px-3 py-2 text-right text-rose-600">{r.resignedTotal}</td>
                                                            <td className="gov-num px-3 py-2 text-right text-amber-600">{r.plannedRecruitment}</td>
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
                                            ? 'bg-rose-50 text-rose-700 border border-rose-100'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                    }`}
                                >
                                    {importMsg.text}
                                </div>
                            )}
                        </div>

                        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setShowImportModal(false)}
                                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                disabled={isImporting || !importPreview || importPreview.matchedCount === 0}
                                onClick={handleConfirmImport}
                                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
                            >
                                {isImporting ? '正在写入数据库…' : `确认导入 (${importPreview?.matchedCount || 0} 家)`}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

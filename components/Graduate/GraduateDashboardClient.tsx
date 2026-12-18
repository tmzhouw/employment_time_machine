'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HeartHandshake,
  Loader2,
  LogOut,
  PhoneCall,
  PhoneMissed,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Table2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  CALL_OUTCOME_LABELS,
  isDifficultyGraduate,
  maskIdCard,
  type GraduateAnalytics,
  type GraduateRecord,
} from '@/lib/graduate-schema';
import type { GraduateStorageMode } from '@/lib/graduate-db';
import { GraduateFormalReportView } from '@/components/Graduate/GraduateFormalReportView';

interface GraduateDashboardClientProps {
  mode: 'admin' | 'share';
  initialAnalytics: GraduateAnalytics;
  initialRecords: GraduateRecord[];
  initialStorageMode: GraduateStorageMode;
  initialHasTemplate: boolean;
  onShareLogout?: () => void;
}

type ActiveTab = 'overview' | 'records' | 'report' | 'export';
type RecordFilter =
  | 'ALL'
  | 'PENDING'
  | 'RETRY'
  | 'COMPLETED'
  | 'EMPLOYED'
  | 'UNEMPLOYED'
  | 'UNREACHABLE'
  | 'DIFFICULTY'
  | 'TIANMEN_UNEMPLOYED';

const STATUS_META: Record<string, { label: string; badge: string }> = {
  PENDING: { label: '待首拨', badge: 'bg-slate-100 text-slate-600 border-slate-200' },
  RETRY: { label: '待回拨', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  COMPLETED: { label: '已核实', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UNREACHABLE: { label: '联系不上', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const PIE_COLORS = ['#10B981', '#F59E0B', '#EF4444', '#CBD5E1'];

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function GraduateDashboardClient({
  mode,
  initialAnalytics,
  initialRecords,
  initialStorageMode,
  initialHasTemplate,
  onShareLogout,
}: GraduateDashboardClientProps) {
  const [analytics, setAnalytics] = useState<GraduateAnalytics>(initialAnalytics);
  const [records, setRecords] = useState<GraduateRecord[]>(initialRecords);
  const [storageMode, setStorageMode] = useState<GraduateStorageMode>(initialStorageMode);
  const [hasTemplate, setHasTemplate] = useState<boolean>(initialHasTemplate);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Records table state
  const [filterStatus, setFilterStatus] = useState<RecordFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedRecord, setSelectedRecord] = useState<GraduateRecord | null>(null);
  const [resettingId, setResettingId] = useState<string | null>(null);

  // Export options state
  const [dFormat, setDFormat] = useState<'text' | 'coded'>('text');
  const [fMode, setFMode] = useState<'multi' | 'single'>('multi');
  const [unreachableD, setUnreachableD] = useState<'' | '未就业' | '联系不上'>('');
  const [includeOptional, setIncludeOptional] = useState(true);
  const [showAdvancedExportOpts, setShowAdvancedExportOpts] = useState(mode === 'admin');
  const [exportingType, setExportingType] = useState<string | null>(null);

  // Admin import state
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isAdmin = mode === 'admin';
  const dataEndpoint = isAdmin ? '/api/admin/graduates' : '/api/graduate/view/data';
  const exportEndpoint = isAdmin ? '/api/admin/graduates/export' : '/api/graduate/view/export';

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3800);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await fetch(dataEndpoint, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '刷新失败');
      setAnalytics(data.analytics);
      setRecords(data.records || []);
      if (data.storageMode) setStorageMode(data.storageMode);
      if (typeof data.hasTemplate === 'boolean') setHasTemplate(data.hasTemplate);
      showToast('success', '实时回访数据已刷新');
    } catch (err) {
      showToast('error', (err as Error).message || '刷新失败');
    } finally {
      setRefreshing(false);
    }
  };

  const handleDownloadExport = async (
    type:
      | 'backfill'
      | 'unreachable_only'
      | 'unreachable_with_retry'
      | 'talent_all'
      | 'talent_tianmen'
  ) => {
    setExportingType(type);
    try {
      const qs = new URLSearchParams({
        type,
        dFormat,
        fMode,
        unreachableD,
        includeOptional: includeOptional ? '1' : '0',
      });
      const res = await fetch(`${exportEndpoint}?${qs.toString()}`, { cache: 'no-store' });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '导出失败');
      }
      const blob = await res.blob();
      const disp = res.headers.get('content-disposition') || '';
      const utf8Match = disp.match(/filename\*=UTF-8''([^;]+)/i);
      const fallbackMatch = disp.match(/filename="?([^"]+)"?/i);
      const filename = utf8Match
        ? decodeURIComponent(utf8Match[1])
        : fallbackMatch
          ? fallbackMatch[1]
          : '2026年高校毕业生_回访已回填.xlsx';

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      const filledRows = res.headers.get('x-filled-rows');
      const exportCount = res.headers.get('x-export-count');
      const lossless = res.headers.get('x-lossless-template') === '1';
      showToast(
        'success',
        type === 'backfill'
          ? `导出成功！已${lossless ? '无损' : ''}回填 ${filledRows || 0} 条毕业生黄色列数据`
          : type === 'unreachable_only' || type === 'unreachable_with_retry'
            ? `已导出乡镇核查反馈表（共 ${exportCount || 0} 人）`
            : '未就业重点帮扶台账 Excel 已开始下载'
      );
    } catch (err) {
      showToast('error', (err as Error).message || '导出失败');
    } finally {
      setExportingType(null);
    }
  };

  const handleUploadExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/graduates/import', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '导入失败');
      if (data.importMode === 'phone_correction') {
        showToast(
          'success',
          `乡镇核查号码回导完成：匹配 ${data.matchedCount} 人，更新新号码 ${data.phoneUpdatedCount} 人，已自动重新放回待拨池 ${data.requeuedCount} 人`
        );
      } else {
        showToast(
          'success',
          `导入完成：解析 ${data.parsedCount} 条（新增 ${data.addedCount}，更新 ${data.updatedCount}，库内共 ${data.totalCount} 人）`
        );
      }
      await handleRefresh();
    } catch (err) {
      showToast('error', (err as Error).message || '导入失败');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetRecord = async (rec: GraduateRecord) => {
    if (!isAdmin) return;
    if (!confirm(`确定要将「${rec.name}」的回访记录重置为「待首拨」状态吗？`)) return;
    setResettingId(rec.idCard);
    try {
      const res = await fetch(`/api/admin/graduates/${encodeURIComponent(rec.idCard)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '重置失败');
      showToast('success', `已将 ${rec.name} 重置为待首拨`);
      setSelectedRecord(null);
      await handleRefresh();
    } catch (err) {
      showToast('error', (err as Error).message || '重置失败');
    } finally {
      setResettingId(null);
    }
  };

  const copyShareUrl = async (key: string, path: string) => {
    try {
      const fullUrl = `${window.location.origin}${path}`;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      showToast('error', '复制失败，请手动复制网址');
    }
  };

  // Filtered records for Tab 2
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (filterStatus === 'PENDING' && r.callStatus !== 'PENDING') return false;
      if (filterStatus === 'RETRY' && r.callStatus !== 'RETRY') return false;
      if (filterStatus === 'COMPLETED' && r.callStatus !== 'COMPLETED') return false;
      if (filterStatus === 'UNREACHABLE' && r.callStatus !== 'UNREACHABLE') return false;
      if (filterStatus === 'EMPLOYED' && !(r.callStatus === 'COMPLETED' && r.employmentStatus === '已就业'))
        return false;
      if (filterStatus === 'UNEMPLOYED' && !(r.callStatus === 'COMPLETED' && r.employmentStatus === '未就业'))
        return false;
      if (filterStatus === 'DIFFICULTY' && !isDifficultyGraduate(r.difficultyType)) return false;
      if (
        filterStatus === 'TIANMEN_UNEMPLOYED' &&
        !(
          r.callStatus === 'COMPLETED' &&
          r.employmentStatus === '未就业' &&
          (r.jobIntentionCity.includes('天门') ||
            r.followupMeta?.willingnessScope === 'TIANMEN' ||
            r.followupMeta?.willingnessScope === 'FLEXIBLE')
        )
      ) {
        return false;
      }

      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.idCard.toLowerCase().includes(q) ||
        r.employmentDestination.toLowerCase().includes(q) ||
        r.employmentCity.toLowerCase().includes(q) ||
        r.jobIntentionCity.toLowerCase().includes(q) ||
        r.remarks.toLowerCase().includes(q) ||
        (isAdmin && r.callerName.toLowerCase().includes(q))
      );
    });
  }, [records, filterStatus, searchQuery, isAdmin]);

  const pageSize = 50;
  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRecords = useMemo(
    () => filteredRecords.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredRecords, safePage]
  );

  // Chart datasets
  const statusPieData = useMemo(
    () => [
      { name: '已核实登记', value: analytics.completedCount },
      { name: '待二次回拨', value: analytics.retryCount },
      { name: '联系不上(099)', value: analytics.unreachableCount },
      { name: '待首拨', value: analytics.pendingCount },
    ],
    [analytics]
  );

  const destChartData = useMemo(
    () =>
      analytics.destinationBreakdown.slice(0, 10).map((d) => ({
        name: d.label.replace(/^\d+-/, ''),
        fullLabel: d.label,
        count: d.count,
      })),
    [analytics.destinationBreakdown]
  );

  const locationChartData = useMemo(
    () => analytics.employmentLocationBreakdown.slice(0, 8),
    [analytics.employmentLocationBreakdown]
  );

  const tabs: Array<{ id: ActiveTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: '实时统计大盘', icon: BarChart3 },
    { id: 'records', label: `毕业生明细台账 (${analytics.totalRoster})`, icon: Table2 },
    { id: 'report', label: '正式统计简报', icon: FileText },
    { id: 'export', label: '原表无损回填与导出', icon: FileSpreadsheet },
  ];

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toast && (
        <div className="no-print print:hidden fixed top-4 right-4 z-50 max-w-md animate-in fade-in slide-in-from-top-2">
          <div
            className={`rounded-xl px-4 py-3 shadow-lg border flex items-center gap-2 text-sm font-medium ${
              toast.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-rose-600 text-white border-rose-500'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Top Header Banner */}
      <header className="no-print print:hidden bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#164A8A] to-[#2E74C9] text-white flex items-center justify-center shadow-sm shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-editorial text-xl sm:text-2xl font-bold text-slate-900">
                  2026届高校毕业生回访与就业去向看板
                </h1>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1B5AA6] border border-blue-200">
                  {isAdmin ? '管理员调度视图' : '就业局实时查阅版'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>实名制回访专项台账 · 按18位身份证精准对齐原表</span>
                <span>入伍 / 升学 / 出国计入已就业</span>
                <span>
                  最近更新：{analytics.lastUpdatedAt ? formatDateTime(analytics.lastUpdatedAt) : '尚未开始外呼'}
                </span>
                {isAdmin && (
                  <span className="font-mono text-[11px] text-slate-400">
                    存储模式: {storageMode}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              刷新实时数据
            </button>

            <button
              type="button"
              onClick={() => handleDownloadExport('backfill')}
              disabled={exportingType !== null}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              {exportingType === 'backfill' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              一键导出已回填原表
            </button>

            {isAdmin && (
              <Link
                href="/graduate-call"
                target="_blank"
                className="px-3.5 py-2 rounded-xl bg-[#1B5AA6] hover:bg-[#164A8A] text-white text-xs font-semibold shadow-xs inline-flex items-center gap-1.5 transition"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                打开坐席回访页
                <ExternalLink className="w-3 h-3 opacity-80" />
              </Link>
            )}

            {!isAdmin && onShareLogout && (
              <button
                type="button"
                onClick={onShareLogout}
                className="px-3 py-2 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                退出
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-[#1B5AA6] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* ==================== TAB 1: OVERVIEW ==================== */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>实名制回访总进度</span>
                <Users className="w-4 h-4 text-[#1B5AA6]" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-slate-900 tabular-nums">
                  {analytics.settledCount.toLocaleString()}
                </span>
                <span className="text-xs text-slate-500">
                  / {analytics.totalRoster.toLocaleString()} 人 ({analytics.completionRate}%)
                </span>
              </div>
              <div className="mt-3 w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#1B5AA6] rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, analytics.completionRate)}%` }}
                />
              </div>
              <div className="mt-2 text-[11px] text-slate-500 flex justify-between">
                <span>待首拨 {analytics.pendingCount}</span>
                <span>待回拨 {analytics.retryCount}</span>
                <span>联系不上 {analytics.unreachableCount}</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs text-emerald-800 font-medium">
                <span>已就业人数（含升学/入伍/出国）</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-emerald-700 tabular-nums">
                  {analytics.employedCount.toLocaleString()}
                </span>
                <span className="text-xs font-semibold text-emerald-600">
                  已接通就业率 {analytics.employmentRateAmongReached}%
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-600 flex items-center justify-between bg-emerald-50/70 rounded-lg px-2.5 py-1.5">
                <span>常规就业 {analytics.employedWorkCount}</span>
                <span>升学/入伍/出国 {analytics.employedSpecialCount}</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-200/80 p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs text-amber-800 font-medium">
                <span>未就业待帮扶人数</span>
                <HeartHandshake className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-amber-700 tabular-nums">
                  {analytics.unemployedCount.toLocaleString()}
                </span>
                <span className="text-xs text-amber-700">
                  天门意向 {analytics.tianmenIntentionCount} 人
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-600 flex items-center justify-between bg-amber-50/70 rounded-lg px-2.5 py-1.5">
                <span>已推岗 {analytics.jobRecommendedCount} 人</span>
                <span>想学技能 {analytics.trainingInterestedCount} 人</span>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-rose-200/80 p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs text-rose-800 font-medium">
                <span>困难毕业生重点帮扶进度</span>
                <ShieldAlert className="w-4 h-4 text-rose-600" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-rose-700 tabular-nums">
                  {analytics.difficultyCompleted}
                </span>
                <span className="text-xs text-slate-500">
                  / {analytics.difficultyTotal} 人 ({analytics.difficultyProgressRate}%)
                </span>
              </div>
              <div className="mt-3 text-[11px] text-slate-600 flex items-center justify-between bg-rose-50/70 rounded-lg px-2.5 py-1.5">
                <span>已就业 {analytics.difficultyEmployed}</span>
                <span>待帮扶 {analytics.difficultyUnemployed}</span>
                <span>就业率 {analytics.difficultyEmploymentRate}%</span>
              </div>
            </div>
          </div>

          {/* Service Metrics Strip */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
            <div className="p-2 rounded-xl bg-slate-50">
              <div className="text-[11px] text-slate-500">已在天门本地就业</div>
              <div className="text-lg font-bold text-[#1B5AA6] tabular-nums mt-0.5">
                {analytics.tianmenEmployedCount}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50">
              <div className="text-[11px] text-slate-500">省外就业人数</div>
              <div className="text-lg font-bold text-slate-800 tabular-nums mt-0.5">
                {analytics.outProvinceEmployedCount}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50">
              <div className="text-[11px] text-slate-500">政策宣讲覆盖</div>
              <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                {analytics.policyExplainedCount}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50">
              <div className="text-[11px] text-slate-500">已建立微信跟进</div>
              <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                {analytics.wechatAddedCount}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50 col-span-2 sm:col-span-1">
              <div className="text-[11px] text-slate-500">外呼有效接通率</div>
              <div className="text-lg font-bold text-amber-700 tabular-nums mt-0.5">
                {analytics.reachRate}%
              </div>
            </div>
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
              <h2 className="font-bold text-slate-900 text-sm mb-1">
                全量 {analytics.totalRoster.toLocaleString()} 名毕业生回访状态分布
              </h2>
              <p className="text-xs text-slate-400 mb-3">按当前最新回访节点实时统计</p>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusPieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={2}
                    >
                      {statusPieData.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: any) => [`${val} 人`, '人数']} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 gap-x-4 gap-y-2">
                {statusPieData.map((entry, idx) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between text-xs text-slate-600"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="truncate">{entry.name}</span>
                    </span>
                    <span className="font-semibold text-slate-800 tabular-nums ml-2">
                      {entry.value.toLocaleString()} 人
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
              <h2 className="font-bold text-slate-900 text-sm mb-1">
                就业去向分类排行（E列 · 前 10 项）
              </h2>
              <p className="text-xs text-slate-400 mb-3">含已核实与联系不上（099）去向</p>
              {destChartData.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  暂无已回访去向数据，坐席提交第一通电话后这里将实时绘制图表
                </div>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={destChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                      <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(val: any) => [`${val} 人`, '人数']} />
                      <Bar dataKey="count" fill="#1B5AA6" radius={[0, 6, 6, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Charts Row 2: City distribution & Daily Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
              <h2 className="font-bold text-slate-900 text-sm mb-1">已就业城市流向（J/K列）</h2>
              <p className="text-xs text-slate-400 mb-3">区分天门本地、省内其他市及省外流向</p>
              {locationChartData.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-slate-400">
                  暂无已就业城市流向数据
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={locationChartData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip formatter={(val: any) => [`${val} 人`, '已就业']} />
                      <Bar dataKey="count" fill="#10B981" radius={[6, 6, 0, 0]} barSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
              <h2 className="font-bold text-slate-900 text-sm mb-1">每日回访推进趋势</h2>
              <p className="text-xs text-slate-400 mb-3">按北京时间统计每日处理量、接通量与核实就业数</p>
              {analytics.dailyProgress.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-slate-400">
                  暂无每日回访趋势记录
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analytics.dailyProgress} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Legend
                        iconType="circle"
                        iconSize={8}
                        wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }}
                      />
                      <Line type="monotone" dataKey="total" name="外呼处理" stroke="#1B5AA6" strokeWidth={2} />
                      <Line type="monotone" dataKey="completed" name="成功核实" stroke="#10B981" strokeWidth={2} />
                      <Line type="monotone" dataKey="employed" name="核实已就业" stroke="#C58B32" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Admin-only Caller Workload Leaderboard */}
          {isAdmin && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">
                    内部坐席工作量实时统计（仅管理员可见，就业局查阅页已隐藏）
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    统计每位同事今日及累计拨打、核实和待回拨情况
                  </p>
                </div>
              </div>
              {analytics.callerStats.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  暂无坐席回访记录。将下方 <code>/graduate-call</code> 链接和口令发给同事即可开始接力回访。
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 text-left">
                        <th className="py-2 px-3">坐席姓名</th>
                        <th className="py-2 px-3 text-right">今日已拨</th>
                        <th className="py-2 px-3 text-right">累计处理</th>
                        <th className="py-2 px-3 text-right">成功核实</th>
                        <th className="py-2 px-3 text-right">待回拨</th>
                        <th className="py-2 px-3 text-right">联系不上</th>
                        <th className="py-2 px-3 text-right">核实已就业</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.callerStats.map((c) => (
                        <tr key={c.callerName} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-semibold text-slate-900">{c.callerName}</td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1B5AA6]">
                            {c.todayCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">{c.totalHandled}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-emerald-700">
                            {c.completed}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-amber-700">
                            {c.retry}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-rose-600">
                            {c.unreachable}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                            {c.employedFound}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: RECORDS TABLE ==================== */}
      {activeTab === 'records' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'ALL', label: `全部 (${analytics.totalRoster})` },
                  { id: 'COMPLETED', label: `已核实 (${analytics.completedCount})` },
                  { id: 'EMPLOYED', label: `已就业 (${analytics.employedCount})` },
                  { id: 'UNEMPLOYED', label: `未就业 (${analytics.unemployedCount})` },
                  { id: 'TIANMEN_UNEMPLOYED', label: `天门意向未就业 (${analytics.tianmenIntentionCount})` },
                  { id: 'DIFFICULTY', label: `困难生 (${analytics.difficultyTotal})` },
                  { id: 'RETRY', label: `待回拨 (${analytics.retryCount})` },
                  { id: 'UNREACHABLE', label: `联系不上 (${analytics.unreachableCount})` },
                  { id: 'PENDING', label: `待首拨 (${analytics.pendingCount})` },
                ] as Array<{ id: RecordFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFilterStatus(f.id);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    filterStatus === f.id
                      ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#1B5AA6]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative md:w-64 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="搜姓名 / 手机号 / 去向 / 城市…"
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-[#1B5AA6]"
              />
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">行号</th>
                  <th className="py-2.5 px-3">姓名 / 特征</th>
                  <th className="py-2.5 px-3">手机号</th>
                  <th className="py-2.5 px-3">回访状态</th>
                  <th className="py-2.5 px-3 bg-yellow-50/80">D列 就业情况</th>
                  <th className="py-2.5 px-3 bg-yellow-50/80">E列 就业去向</th>
                  <th className="py-2.5 px-3 bg-yellow-50/80">F列 服务内容</th>
                  <th className="py-2.5 px-3 bg-yellow-50/80">就业/意向地</th>
                  <th className="py-2.5 px-3 bg-yellow-50/80">Q列 成功日期</th>
                  {isAdmin && <th className="py-2.5 px-3">回访坐席</th>}
                  <th className="py-2.5 px-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageRecords.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 11 : 10} className="py-10 text-center text-slate-400">
                      当前筛选条件下没有匹配的毕业生记录
                    </td>
                  </tr>
                ) : (
                  pageRecords.map((r) => {
                    const st = STATUS_META[r.callStatus] || STATUS_META.PENDING;
                    const locText =
                      r.employmentStatus === '已就业'
                        ? [r.employmentProvince, r.employmentCity].filter(Boolean).join('·') || '—'
                        : r.jobIntentionCity
                          ? `意向:${r.jobIntentionCity}${r.jobIntentionDistrict && r.jobIntentionDistrict !== r.jobIntentionCity ? '·' + r.jobIntentionDistrict : ''}`
                          : '—';
                    return (
                      <tr key={r.idCard} className="hover:bg-blue-50/30">
                        <td className="py-2.5 px-3 font-mono text-slate-400">{r.rowIndex}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{r.name}</span>
                            {isDifficultyGraduate(r.difficultyType) && (
                              <span
                                title={r.difficultyType}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-medium"
                              >
                                困难
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {maskIdCard(r.idCard)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700">{r.phone}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded-full border text-[11px] ${st.badge}`}>
                            {st.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-medium">
                          {r.employmentStatus ? (
                            <span
                              className={
                                r.employmentStatus === '已就业'
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-amber-700 font-semibold'
                              }
                            >
                              {r.employmentStatus}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {r.employmentDestination || <span className="text-slate-300">—</span>}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {r.serviceContent || <span className="text-slate-300">—</span>}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{locText}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {r.jobSuccessDate || <span className="text-slate-300">—</span>}
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 px-3 text-slate-600">
                            {r.callerName || '—'}
                            {r.calledAt && (
                              <div className="text-[10px] text-slate-400">
                                {formatDateTime(r.calledAt)}
                              </div>
                            )}
                          </td>
                        )}
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedRecord(r)}
                            className="text-[#1B5AA6] hover:underline font-medium cursor-pointer"
                          >
                            详情
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              共匹配 <strong>{filteredRecords.length}</strong> 条记录，当前第 {safePage} / {totalPages} 页
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
              >
                下一页
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: FORMAL REPORT ==================== */}
      {activeTab === 'report' && (
        <div className="space-y-4">
          <div className="no-print print:hidden flex items-center justify-between bg-white rounded-2xl border border-slate-200/80 px-5 py-3.5 shadow-xs">
            <div className="text-xs text-slate-600">
              可直接打印为 A4 纸质汇报材料或另存为 PDF 提交就业局领导审阅
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-[#1B5AA6] hover:bg-[#164A8A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              打印 / 导出 PDF 简报
            </button>
          </div>
          <GraduateFormalReportView analytics={analytics} />
        </div>
      )}

      {/* ==================== TAB 4: LOSSLESS EXPORT & ADMIN TOOLS ==================== */}
      {activeTab === 'export' && (
        <div className="space-y-5">
          {/* Card 1: Lossless Original Excel Backfill */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-editorial text-lg font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                  就业局原版表格「黄色列一键无损回填」导出
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  按 18 位身份证号精准对齐原表第 5~2928 行，完整保留 7 张工作表（含 6 张隐藏字典表）、黄色底色、合并表头与下拉框，并自动修复原表 F243+ 列下拉错位。
                </p>
              </div>
              <span
                className={`text-xs font-semibold px-3 py-1 rounded-full border ${
                  hasTemplate
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {hasTemplate ? '已内置就业局标准模板（数据库直出无损格式）' : '未检测到标准模板（将使用通用表头生成）'}
              </span>
            </div>

            {/* 8 Yellow Columns Fill Coverage */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {(
                [
                  { col: 'D列', name: '就业情况', val: analytics.yellowColumnFilledCounts.D },
                  { col: 'E列', name: '就业去向', val: analytics.yellowColumnFilledCounts.E },
                  { col: 'F列', name: '服务内容', val: analytics.yellowColumnFilledCounts.F },
                  { col: 'H列', name: '意向市', val: analytics.yellowColumnFilledCounts.H },
                  { col: 'I列', name: '意向区', val: analytics.yellowColumnFilledCounts.I },
                  { col: 'J列', name: '就业省', val: analytics.yellowColumnFilledCounts.J },
                  { col: 'K列', name: '就业市', val: analytics.yellowColumnFilledCounts.K },
                  { col: 'Q列', name: '成功日期', val: analytics.yellowColumnFilledCounts.Q },
                ] as const
              ).map((c) => (
                <div
                  key={c.col}
                  className="rounded-xl bg-yellow-50/70 border border-yellow-200/80 p-2.5 text-center"
                >
                  <div className="text-[11px] font-bold text-yellow-900">{c.col}</div>
                  <div className="text-[10px] text-yellow-800/80">{c.name}</div>
                  <div className="text-base font-bold text-slate-900 tabular-nums mt-1">
                    {c.val.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>

            {/* Action + Collapsible Advanced Export Options */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => handleDownloadExport('backfill')}
                className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-xs inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                {exportingType === 'backfill' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                下载已回填的就业局原版 Excel (.xlsx)
              </button>

              <button
                type="button"
                onClick={() => setShowAdvancedExportOpts((v) => !v)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                <span>高级导出格式设置（默认已按就业局标准配好）</span>
                {showAdvancedExportOpts ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {showAdvancedExportOpts && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200/70">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    D列「就业情况」写入格式
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setDFormat('text')}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border whitespace-nowrap cursor-pointer ${
                        dFormat === 'text'
                          ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      已就业 / 未就业
                    </button>
                    <button
                      type="button"
                      onClick={() => setDFormat('coded')}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border whitespace-nowrap cursor-pointer ${
                        dFormat === 'coded'
                          ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      1-已就业 / 2-未就业
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    F列「服务内容」写入模式
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFMode('multi')}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border whitespace-nowrap cursor-pointer ${
                        fMode === 'multi'
                          ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                      title="如：政策宣介、职业介绍、职业培训"
                    >
                      多选全量写入（推荐）
                    </button>
                    <button
                      type="button"
                      onClick={() => setFMode('single')}
                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-medium border whitespace-nowrap cursor-pointer ${
                        fMode === 'single'
                          ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                      title="F列仅填主项，其余已提供服务自动附入S列备注，兼容省厅严格单选校验"
                    >
                      省厅单选严格兼容
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    「099-联系不上」行的 D列 值
                  </label>
                  <select
                    value={unreachableD}
                    onChange={(e) => setUnreachableD(e.target.value as '' | '未就业' | '联系不上')}
                    className="w-full py-2 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                  >
                    <option value="">留空（推荐，仅填 E列 099-联系不上）</option>
                    <option value="未就业">填为 未就业（部分省厅校验要求）</option>
                    <option value="联系不上">填为 联系不上</option>
                  </select>
                </div>

                <div className="flex flex-col justify-center">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeOptional}
                      onChange={(e) => setIncludeOptional(e.target.checked)}
                      className="rounded border-slate-300 text-[#1B5AA6] focus:ring-[#1B5AA6]"
                    />
                    同步写入蓝色选填列（意向/月薪/推荐/微信/备注）
                  </label>
                  <p className="text-[11px] text-slate-400 mt-1">
                    自动按原表长度限制截断（备注≤50字、月薪≤6位数字）
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Unreachable / Wrong Number Verification Export for Townships */}
          <div className="bg-white rounded-2xl border border-amber-200/90 shadow-xs p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-editorial text-lg font-bold text-slate-900 flex items-center gap-2">
                  <PhoneMissed className="w-5 h-5 text-amber-600" />
                  号码异常 / 联系不上人员核查表导出（供下发各乡镇核实校正）
                </h2>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  汇总外呼确认空号、错号、停机、拒访失联以及原表疑似无效占位号码的毕业生明细，表格已预留<strong>「所属乡镇」「【乡镇核实】新联系电话」「情况说明」</strong>回填列，方便就业局下发各乡镇摸排校正后回传再次回访。
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => handleDownloadExport('unreachable_only')}
                className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-60"
              >
                {exportingType === 'unreachable_only' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                导出「空号 / 错号 / 失联」乡镇核查表 ({analytics.unreachableOrSuspiciousCount}人)
              </button>

              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => handleDownloadExport('unreachable_with_retry')}
                className="px-4 py-2.5 rounded-xl border border-amber-500 text-amber-800 hover:bg-amber-50 font-semibold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {exportingType === 'unreachable_with_retry' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                导出「含待回拨（未接通）」全量难联名单 ({analytics.hardToReachCount}人)
              </button>
            </div>
          </div>

          {/* Card 3: Unemployed Key Assistance Ledger (Pure HRSS Government Perspective) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-4">
            <div>
              <h2 className="font-editorial text-lg font-bold text-slate-900">
                未就业重点帮扶台账导出（供专场招聘与精准推岗服务）
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                按就业服务台账格式汇总已核实未就业毕业生的求职意向地区、岗位方向、期望月薪、免费技能培训意向及前期推岗记录，便于组织本地专场招聘对接和持续跟踪帮扶。
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => handleDownloadExport('talent_tianmen')}
                className="px-4 py-2.5 rounded-xl bg-[#1B5AA6] hover:bg-[#164A8A] text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {exportingType === 'talent_tianmen' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                导出「天门意向未就业帮扶台账」({analytics.tianmenIntentionCount}人)
              </button>

              <button
                type="button"
                disabled={exportingType !== null}
                onClick={() => handleDownloadExport('talent_all')}
                className="px-4 py-2.5 rounded-xl border border-[#1B5AA6] text-[#1B5AA6] hover:bg-blue-50 font-semibold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {exportingType === 'talent_all' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                导出「全部未就业重点帮扶台账」({analytics.unemployedCount}人)
              </button>
            </div>
          </div>

          {/* Card 4: Admin-Only Batch Import (Roster OR Township Phone Corrections) & Share Links */}
          {isAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-3">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Upload className="w-4 h-4 text-[#1B5AA6]" />
                  智能导入：乡镇核查新号码回传 / 新批次名单 (.xlsx)
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  支持两种文件自动识别：
                  <br />① <strong>乡镇核查回传的「异常号码核查表」</strong>：按身份证自动更新新手机号，并自动将原失联/待回拨记录放回待拨池、标出「号码已更新」；
                  <br />② <strong>就业局补发的新批次花名册</strong>：按身份证自动增量合并，不覆盖已完成回访。
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleUploadExcel}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {importing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  上传校正号码表或新名单 (.xlsx)
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-3">
                <h3 className="font-bold text-slate-900 text-sm">对外入口链接一键复制</h3>
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-3.5 py-2.5 border border-slate-200/70">
                    <div>
                      <div className="font-semibold text-slate-800">内部同事坐席回访入口</div>
                      <div className="text-slate-500 font-mono mt-0.5">/graduate-call</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyShareUrl('caller', '/graduate-call')}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#1B5AA6] text-slate-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'caller' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          已复制
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          复制链接
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-3.5 py-2.5 border border-slate-200/70">
                    <div>
                      <div className="font-semibold text-slate-800">就业局领导实时查阅看板</div>
                      <div className="text-slate-500 font-mono mt-0.5">/graduate-call/view</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyShareUrl('view', '/graduate-call/view')}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#1B5AA6] text-slate-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'view' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          已复制
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          复制链接
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== RECORD DETAIL MODAL ==================== */}
      {selectedRecord && (
        <div
          className="no-print print:hidden fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedRecord(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[88vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-editorial text-lg font-bold text-slate-900 flex items-center gap-2">
                  {selectedRecord.name}
                  <span className="text-xs font-normal text-slate-500">
                    原表第 {selectedRecord.rowIndex} 行
                  </span>
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  {selectedRecord.phone} · {selectedRecord.idCard}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs sm:text-sm">
              {/* 8 Yellow Columns Box */}
              <div>
                <div className="text-xs font-bold text-yellow-900 bg-yellow-100 inline-block px-2.5 py-0.5 rounded mb-2.5">
                  8 个黄色列回填值
                </div>
                <div className="grid grid-cols-2 gap-2.5 bg-yellow-50/40 rounded-xl p-3.5 border border-yellow-200/70">
                  <div>
                    <span className="text-slate-500">D列 就业情况：</span>
                    <strong>{selectedRecord.employmentStatus || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">E列 就业去向：</span>
                    <strong>{selectedRecord.employmentDestination || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">F列 服务内容：</span>
                    <strong>{selectedRecord.serviceContent || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Q列 求职成功日期：</span>
                    <strong className="font-mono">{selectedRecord.jobSuccessDate || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">J/K列 就业城市：</span>
                    <strong>
                      {[selectedRecord.employmentProvince, selectedRecord.employmentCity]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">H/I列 求职意向地：</span>
                    <strong>
                      {[selectedRecord.jobIntentionCity, selectedRecord.jobIntentionDistrict]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Optional & Service Details */}
              <div className="grid grid-cols-2 gap-2.5 text-xs bg-slate-50 rounded-xl p-3.5 border border-slate-200/70">
                <div>
                  <span className="text-slate-500">困难情况(N)：</span>
                  <span className="font-medium text-slate-800">{selectedRecord.difficultyType}</span>
                </div>
                <div>
                  <span className="text-slate-500">登记来源(G)：</span>
                  <span className="font-medium text-slate-800">
                    {selectedRecord.registrationSource || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">求职意向(L)：</span>
                  <span className="font-medium text-slate-800">{selectedRecord.jobIntention || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-500">期望月薪(M)：</span>
                  <span className="font-medium text-slate-800">
                    {selectedRecord.expectedSalary ? `${selectedRecord.expectedSalary} 元` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">推岗次数/结果(O/P)：</span>
                  <span className="font-medium text-slate-800">
                    {selectedRecord.recommendationCount ?? 0} 次 / {selectedRecord.recommendationResult || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">微信/QQ(R)：</span>
                  <span className="font-medium text-slate-800">{selectedRecord.contactInfo || '—'}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500">备注(S)：</span>
                  <span className="font-medium text-slate-800">{selectedRecord.remarks || '—'}</span>
                </div>
                {selectedRecord.followupMeta?.recommendedJobsText && (
                  <div className="col-span-2">
                    <span className="text-slate-500">推介岗位详情：</span>
                    <span className="text-slate-800">{selectedRecord.followupMeta.recommendedJobsText}</span>
                  </div>
                )}
                {selectedRecord.followupMeta?.trainingIntention && (
                  <div className="col-span-2">
                    <span className="text-slate-500">技能培训意向：</span>
                    <span className="text-slate-800">{selectedRecord.followupMeta.trainingIntention}</span>
                  </div>
                )}
              </div>

              {/* Call History */}
              {Array.isArray(selectedRecord.followupMeta?.callHistory) &&
                selectedRecord.followupMeta.callHistory.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-slate-700 mb-2">外呼记录轨迹</div>
                    <div className="space-y-1.5">
                      {selectedRecord.followupMeta.callHistory.map((h, i) => (
                        <div
                          key={i}
                          className="text-xs bg-slate-50 rounded-lg px-3 py-2 border border-slate-100 flex items-center justify-between gap-2"
                        >
                          <span>
                            <strong>{h.callerName}</strong> ·{' '}
                            {CALL_OUTCOME_LABELS[h.outcome] || h.outcome} — {h.summary}
                          </span>
                          <span className="text-slate-400 font-mono shrink-0">
                            {formatDateTime(h.at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {isAdmin && (
              <div className="sticky bottom-0 bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={resettingId === selectedRecord.idCard}
                  onClick={() => handleResetRecord(selectedRecord)}
                  className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  重置为待首拨
                </button>
                <Link
                  href={`/graduate-call?idCard=${encodeURIComponent(selectedRecord.idCard)}`}
                  target="_blank"
                  className="px-4 py-2 rounded-xl bg-[#1B5AA6] hover:bg-[#164A8A] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  在坐席工作台打开修改
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

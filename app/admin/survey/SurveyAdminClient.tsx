'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  CloudDownload,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  LogOut,
  MessageSquareText,
  QrCode,
  RefreshCw,
  Share2,
  Sparkles,
  Table2,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  SURVEY_QUESTIONS,
  SURVEY_SECTIONS,
  formatAnswerForDisplay,
  type StoredResponseRecord,
  type SurveyAnalytics,
  type SurveyAnswers,
  type SurveyOtherTexts,
} from '@/lib/survey-schema';
import { FormalReportView } from '@/components/Survey/FormalReportView';
import { QrCodePosterPanel } from '@/components/Survey/QrCodePosterPanel';
import {
  partitionSuggestions,
  type SuggestionAiAnalysis,
} from '@/lib/survey-suggestions-ai';
import type { SurveySyncStatus } from '@/lib/survey-sync';

type AdminTab = 'overview' | 'responses' | 'report' | 'qrcode';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

interface SurveyAdminClientProps {
  mode?: 'admin' | 'share';
  initialAnalytics: SurveyAnalytics;
  initialResponses: StoredResponseRecord[];
  initialStorageMode: 'postgres' | 'supabase' | 'local-json';
  initialSyncStatus?: SurveySyncStatus;
  onShareLogout?: () => void;
}

const CHART_COLORS = ['#1B5AA6', '#2E74C9', '#C58B32', '#4D88CF', '#6FA0D6', '#B65F43'];

function formatBeijingDateTime(iso: string | Date): string {
  const dt = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(dt);
}

export function SurveyAdminClient({
  mode = 'admin',
  initialAnalytics,
  initialResponses,
  initialStorageMode,
  initialSyncStatus,
  onShareLogout,
}: SurveyAdminClientProps) {
  const isShareMode = mode === 'share';
  const apiPrefix = isShareMode ? '/api/survey/share' : '/api/admin/survey';

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [analytics, setAnalytics] = useState<SurveyAnalytics>(initialAnalytics);
  const [responses, setResponses] = useState<StoredResponseRecord[]>(initialResponses);
  const [storageMode, setStorageMode] = useState(initialStorageMode);
  const [syncStatus, setSyncStatus] = useState<SurveySyncStatus | undefined>(initialSyncStatus);

  const [refreshing, setRefreshing] = useState(false);
  const [syncingRemote, setSyncingRemote] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [selectedResponseId, setSelectedResponseId] = useState<number | null>(null);
  const [exportingType, setExportingType] = useState<'excel' | 'csv' | null>(null);
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;

  const [aiAnalysis, setAiAnalysis] = useState<SuggestionAiAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStale, setAiStale] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [hideNoiseSuggestions, setHideNoiseSuggestions] = useState(true);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToastState({ type, message });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastState(null), 3500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Load cached AI suggestion analysis on mount (0ms display if already generated)
  useEffect(() => {
    let active = true;
    fetch(`${apiPrefix}/analyze-suggestions`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.analysis) setAiAnalysis(data.analysis);
        setAiStale(Boolean(data.isStale));
      })
      .catch(() => {
        // ignore background cache lookup error
      });
    return () => {
      active = false;
    };
  }, [apiPrefix]);

  const handleAnalyzeSuggestions = async (force = false) => {
    if (aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch(`${apiPrefix}/analyze-suggestions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: isShareMode ? false : force }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || '大模型分析失败，请稍后重试');
      }
      setAiAnalysis(data.analysis);
      setAiStale(false);
      showToast(
        'success',
        data.fromCache
          ? '已加载最新缓存的 AI 建言要点'
          : `大模型已成功提炼 ${data.analysis?.themes?.length ?? 0} 条核心建议要点`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '大模型分析失败，请稍后重试';
      setAiError(msg);
      showToast('error', msg);
    } finally {
      setAiLoading(false);
    }
  };

  const handleRefresh = async (silent = false, triggerSync = false) => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const baseEndpoint = isShareMode ? '/api/survey/share/data' : '/api/admin/survey';
      const endpoint = triggerSync ? `${baseEndpoint}?sync=1` : baseEndpoint;
      const res = await fetch(endpoint, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || '刷新问卷数据失败');
      }
      setAnalytics(data.analytics);
      setResponses(data.responses ?? []);
      if (data.storageMode) setStorageMode(data.storageMode);
      if (data.syncStatus) setSyncStatus(data.syncStatus);
      if (!silent) showToast('success', '已刷新最新调研统计数据');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '刷新失败，请重试');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSyncRemote = async () => {
    if (isShareMode || syncingRemote) return;
    setSyncingRemote(true);
    try {
      const res = await fetch('/api/admin/survey/sync', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || '同步原站数据失败');
      }
      if (data.syncStatus) setSyncStatus(data.syncStatus);
      await handleRefresh(true);
      const added = data.syncStatus?.addedCount ?? 0;
      const total = data.syncStatus?.totalCount ?? analytics.totalResponses;
      showToast(
        'success',
        added > 0
          ? `同步完成：新增 ${added} 份答卷，当前累计 ${total} 份`
          : `同步完成：已是最新数据（累计 ${total} 份）`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '同步原站失败');
    } finally {
      setSyncingRemote(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/survey/view`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('success', `独立密码查阅链接已复制：${url}`);
    } catch {
      showToast('error', `复制失败，请手动访问：${url}`);
    }
  };

  const handleDelete = async (record: StoredResponseRecord) => {
    if (isShareMode || deletingId !== null) return;
    const confirmed = window.confirm(
      `确认删除回执 ${record.receiptCode} 的答卷记录吗？此操作不可撤销。`
    );
    if (!confirmed) return;

    setDeletingId(record.id);
    try {
      const res = await fetch(`/api/admin/survey/${record.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || '删除答卷失败');
      }
      if (selectedResponseId === record.id) setSelectedResponseId(null);
      showToast('success', `已删除回执 ${record.receiptCode} 的答卷记录`);
      await handleRefresh(true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExport = async (type: 'excel' | 'csv') => {
    if (exportingType) return;
    setExportingType(type);
    try {
      const res = await fetch(`${apiPrefix}/export/${type}`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || '导出请求失败');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const ext = type === 'excel' ? 'xlsx' : 'csv';
      a.href = url;
      a.download = `2026天门市返乡就业创业意愿调查问卷_原始数据.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('success', type === 'excel' ? 'Excel (.xlsx) 导出成功' : 'CSV (.csv) 导出成功');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '导出失败，请重试');
    } finally {
      setExportingType(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(responses.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedResponses = useMemo(
    () => responses.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [responses, safePage]
  );

  const selectedResponse = useMemo(
    () => responses.find((r) => r.id === selectedResponseId) ?? null,
    [responses, selectedResponseId]
  );

  const q11Stat = analytics.questionStats.find((q) => q.id === 'q11');
  const q12Stat = analytics.questionStats.find((q) => q.id === 'q12');
  const q8Stat = analytics.questionStats.find((q) => q.id === 'q8');
  const q16Stat = analytics.questionStats.find((q) => q.id === 'q16');

  const intentPieData = (q12Stat?.options ?? []).map((o) => ({
    name: `${o.code}.${o.label}`,
    value: o.count,
  }));

  const { effective: effectiveSuggestions, noise: noiseSuggestions } = useMemo(
    () => partitionSuggestions(analytics.suggestions),
    [analytics.suggestions]
  );

  const displayedSuggestions = hideNoiseSuggestions
    ? effectiveSuggestions
    : analytics.suggestions;

  return (
    <div className="space-y-5 print:space-y-0">
      {/* Toast Notification */}
      {toastState && (
        <div className="no-print fixed top-20 right-6 z-50 max-w-sm animate-in slide-in-from-top-2">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium ${
              toastState.type === 'success'
                ? 'bg-[#EEF6FF] border-[#B6D4F4] text-[#144684]'
                : 'bg-[#FFF5F5] border-[#F4C2C2] text-[#B83232]'
            }`}
          >
            {toastState.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1B5AA6]" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-[#C43D3B]" />
            )}
            <span>{toastState.message}</span>
          </div>
        </div>
      )}

      {/* Module Header Banner + Sub-navigation Tabs (hidden during PDF print) */}
      <div className="no-print rounded-2xl overflow-hidden border border-[#DCE5F0] shadow-[0_2px_14px_-6px_rgba(27,90,166,0.10)] bg-white">
        <div className="bg-[#1B5AA6] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-editorial text-lg sm:text-xl font-bold truncate">
              {isShareMode
                ? '天门市人社局 · 2026返乡就业创业调研统计看板'
                : '天门市人社局 · 2026返乡就业创业调研后台'}
            </h1>
            <p className="text-xs text-white/80 mt-0.5 truncate">
              实时回收统计 · 多格式导出 · AI 意见研判 · 官方扫码分发
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isShareMode && (
              <>
                <button
                  type="button"
                  onClick={handleSyncRemote}
                  disabled={syncingRemote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#c58b32] hover:bg-[#b07b28] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  <CloudDownload className={clsx('w-3.5 h-3.5', syncingRemote && 'animate-bounce')} />
                  <span>{syncingRemote ? '同步中...' : '立即同步原站'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-xs font-medium transition-colors cursor-pointer"
                  title="复制免后台账号、仅凭密码查阅的独立访问链接 (/survey/view)"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>独立分享链接</span>
                </button>
              </>
            )}

            <a
              href="/survey"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-xs font-medium transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>打开问卷填报页</span>
            </a>

            <button
              type="button"
              onClick={() => handleRefresh(false, true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={clsx('w-3.5 h-3.5', refreshing && 'animate-spin')} />
              <span>刷新数据</span>
            </button>

            {isShareMode && onShareLogout && (
              <button
                type="button"
                onClick={onShareLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-[#c43d3b] text-xs font-medium transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>退出</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="bg-white text-[#3C4F66] border-t border-[#DCE5F0] px-4 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'overview' as const, label: '数据概览与图表', icon: BarChart3 },
            { id: 'responses' as const, label: '答卷明细与导出', icon: Table2 },
            { id: 'report' as const, label: '正式统计报告 (PDF)', icon: FileText },
            { id: 'qrcode' as const, label: '二维码与宣传海报', icon: QrCode },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={clsx(
                  'inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer',
                  active
                    ? 'border-[#1B5AA6] text-[#1B5AA6] font-semibold'
                    : 'border-transparent text-[#60748B] hover:text-[#1B5AA6]'
                )}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Overview & Charts */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-[#DCE5F0] p-5 shadow-[0_2px_10px_-4px_rgba(27,90,166,0.06)]">
              <div className="flex items-center justify-between text-xs text-[#63778E] mb-2">
                <span>累计有效回收</span>
                <Users className="w-4 h-4 text-[#1B5AA6]" />
              </div>
              <div className="text-3xl font-bold text-[#16253A] tabular-nums">
                {analytics.totalResponses}
                <span className="text-sm font-normal text-[#71849A] ml-1">份</span>
              </div>
              <p className="text-xs text-[#2E74C9] mt-1.5 tabular-nums">
                今日新增：{analytics.todayResponses} 份
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-[#DCE5F0] p-5 shadow-[0_2px_10px_-4px_rgba(27,90,166,0.06)]">
              <div className="flex items-center justify-between text-xs text-[#63778E] mb-2">
                <span>明确返乡意愿占比</span>
                <TrendingUp className="w-4 h-4 text-[#2E74C9]" />
              </div>
              <div className="text-3xl font-bold text-[#1B5AA6] tabular-nums">
                {analytics.returnWillingRate.toFixed(1)}
                <span className="text-base font-normal ml-0.5">%</span>
              </div>
              <p className="text-xs text-[#63778E] mt-1.5 tabular-nums">
                1年内/2–3年内共 {analytics.returnWillingCount} 人
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-[#DCE5F0] p-5 shadow-[0_2px_10px_-4px_rgba(27,90,166,0.06)]">
              <div className="flex items-center justify-between text-xs text-[#63778E] mb-2">
                <span>返乡就业 vs 创业</span>
                <BarChart3 className="w-4 h-4 text-[#c58b32]" />
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-[#16253A] tabular-nums">
                <span className="text-[#1B5AA6]">{analytics.employmentIntentCount}</span>
                <span className="text-base text-[#93A4B8] mx-1.5">/</span>
                <span className="text-[#c58b32]">{analytics.entrepreneurshipIntentCount}</span>
              </div>
              <p className="text-xs text-[#63778E] mt-1.5 tabular-nums">
                暂不确定：{analytics.undecidedIntentCount} 人
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-[#DCE5F0] p-5 shadow-[0_2px_10px_-4px_rgba(27,90,166,0.06)]">
              <div className="flex items-center justify-between text-xs text-[#63778E] mb-2">
                <span>平均填写耗时</span>
                <Clock className="w-4 h-4 text-[#4D88CF]" />
              </div>
              <div className="text-3xl font-bold text-[#16253A] tabular-nums">
                {analytics.avgDurationSeconds}
                <span className="text-sm font-normal text-[#71849A] ml-1">秒</span>
              </div>
              <p className="text-xs text-[#63778E] mt-1.5 tabular-nums">
                开放建议收集：{analytics.suggestions.length} 条
              </p>
            </div>
          </div>

          {/* Highlight Visual Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Q11 Homecoming Willingness Bar Chart */}
            <div className="lg:col-span-7 rounded-2xl bg-white border border-[#DCE5F0] p-5">
              <h3 className="text-sm font-semibold text-[#16253A] mb-1">
                第11题：返乡意愿整体分布
              </h3>
              <p className="text-xs text-[#6A7E94] mb-4">
                共 {q11Stat?.answeredCount ?? 0} 人作答（选 C/D/E 自动触发第13题）
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(q11Stat?.options ?? []).map((o) => ({
                      name: `${o.code}.${o.label.slice(0, 6)}`,
                      fullLabel: `${o.code}.${o.label}`,
                      count: o.count,
                      pct: o.percentage,
                    }))}
                    layout="vertical"
                    margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8EFF7" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={108}
                      tick={{ fontSize: 12, fill: '#354960' }}
                    />
                    <Tooltip
                      formatter={(val: any, _name: any, item: any) => [
                        `${val} 人 (${item?.payload?.pct ?? 0}%)`,
                        item?.payload?.fullLabel ?? '',
                      ]}
                    />
                    <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={22}>
                      {(q11Stat?.options ?? []).map((opt, i) => (
                        <Cell key={opt.code} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Q12 Employment vs Entrepreneurship Pie Chart */}
            <div className="lg:col-span-5 rounded-2xl bg-white border border-[#DCE5F0] p-5">
              <h3 className="text-sm font-semibold text-[#16253A] mb-1">
                第12题：返乡就业与创业方向占比
              </h3>
              <p className="text-xs text-[#6A7E94] mb-4">
                选 A 进入第15–19题，选 B 进入第20–24题
              </p>
              {analytics.totalResponses === 0 ? (
                <div className="h-64 flex items-center justify-center text-xs text-[#8093A8]">
                  暂无作答数据
                </div>
              ) : (
                <div className="h-64 w-full flex flex-col items-center">
                  <ResponsiveContainer width="100%" height="80%">
                    <PieChart>
                      <Pie
                        data={intentPieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={78}
                        paddingAngle={3}
                      >
                        {intentPieData.map((entry, idx) => (
                          <Cell
                            key={entry.name}
                            fill={CHART_COLORS[idx % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip formatter={(val: any) => [`${val} 人`, '人数']} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="flex flex-wrap justify-center gap-3 text-xs text-[#445870]">
                    {intentPieData.map((item, idx) => (
                      <span key={item.name} className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        <span>
                          {item.name}：{item.value}人
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Q8 Current Income */}
            <div className="lg:col-span-6 rounded-2xl bg-white border border-[#DCE5F0] p-5">
              <h3 className="text-sm font-semibold text-[#16253A] mb-1">
                第8题：当前外出月均收入水平
              </h3>
              <p className="text-xs text-[#6A7E94] mb-4">
                共 {q8Stat?.answeredCount ?? 0} 人作答
              </p>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(q8Stat?.options ?? []).map((o) => ({
                      name: o.label.replace('元', ''),
                      count: o.count,
                      pct: o.percentage,
                    }))}
                    margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8EFF7" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#465A72' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: any, _n: any, item: any) => [
                        `${val} 人 (${item?.payload?.pct ?? 0}%)`,
                        '当前月收入',
                      ]}
                    />
                    <Bar dataKey="count" fill="#2E74C9" radius={[6, 6, 0, 0]} barSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Q16 Expected Return Salary */}
            <div className="lg:col-span-6 rounded-2xl bg-white border border-[#DCE5F0] p-5">
              <h3 className="text-sm font-semibold text-[#16253A] mb-1">
                第16题：返乡就业期望月均薪资（就业分支）
              </h3>
              <p className="text-xs text-[#6A7E94] mb-4">
                共 {q16Stat?.answeredCount ?? 0} 位意向就业人员作答
              </p>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={(q16Stat?.options ?? []).map((o) => ({
                      name: o.label.replace('元', ''),
                      count: o.count,
                      pct: o.percentage,
                    }))}
                    margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8EFF7" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#465A72' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip
                      formatter={(val: any, _n: any, item: any) => [
                        `${val} 人 (${item?.payload?.pct ?? 0}%)`,
                        '期望薪资',
                      ]}
                    />
                    <Bar dataKey="count" fill="#c58b32" radius={[6, 6, 0, 0]} barSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Complete All-Questions Breakdown */}
          <div className="space-y-5">
            <h2 className="font-editorial text-lg font-bold text-[#16253A]">
              全量题目选项分布明细（Q1–Q27）
            </h2>

            {SURVEY_SECTIONS.map((sec) => {
              const secStats = analytics.questionStats.filter((q) => q.sectionId === sec.id);
              if (secStats.length === 0) return null;
              return (
                <div key={sec.id} className="space-y-3">
                  <h3 className="text-sm font-semibold text-[#1B5AA6] flex items-center gap-2">
                    <span className="w-1 h-4 rounded-full bg-[#1B5AA6]" />
                    <span>
                      {sec.roman}、{sec.title}
                    </span>
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {secStats.map((stat) => (
                      <div
                        key={stat.id}
                        className="rounded-2xl bg-white border border-[#DCE5F0] p-4 sm:p-5"
                      >
                        <div className="flex items-start justify-between gap-2 mb-3">
                          <h4 className="text-sm font-semibold text-[#1A293D] leading-snug">
                            Q{stat.number}. {stat.title}
                            <span className="ml-1.5 text-[11px] font-normal text-[#6E8197]">
                              [{stat.type === 'multiple' ? '多选' : '单选'}]
                            </span>
                          </h4>
                          <span className="text-xs text-[#63778E] shrink-0 tabular-nums">
                            {stat.answeredCount}人答
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {stat.options.map((opt) => (
                            <div key={opt.code} className="space-y-1">
                              <div className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="text-[#30445B] leading-snug">
                                  <strong className="text-[#1B5AA6] mr-1">{opt.code}.</strong>
                                  {opt.label}
                                </span>
                                <span className="shrink-0 tabular-nums text-[#556980] font-medium">
                                  {opt.count} ({opt.percentage.toFixed(1)}%)
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-[#E8EFF7] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#1B5AA6] transition-all"
                                  style={{ width: `${Math.min(100, opt.percentage)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {stat.otherEntries.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-[#EBF1F8] text-xs text-[#546880]">
                            <span className="font-semibold text-[#1B5AA6]">其他补充：</span>
                            {stat.otherEntries.join('；')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Q28 Open Suggestions */}
          <div className="rounded-2xl bg-white border border-[#DCE5F0] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquareText className="w-4 h-4 text-[#1B5AA6]" />
                <h3 className="text-sm font-semibold text-[#16253A]">
                  第28题：受访者开放意见与建议（共 {analytics.suggestions.length} 条，有效建言{' '}
                  {effectiveSuggestions.length} 条）
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 text-xs text-[#546880] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hideNoiseSuggestions}
                    onChange={(e) => setHideNoiseSuggestions(e.target.checked)}
                    className="rounded border-[#B9CDE4] text-[#1B5AA6]"
                  />
                  <span>过滤“无/暂无”等无效回复（{noiseSuggestions.length} 条）</span>
                </label>

                <button
                  type="button"
                  onClick={() => handleAnalyzeSuggestions(Boolean(aiAnalysis))}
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
                      ? 'AI 归纳中...'
                      : aiAnalysis
                        ? '重新 AI 提炼要点'
                        : 'AI 智能归纳要点'}
                  </span>
                </button>
              </div>
            </div>

            {aiAnalysis && (
              <div className="rounded-xl bg-[#F6FAFF] border border-[#CFE0F4] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B5AA6]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>大模型核心建言归纳（{aiAnalysis.themes.length} 项重点）</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('report')}
                    className="text-xs font-medium text-[#1B5AA6] hover:underline cursor-pointer"
                  >
                    在正式 PDF 报告中查看完整版 →
                  </button>
                </div>
                {aiAnalysis.overallSummary && (
                  <p className="text-xs text-[#2B3E54] leading-relaxed">
                    {aiAnalysis.overallSummary}
                  </p>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {aiAnalysis.themes.map((theme, idx) => (
                    <div
                      key={`${theme.title}-${idx}`}
                      className="rounded-lg bg-white border border-[#DCE7F5] p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#16253A]">
                          {idx + 1}. {theme.title}
                        </span>
                        <span className="text-[11px] font-medium text-[#1B5AA6] bg-[#EEF5FD] px-2 py-0.5 rounded-full shrink-0 tabular-nums">
                          {theme.sharePct.toFixed(1)}%
                        </span>
                      </div>
                      <p className="text-xs text-[#4C6078] leading-relaxed">{theme.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {displayedSuggestions.length === 0 ? (
              <p className="text-xs text-[#7A8DA2]">暂无符合条件的开放建议。</p>
            ) : (
              <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
                {displayedSuggestions.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#F8FAFC] border border-[#E1E9F3] px-4 py-3 text-sm text-[#24354A]"
                  >
                    <p className="leading-relaxed whitespace-pre-wrap">{item.text}</p>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-[#7A8DA2] tabular-nums">
                      <span>回执：{item.receiptCode}</span>
                      <span>{formatBeijingDateTime(item.submittedAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Responses & Export */}
      {activeTab === 'responses' && (
        <div className="space-y-5">
          {/* Export Bar */}
          <div className="rounded-2xl bg-white border border-[#DCE5F0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#16253A]">
                原始答卷导出（标准 Q1–Q28 结构）
              </h2>
              <p className="text-xs text-[#63778E] mt-0.5">
                共 {responses.length} 条记录。条件跳过的题目自动留空，“其他”选项补充内容自动拼接呈现。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleExport('excel')}
                disabled={exportingType !== null}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B5AA6] text-white text-sm font-semibold hover:bg-[#144684] disabled:opacity-50 transition-colors shadow-sm cursor-pointer"
              >
                {exportingType === 'excel' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4" />
                )}
                <span>导出 Excel (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => handleExport('csv')}
                disabled={exportingType !== null}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#1B5AA6] text-[#1B5AA6] bg-white text-sm font-semibold hover:bg-[#EAF2FC] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {exportingType === 'csv' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>导出 CSV (.csv)</span>
              </button>
            </div>
          </div>

          {/* Responses Table */}
          <div className="rounded-2xl bg-white border border-[#DCE5F0] overflow-hidden">
            {responses.length === 0 ? (
              <div className="py-16 text-center text-sm text-[#72859B]">
                暂无回收答卷。您可在问卷首页试填一条或扫码测试，提交后将实时显示在这里。
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="bg-[#F1F6FC] text-[#4C6078] text-xs border-b border-[#DCE5F0]">
                        <th className="px-4 py-3 text-left font-semibold">回执编号</th>
                        <th className="px-4 py-3 text-left font-semibold">提交时间</th>
                        <th className="px-4 py-3 text-left font-semibold">返乡意愿 (Q11)</th>
                        <th className="px-4 py-3 text-left font-semibold">就业/创业 (Q12)</th>
                        <th className="px-4 py-3 text-right font-semibold">耗时</th>
                        <th className="px-4 py-3 text-right font-semibold">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EFF7] tabular-nums">
                      {pagedResponses.map((r) => (
                        <tr key={r.id} className="hover:bg-[#F7FAFD] transition-colors">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-[#1B5AA6]">
                            {r.receiptCode}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#4B5F77] whitespace-nowrap">
                            {formatBeijingDateTime(r.submittedAt)}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#223348]">
                            {formatAnswerForDisplay(
                              SURVEY_QUESTIONS[10],
                              r.answers as SurveyAnswers,
                              r.otherTexts as SurveyOtherTexts
                            ) || '-'}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span
                              className={clsx(
                                'inline-flex px-2 py-0.5 rounded-full font-medium',
                                r.answers.q12 === 'A'
                                  ? 'bg-[#EAF2FC] text-[#1B5AA6]'
                                  : r.answers.q12 === 'B'
                                    ? 'bg-[#fdf5e6] text-[#9d6a1a]'
                                    : 'bg-[#EEF2F7] text-[#5B6F86]'
                              )}
                            >
                              {formatAnswerForDisplay(
                                SURVEY_QUESTIONS[11],
                                r.answers as SurveyAnswers,
                                r.otherTexts as SurveyOtherTexts
                              ) || '-'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-right text-[#5E7289]">
                            {r.durationSeconds}秒
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedResponseId(r.id)}
                              className={clsx(
                                'text-xs font-semibold text-[#1B5AA6] hover:underline cursor-pointer',
                                !isShareMode && 'mr-3'
                              )}
                            >
                              查看详情
                            </button>
                            {!isShareMode && (
                              <button
                                type="button"
                                disabled={deletingId === r.id}
                                onClick={() => handleDelete(r)}
                                className="text-xs text-[#c43d3b] hover:underline inline-flex items-center gap-0.5 disabled:opacity-40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{deletingId === r.id ? '删除中...' : '删除'}</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div className="px-4 py-3 border-t border-[#E2EAF4] flex items-center justify-between text-xs text-[#5A6E85]">
                    <span className="tabular-nums">
                      第 {safePage} / {totalPages} 页（共 {responses.length} 条）
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1 rounded-lg border border-[#CCD9E8] disabled:opacity-40 hover:bg-[#EEF4FC] cursor-pointer"
                      >
                        上一页
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="px-3 py-1 rounded-lg border border-[#CCD9E8] disabled:opacity-40 hover:bg-[#EEF4FC] cursor-pointer"
                      >
                        下一页
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Formal Leadership Report (PDF Export) */}
      {activeTab === 'report' && (
        <FormalReportView
          analytics={analytics}
          aiAnalysis={aiAnalysis}
          aiLoading={aiLoading}
          aiStale={aiStale}
          aiError={aiError}
          onAnalyzeSuggestions={handleAnalyzeSuggestions}
        />
      )}

      {/* TAB 4: QR Code & Distribution Poster */}
      {activeTab === 'qrcode' && <QrCodePosterPanel onToast={showToast} />}

      {/* Response Detail Modal */}
      {selectedResponse && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSelectedResponseId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#D3DFEC] shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#DFE8F2] flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-[#16253A]">
                  答卷明细 ·{' '}
                  <span className="font-mono text-[#1B5AA6]">{selectedResponse.receiptCode}</span>
                </h3>
                <p className="text-xs text-[#697D93] mt-0.5 tabular-nums">
                  提交时间：{formatBeijingDateTime(selectedResponse.submittedAt)} · 耗时{' '}
                  {selectedResponse.durationSeconds} 秒
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResponseId(null)}
                className="p-1.5 rounded-lg hover:bg-[#EDF3FA] text-[#5D7188] cursor-pointer"
                aria-label="关闭弹窗"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {SURVEY_QUESTIONS.map((q) => {
                const formatted = formatAnswerForDisplay(
                  q,
                  selectedResponse.answers as SurveyAnswers,
                  selectedResponse.otherTexts as SurveyOtherTexts
                );
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-[#E5EDF6] bg-[#F8FAFC] px-4 py-3 text-sm"
                  >
                    <p className="text-xs font-semibold text-[#4E627A] mb-1">
                      Q{q.number}. {q.title}
                    </p>
                    <p
                      className={clsx(
                        'text-[#1A293D] whitespace-pre-wrap',
                        !formatted && 'text-[#96A7BA] italic text-xs'
                      )}
                    >
                      {formatted || '（条件跳过 / 未填写）'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

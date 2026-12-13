'use client';

import { useSearchParams } from 'next/navigation';
import {
    X,
    Building2,
    MapPin,
    User,
    Phone,
    TrendingUp,
    AlertCircle,
    Users,
    ArrowUpRight,
    ArrowDownRight,
    Calendar,
    Activity,
    Zap,
} from 'lucide-react';
import {
    ResponsiveContainer,
    ComposedChart,
    Line,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
} from 'recharts';
import { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
    fetchCompanyHistoryAction,
    revealCompanyPhoneAction,
    type SecuredCompanyHistoryResponse,
} from '@/app/actions';
import { CompanyHistoryRecord } from '@/lib/data';
import { GOV_CHART_COLORS, GOV_AXIS_STYLE, GOV_TOOLTIP_STYLE, computeBalancedStockAxis, nonZeroBarMinSize } from '@/lib/chart-theme';
import { PolicyBadge, ChartUnitBadge } from '@/components/ui/GovPrimitives';
import { SecurityWatermark } from '@/components/ui/SecurityWatermark';
import clsx from 'clsx';

export const ENTERPRISE_MODAL_EVENT = 'etm:enterprise-modal-change';

/**
 * 0ms 瞬开企业档案弹窗：仅通过 History API 同步 ?company= 参数并通知已挂载的 EnterpriseDetailModal，
 * 不触发 Next.js force-dynamic 整页服务端重算、不丢失当前筛选/滚动位置、不闪回底层页面。
 */
export function openEnterpriseModal(companyName: string) {
    if (typeof window === 'undefined' || !companyName) return;
    const url = new URL(window.location.href);
    const current = url.searchParams.get('company');
    url.searchParams.set('company', companyName);
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    if (current === companyName) {
        window.history.replaceState(window.history.state, '', nextUrl);
    } else {
        window.history.pushState(window.history.state, '', nextUrl);
    }
    window.dispatchEvent(
        new CustomEvent(ENTERPRISE_MODAL_EVENT, { detail: { company: companyName } })
    );
}

/**
 * 关闭企业档案弹窗并清理 URL 中的 ?company= 参数（保留其余筛选参数、不触发整页重刷）。
 */
export function closeEnterpriseModal() {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('company')) {
        url.searchParams.delete('company');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState(window.history.state, '', nextUrl);
    }
    window.dispatchEvent(
        new CustomEvent(ENTERPRISE_MODAL_EVENT, { detail: { company: null } })
    );
}

/**
 * 供 Server Component（如首页 app/page.tsx）直接使用的企业档案触发链接：
 * - 普通左键：0ms 瞬开弹窗，保留当前筛选参数且零整页重刷
 * - Cmd/Ctrl/中键：保留原生 <a> 行为在新标签页打开
 */
export function EnterpriseDetailTrigger({
    name,
    href,
    title,
    className,
    children,
}: {
    name: string;
    href?: string;
    title?: string;
    className?: string;
    children: React.ReactNode;
}) {
    const fallbackHref = href || `?company=${encodeURIComponent(name)}`;
    return (
        <a
            href={fallbackHref}
            title={title ?? name}
            className={className}
            onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                    return;
                }
                e.preventDefault();
                openEnterpriseModal(name);
            }}
        >
            {children}
        </a>
    );
}

export function EnterpriseDetailModal({ data: initialData }: { data: any }) {
    const searchParams = useSearchParams();
    const urlCompanyParam = searchParams.get('company');

    const [activeCompanyName, setActiveCompanyName] = useState<string | null>(urlCompanyParam);
    const [companyData, setCompanyData] = useState<SecuredCompanyHistoryResponse | null>(null);
    const [selectedYear, setSelectedYear] = useState<string>('');
    const [isLoadingHistory, setIsLoadingHistory] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const [revealedPhone, setRevealedPhone] = useState<string | null>(null);
    const [revealingPhone, setRevealingPhone] = useState(false);
    const [phoneError, setPhoneError] = useState<string | null>(null);
    const reqSeqRef = useRef(0);

    // 同步来自服务端路由 / Next Router 变更的 ?company= 参数
    useEffect(() => {
        setActiveCompanyName(urlCompanyParam);
    }, [urlCompanyParam]);

    // 监听 0ms 客户端事件与浏览器前进/后退（popstate）
    useEffect(() => {
        const handleCustomEvent = (event: Event) => {
            const detail = (event as CustomEvent<{ company: string | null }>).detail;
            setActiveCompanyName(detail?.company || null);
        };
        const handlePopState = () => {
            const params = new URLSearchParams(window.location.search);
            setActiveCompanyName(params.get('company'));
        };
        window.addEventListener(ENTERPRISE_MODAL_EVENT, handleCustomEvent);
        window.addEventListener('popstate', handlePopState);
        return () => {
            window.removeEventListener(ENTERPRISE_MODAL_EVENT, handleCustomEvent);
            window.removeEventListener('popstate', handlePopState);
        };
    }, []);

    useEffect(() => {
        const checkMobile = () => setIsMobile(window.innerWidth < 768);
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    const availableYears = useMemo(() => {
        if (!companyData?.history.length) return [];
        const years = new Set(companyData.history.map(d => d.report_month.substring(0, 4)));
        return Array.from(years).sort();
    }, [companyData]);

    const companyName = activeCompanyName;
    const isOpen = !!companyName;
    const modalRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const seq = ++reqSeqRef.current;
        setRevealedPhone(null);
        setRevealingPhone(false);
        setPhoneError(null);

        if (!isOpen || !companyName) {
            setCompanyData(null);
            setSelectedYear('');
            setIsLoadingHistory(false);
            return;
        }

        // 切换企业时立即清空上一家缓存，杜绝旧企业数据闪现
        setCompanyData(null);
        setSelectedYear('');
        setIsLoadingHistory(true);

        fetchCompanyHistoryAction(companyName)
            .then((response: SecuredCompanyHistoryResponse) => {
                if (seq !== reqSeqRef.current) return;
                setCompanyData(response);
                if (response.history.length > 0) {
                    const years = Array.from(
                        new Set(response.history.map((d: CompanyHistoryRecord) => d.report_month.substring(0, 4)))
                    ).sort();
                    setSelectedYear(years[years.length - 1]);
                }
            })
            .finally(() => {
                if (seq === reqSeqRef.current) {
                    setIsLoadingHistory(false);
                }
            });
    }, [isOpen, companyName]);

    const currentYearData = useMemo(() => {
        if (!companyData?.history.length) return [];
        return companyData.history.filter(d => d.report_month.startsWith(selectedYear));
    }, [companyData, selectedYear]);

    const prevYearData = useMemo(() => {
        if (!companyData?.history.length || selectedYear === availableYears[0]) return [];
        const prevYear = String(Number(selectedYear) - 1);
        return companyData.history.filter(d => d.report_month.startsWith(prevYear));
    }, [companyData, selectedYear, availableYears]);

    const stats = useMemo(() => {
        const currentRecruited = currentYearData.reduce((sum, d) => sum + (d.recruited_new || 0), 0);
        const currentResigned = currentYearData.reduce((sum, d) => sum + (d.resigned_total || 0), 0);
        const currentNetGrowth = currentRecruited - currentResigned;
        const maxShortage = Math.max(...currentYearData.map(d => d.shortage_total || 0), 0);
        const prevRecruited = prevYearData.reduce((sum, d) => sum + (d.recruited_new || 0), 0);
        const prevResigned = prevYearData.reduce((sum, d) => sum + (d.resigned_total || 0), 0);

        const calcYoY = (curr: number, prev: number) => {
            if (!prev || isNaN(prev) || isNaN(curr)) return null;
            return (((curr - prev) / prev) * 100).toFixed(1);
        };

        return {
            netGrowth: isNaN(currentNetGrowth) ? 0 : currentNetGrowth,
            totalRecruited: isNaN(currentRecruited) ? 0 : currentRecruited,
            totalResigned: isNaN(currentResigned) ? 0 : currentResigned,
            maxShortage: isNaN(maxShortage) || maxShortage === -Infinity ? 0 : maxShortage,
            yoyRecruited: calcYoY(currentRecruited, prevRecruited),
            yoyResigned: calcYoY(currentResigned, prevResigned),
        };
    }, [currentYearData, prevYearData]);

    const chartData = useMemo(() => {
        return Array.from({ length: 12 }, (_, i) => {
            const monthStr = String(i + 1).padStart(2, '0');
            const currentRecord = currentYearData.find(d => d.report_month.substring(5, 7) === monthStr);
            const prevRecord = prevYearData.find(d => d.report_month.substring(5, 7) === monthStr);

            return {
                month: isMobile ? `${i + 1}月` : `${monthStr}月`,
                rawMonth: monthStr,
                employees: currentRecord?.employees_total,
                employees_prev: prevRecord?.employees_total,
                shortage: currentRecord?.shortage_total,
                recruited: currentRecord?.recruited_new,
                resigned: currentRecord?.resigned_total,
                net_growth: (currentRecord?.recruited_new || 0) - (currentRecord?.resigned_total || 0),
            };
        });
    }, [currentYearData, prevYearData, isMobile]);

    const profilingTags = useMemo(() => {
        const tags = [];
        if (
            stats.netGrowth > 0 &&
            (currentYearData[0]?.employees_total || 0) > 0 &&
            stats.netGrowth / currentYearData[0].employees_total > 0.05
        ) {
            tags.push({ label: '稳岗扩岗', color: 'bg-teal-500/20 text-teal-100 border border-teal-400/30', icon: TrendingUp });
        }
        if (stats.totalResigned > stats.totalRecruited * 1.2) {
            tags.push({ label: '流失偏高', color: 'bg-rose-500/20 text-rose-100 border border-rose-400/30', icon: AlertCircle });
        }
        const recruited = currentYearData.map(d => d.recruited_new);
        if (recruited.length > 0) {
            const max = Math.max(...recruited);
            const mean = recruited.reduce((a, b) => a + b, 0) / recruited.length;
            if (max > mean * 2.5) {
                tags.push({ label: '季节性招工', color: 'bg-amber-500/20 text-amber-100 border border-amber-400/30', icon: Zap });
            }
        }
        return tags;
    }, [stats, currentYearData]);

    const handleClose = useCallback(() => {
        closeEnterpriseModal();
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') handleClose();
        };
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        window.addEventListener('keydown', handleEsc);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener('keydown', handleEsc);
        };
    }, [isOpen, handleClose]);

    if (!isOpen || !companyName) return null;

    const matchedInitialInfo =
        initialData?.info && initialData.info.name === companyName ? initialData.info : null;

    const companyInfo = companyData?.info ||
        matchedInitialInfo || {
            name: companyName,
            industry: '加载中…',
            town: '加载中…',
            contact_person: null,
            contact_phone: null,
        };

    const chartMargin = isMobile
        ? { top: 5, right: 16, left: 0, bottom: 0 }
        : { top: 10, right: 16, left: 4, bottom: 0 };

    const leftAxisScale = computeBalancedStockAxis(
        chartData.flatMap((d) => [d.employees, d.employees_prev])
    );

    return (
        <div
            className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-slate-950/60 backdrop-blur-xs animate-in"
            onClick={handleClose}
        >
            <div
                ref={modalRef}
                role="dialog"
                aria-modal="true"
                aria-label={`${companyInfo.name} 用工监测档案`}
                className="bg-white w-full md:max-w-5xl max-h-[94vh] md:max-h-[90vh] rounded-t-2xl md:rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-slate-200 zoom-in-95"
                onClick={e => e.stopPropagation()}
            >
                {/* Royal Blue Modal Header */}
                <div className="bg-blue-900 text-white px-4 pt-4 md:px-6 md:pt-6 border-b-4 border-amber-500 shrink-0">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500 text-blue-950">
                                    重点企业档案
                                </span>
                                <h2 className="text-lg md:text-2xl font-bold truncate">{companyInfo.name}</h2>
                                {profilingTags.map((tag, i) => (
                                    <span
                                        key={i}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-full font-medium ${tag.color}`}
                                    >
                                        <tag.icon size={12} />
                                        {tag.label}
                                    </span>
                                ))}
                            </div>
                            <div className="flex items-center gap-3 md:gap-5 mt-2.5 text-blue-100 text-xs md:text-sm flex-wrap">
                                <div className="flex items-center gap-1.5">
                                    <Building2 size={14} className="text-amber-400" />
                                    <span>{companyInfo.industry}</span>
                                    <PolicyBadge industry={companyInfo.industry} className="bg-white/15! text-white! border-white/25!" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <MapPin size={14} className="text-amber-400" />
                                    <span>{companyInfo.town}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <User size={14} className="text-amber-400" />
                                    <span>联络员：{companyInfo.contact_person || '未登记'}</span>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    <Phone size={14} className="text-amber-400" />
                                    {revealedPhone ? (
                                        <span className="inline-flex items-center gap-2">
                                            <a
                                                href={`tel:${revealedPhone}`}
                                                className="gov-num text-white hover:underline underline-offset-4 font-semibold"
                                            >
                                                {revealedPhone}
                                            </a>
                                            <button
                                                type="button"
                                                onClick={() => setRevealedPhone(null)}
                                                className="text-[11px] px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-blue-100 transition-colors cursor-pointer"
                                            >
                                                隐藏
                                            </button>
                                        </span>
                                    ) : companyInfo.contact_phone && companyInfo.contact_phone !== '未登记' ? (
                                        <span className="inline-flex items-center gap-2">
                                            <span className="gov-num text-blue-100">{companyInfo.contact_phone}</span>
                                            {companyInfo.canRevealPhone && (
                                                <button
                                                    type="button"
                                                    disabled={revealingPhone}
                                                    onClick={async () => {
                                                        setRevealingPhone(true);
                                                        setPhoneError(null);
                                                        try {
                                                            const res = await revealCompanyPhoneAction(companyInfo.name);
                                                            if (res.phone) {
                                                                setRevealedPhone(res.phone);
                                                            } else if (res.error) {
                                                                setPhoneError(res.error);
                                                            }
                                                        } finally {
                                                            setRevealingPhone(false);
                                                        }
                                                    }}
                                                    className="text-[11px] px-2 py-0.5 rounded bg-amber-500/90 hover:bg-amber-400 text-blue-950 font-semibold transition-colors cursor-pointer disabled:opacity-60"
                                                >
                                                    {revealingPhone ? '读取中…' : '查看完整号码'}
                                                </button>
                                            )}
                                            {phoneError && (
                                                <span className="text-[11px] text-amber-300 font-medium">
                                                    {phoneError}
                                                </span>
                                            )}
                                        </span>
                                    ) : (
                                        <span>未登记</span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <button
                            aria-label="关闭弹窗"
                            onClick={handleClose}
                            className="p-2 hover:bg-white/10 rounded-full transition-colors shrink-0"
                        >
                            <X size={22} className="text-blue-200 hover:text-white" />
                        </button>
                    </div>

                    {/* Year Selector Tabs */}
                    <div className="flex mt-4 md:mt-5 gap-1.5 overflow-x-auto">
                        {availableYears.map(year => (
                            <button
                                key={year}
                                onClick={() => setSelectedYear(year)}
                                className={clsx(
                                    'gov-num px-3.5 md:px-4 py-2 text-xs md:text-sm font-semibold rounded-t-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0',
                                    selectedYear === year
                                        ? 'bg-[#F8FAFC] text-blue-950'
                                        : 'text-blue-200 hover:text-white hover:bg-white/10'
                                )}
                            >
                                <Calendar size={14} />
                                {year}年度
                            </button>
                        ))}
                    </div>
                </div>

                {/* Scrollable Body */}
                <div className="overflow-y-auto p-4 md:p-6 space-y-5 bg-[#F8FAFC] flex-1 relative">
                    <SecurityWatermark mode="absolute" />
                    {isLoadingHistory && !companyData ? (
                        <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
                            <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
                            <p className="text-sm font-medium">正在加载「{companyName}」用工监测档案…</p>
                        </div>
                    ) : companyData?.quotaBlocked ? (
                        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 md:p-8 text-center space-y-2 my-6">
                            <AlertCircle className="w-9 h-9 text-amber-600 mx-auto" />
                            <h3 className="text-base md:text-lg font-bold text-amber-950">
                                单企历史明细安全保护提示
                            </h3>
                            <p className="text-sm text-amber-800 max-w-lg mx-auto leading-relaxed">
                                {companyData.quotaMessage ||
                                    '当前账号调阅不同企业历史明细次数已达安全上限，宏观大盘与研究报告仍可正常浏览。'}
                            </p>
                        </div>
                    ) : (
                        <>
                    {/* Stats Grid */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                        <StatCard
                            label="年度用工净增"
                            value={stats.netGrowth > 0 ? `+${stats.netGrowth}` : stats.netGrowth}
                            unit="人"
                            icon={<TrendingUp size={18} className={stats.netGrowth >= 0 ? 'text-emerald-600' : 'text-rose-600'} />}
                            trend={stats.netGrowth >= 0 ? 'positive' : 'negative'}
                            sub="当年新招减流失"
                        />
                        <StatCard
                            label="年度缺工峰值"
                            value={stats.maxShortage}
                            unit="人"
                            icon={<AlertCircle size={18} className="text-rose-500" />}
                            sub="单月最高紧缺数"
                            valueClass="text-rose-600"
                        />
                        <StatCard
                            label="年度累计新招"
                            value={stats.totalRecruited}
                            unit="人"
                            icon={<ArrowUpRight size={18} className="text-blue-600" />}
                            yoy={stats.yoyRecruited}
                            compact={isMobile}
                        />
                        <StatCard
                            label="年度累计流失"
                            value={stats.totalResigned}
                            unit="人"
                            icon={<ArrowDownRight size={18} className="text-amber-500" />}
                            yoy={stats.yoyResigned}
                            inverseTrend
                            compact={isMobile}
                        />
                    </div>

                    {/* Chart 1: Employment Comparison */}
                    <div className="bg-white p-4 md:p-6 rounded-xl shadow-xs border border-slate-200/90">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
                            <h3 className="text-base md:text-lg font-bold text-slate-900 flex items-center gap-2">
                                <Activity className="text-blue-600" size={18} />
                                <span>在岗规模与缺工月度走势（含上年同期对比）</span>
                            </h3>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                                <span className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: GOV_CHART_COLORS.employment }} />
                                    {selectedYear}年在岗
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: GOV_CHART_COLORS.baseline }} />
                                    {selectedYear ? parseInt(selectedYear) - 1 : ''}年在岗
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: GOV_CHART_COLORS.shortage }} />
                                    当月缺工
                                </span>
                                <ChartUnitBadge text="单位：人" />
                            </div>
                        </div>

                        <div style={{ width: '100%', height: isMobile ? 230 : 300 }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={chartData} margin={chartMargin}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                                    <XAxis
                                        dataKey="month"
                                        tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                                        axisLine={{ stroke: '#CBD5E1' }}
                                        tickLine={false}
                                        interval={isMobile ? 1 : 0}
                                    />
                                    <YAxis
                                        yAxisId="left"
                                        domain={leftAxisScale.domain}
                                        ticks={leftAxisScale.ticks}
                                        tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                                        axisLine={false}
                                        tickLine={false}
                                        width={isMobile ? 42 : 50}
                                        allowDecimals={false}
                                    />
                                    <YAxis
                                        yAxisId="right"
                                        orientation="right"
                                        domain={[0, 'auto']}
                                        allowDecimals={false}
                                        tick={{ fontSize: 11, fill: '#B91C1C' }}
                                        axisLine={false}
                                        tickLine={false}
                                        width={isMobile ? 28 : 36}
                                    />
                                    <Tooltip content={<CustomTooltip />} />

                                    <Line
                                        yAxisId="left"
                                        type="monotone"
                                        dataKey="employees_prev"
                                        stroke={GOV_CHART_COLORS.baseline}
                                        strokeWidth={2}
                                        strokeDasharray="4 4"
                                        dot={false}
                                        name={`${selectedYear ? parseInt(selectedYear) - 1 : ''}年在岗`}
                                    />
                                    <Line
                                        yAxisId="left"
                                        type="monotone"
                                        dataKey="employees"
                                        stroke={GOV_CHART_COLORS.employment}
                                        strokeWidth={isMobile ? 2.2 : 3}
                                        dot={isMobile ? false : { r: 4, strokeWidth: 2, fill: '#fff', stroke: GOV_CHART_COLORS.employment }}
                                        activeDot={{ r: 5 }}
                                        name={`${selectedYear}年在岗`}
                                    />
                                    <Bar
                                        yAxisId="right"
                                        dataKey="shortage"
                                        fill={GOV_CHART_COLORS.shortage}
                                        name="当月缺工"
                                        barSize={isMobile ? 6 : 10}
                                        minPointSize={nonZeroBarMinSize}
                                        radius={[2, 2, 0, 0]}
                                        fillOpacity={0.85}
                                    />
                                </ComposedChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* Chart 2: Flux */}
                    <div className="bg-white p-4 md:p-6 rounded-xl shadow-xs border border-slate-200/90">
                        <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-slate-100">
                            <h3 className="text-base md:text-lg font-bold text-slate-900 flex items-center gap-2">
                                <Users className="text-blue-600" size={18} />
                                <span>月度新招与流失动态（{selectedYear}年）</span>
                            </h3>
                            <ChartUnitBadge text="单位：人" />
                        </div>
                        <div style={{ width: '100%', height: isMobile ? 190 : 250 }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={chartData} stackOffset="sign">
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GOV_AXIS_STYLE.gridStroke} />
                                    <XAxis
                                        dataKey="month"
                                        tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                                        axisLine={{ stroke: '#CBD5E1' }}
                                        tickLine={false}
                                        interval={isMobile ? 1 : 0}
                                    />
                                    <YAxis
                                        allowDecimals={false}
                                        tick={isMobile ? GOV_AXIS_STYLE.tickMobile : GOV_AXIS_STYLE.tick}
                                        axisLine={false}
                                        tickLine={false}
                                        width={isMobile ? 32 : 44}
                                    />
                                    <Tooltip content={<CustomTooltip />} />
                                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
                                    <Bar
                                        dataKey="recruited"
                                        name="本月新招"
                                        fill={GOV_CHART_COLORS.recruited}
                                        barSize={isMobile ? 10 : 18}
                                        minPointSize={nonZeroBarMinSize}
                                        radius={[3, 3, 0, 0]}
                                    />
                                    <Bar
                                        dataKey="resigned"
                                        name="本月流失"
                                        fill={GOV_CHART_COLORS.turnover}
                                        barSize={isMobile ? 10 : 18}
                                        minPointSize={nonZeroBarMinSize}
                                        radius={[3, 3, 0, 0]}
                                    />
                                    <Line
                                        type="monotone"
                                        dataKey="net_growth"
                                        name="当月净增"
                                        stroke={GOV_CHART_COLORS.employment}
                                        strokeWidth={2.5}
                                        dot={false}
                                    />
                                </ComposedChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                        </>
                    )}
                </div>
            </div>
            <div className="absolute inset-0 -z-10" onClick={handleClose} />
        </div>
    );
}

function StatCard({
    label,
    value,
    unit,
    icon,
    sub,
    trend,
    yoy,
    inverseTrend,
    compact,
    valueClass,
}: any) {
    return (
        <div className="p-4 rounded-xl bg-white border border-slate-100 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-600 mb-1.5">
                <span className="text-xs md:text-sm font-semibold">{label}</span>
                {icon}
            </div>
            <div>
                <div
                    className={clsx(
                        'gov-num text-xl md:text-2xl font-bold tracking-tight',
                        valueClass || {
                            'text-teal-700': trend === 'positive',
                            'text-rose-700': trend === 'negative',
                            'text-slate-900': !trend,
                        }
                    )}
                >
                    {typeof value === 'number' ? value.toLocaleString() : value}
                    <span className="text-xs font-medium text-slate-500 ml-1">{unit}</span>
                </div>

                <div className="flex items-center justify-between mt-1.5 gap-1">
                    {sub && <div className="text-xs text-slate-500">{sub}</div>}
                    {yoy && (
                        <div
                            className={clsx(
                                'gov-num text-xs font-semibold flex items-center',
                                Number(yoy) > 0
                                    ? inverseTrend
                                        ? 'text-rose-700'
                                    : 'text-teal-700'
                                    : Number(yoy) < 0
                                      ? inverseTrend
                                          ? 'text-teal-700'
                                          : 'text-rose-700'
                                      : 'text-slate-500'
                            )}
                        >
                            {!isNaN(Number(yoy)) ? (
                                <>
                                    {Number(yoy) > 0 ? '↑' : Number(yoy) < 0 ? '↓' : ''} {Math.abs(Number(yoy))}%
                                </>
                            ) : (
                                '—'
                            )}
                            {!compact && <span className="text-slate-500 font-normal ml-0.5">同比</span>}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
        return (
            <div style={GOV_TOOLTIP_STYLE}>
                <p className="font-bold text-slate-900 mb-1.5 border-b border-slate-200 pb-1 text-xs">{label}</p>
                {payload.map((entry: any, index: number) => (
                    <div key={index} className="flex items-center justify-between gap-4 mb-0.5 last:mb-0 text-xs">
                        <span className="flex items-center gap-1.5 text-slate-600">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                            {entry.name}
                        </span>
                        <span className="gov-num font-bold text-slate-900">
                            {entry.value !== undefined && entry.value !== null ? Number(entry.value).toLocaleString() : '—'} 人
                        </span>
                    </div>
                ))}
            </div>
        );
    }
    return null;
};

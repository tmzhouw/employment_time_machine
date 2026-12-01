'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
    Sparkles,
    Loader2,
    RefreshCw,
    AlertCircle,
    Pencil,
    Check,
    X,
    CheckCircle2,
} from 'lucide-react';
import type { ReportPeriodDescriptor, QuarterlyBreakdownRow } from '@/lib/report-engine';
import type {
    ConclusionItem,
    StoredReportConclusion,
} from '@/lib/report-conclusion-store';
import {
    saveGeneratedConclusionAction,
    updateConclusionParagraphAction,
} from '@/app/report/actions';

interface ReportConclusionProps {
    dataYear: string;
    totalCompanies: number;
    avgEmployment: number;
    startEmployment: number;
    endEmployment: number;
    totalNewHires: number;
    totalResigned: number;
    netGrowth: number;
    growthRate: number;
    yoyGrowthRate?: number | null;
    growthTrend: 'up' | 'down' | 'stable';
    endShortage: number;
    shortageRate: string;
    shortageRateNum: number;
    turnoverRateNum: number;
    topIndustriesShare: number;
    topIndustryName: string;
    topIndustrySharePct: number;
    topTowns: string[];
    topTownsShare: number;
    topShortageIndustry: string;
    topTurnoverIndustry: string;
    talentGeneralTechPct: number;
    industryGrowthRates: { name: string; rate: number }[];
    talentBreakdown?: { type: string; count: number; percentage: number }[];
    salaryBenchmarks?: {
        generalAvg: number;
        techAvg: number;
        mgmtAvg: number;
        plannedRecruitment: number;
    };
    quarterlyBreakdown?: QuarterlyBreakdownRow[];
    periodInfo?: ReportPeriodDescriptor;
    initialStored?: StoredReportConclusion | null;
    isSuperAdmin?: boolean;
}

function inspectTitleSymmetry(title: string): {
    isExact8x8: boolean;
    label: string;
} {
    const cleaned = (title || '').trim().replace(/[。.！!？?]+$/, '');
    const parts = cleaned.split(/[，,]/);
    if (parts.length !== 2) {
        const len = Array.from(cleaned).length;
        return {
            isExact8x8: false,
            label: `当前 ${len} 字（建议“8字，8字。”双句对仗）`,
        };
    }
    const leftLen = Array.from(parts[0].trim()).length;
    const rightLen = Array.from(parts[1].trim()).length;
    const isExact8x8 = leftLen === 8 && rightLen === 8;
    return {
        isExact8x8,
        label: isExact8x8
            ? `8 + 8 字 · 双八言已对齐`
            : `当前 ${leftLen} + ${rightLen} 字（标准为 8 + 8 字）`,
    };
}

/**
 * 将大模型输出的规范 Markdown 解析为结构化的主要结论与对策建议数组
 */
function parseConclusionMarkdown(raw: string): {
    conclusions: ConclusionItem[];
    suggestions: ConclusionItem[];
} {
    const conclusions: ConclusionItem[] = [];
    const suggestions: ConclusionItem[] = [];
    let currentSection: 'conclusions' | 'suggestions' | null = null;

    const lines = (raw || '').split('\n');
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        if (/^#+\s*.*主要结论/.test(line) || /^（一）\s*主要结论/.test(line)) {
            currentSection = 'conclusions';
            continue;
        }
        if (/^#+\s*.*对策建议/.test(line) || /^（二）\s*对策建议/.test(line)) {
            currentSection = 'suggestions';
            continue;
        }

        if (!currentSection) continue;

        // 匹配：1. **标题。** 正文  或  1. 标题。正文
        const boldMatch = line.match(/^(?:\d+[\.、]\s*)?\*\*(.+?)\*\*\s*(.*)$/);
        if (boldMatch) {
            const title = boldMatch[1].trim();
            const content = boldMatch[2].trim();
            if (title || content) {
                (currentSection === 'conclusions' ? conclusions : suggestions).push({
                    title,
                    content,
                });
            }
            continue;
        }

        const plainNumbered = line.match(/^\d+[\.、]\s*(.+?[。！？])(.*)$/);
        if (plainNumbered) {
            const title = plainNumbered[1].trim();
            const content = plainNumbered[2].trim();
            (currentSection === 'conclusions' ? conclusions : suggestions).push({
                title,
                content,
            });
        }
    }

    return { conclusions, suggestions };
}

export function ReportConclusion(props: ReportConclusionProps) {
    const {
        dataYear,
        totalCompanies,
        avgEmployment,
        startEmployment,
        endEmployment,
        totalNewHires,
        totalResigned,
        netGrowth,
        growthRate,
        yoyGrowthRate,
        growthTrend,
        endShortage,
        shortageRate,
        shortageRateNum,
        turnoverRateNum,
        topIndustriesShare,
        topIndustryName,
        topIndustrySharePct,
        topTowns,
        topTownsShare,
        topShortageIndustry,
        topTurnoverIndustry,
        talentGeneralTechPct,
        industryGrowthRates,
        talentBreakdown,
        salaryBenchmarks,
        quarterlyBreakdown,
        periodInfo,
        initialStored = null,
        isSuperAdmin = false,
    } = props;

    const period = periodInfo?.period || 'annual';
    const periodKey = `${dataYear}_${period}`;
    const periodLabel = periodInfo?.periodLabel || `${dataYear}年`;
    const endLabel = periodInfo?.endPointLabel || '期末';
    const baseLabel = periodInfo?.baselineLabel || '期初';

    const [conclusions, setConclusions] = useState<ConclusionItem[]>(
        initialStored?.conclusions || []
    );
    const [suggestions, setSuggestions] = useState<ConclusionItem[]>(
        initialStored?.suggestions || []
    );
    const [isManuallyEdited, setIsManuallyEdited] = useState<boolean>(
        Boolean(initialStored?.isManuallyEdited)
    );
    const [streamingText, setStreamingText] = useState<string>('');
    const [isGenerating, setIsGenerating] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [confirmRegen, setConfirmRegen] = useState<boolean>(false);

    // 超级管理员逐段编辑状态
    const [editingTarget, setEditingTarget] = useState<{
        section: 'conclusions' | 'suggestions';
        index: number;
    } | null>(null);
    const [draftTitle, setDraftTitle] = useState<string>('');
    const [draftContent, setDraftContent] = useState<string>('');
    const [savingEdit, setSavingEdit] = useState<boolean>(false);
    const [saveToast, setSaveToast] = useState<string | null>(null);

    const autoTriggeredKeyRef = useRef<string | null>(null);

    // 当切换年份或季度期次时，同步服务端传入的定稿状态
    useEffect(() => {
        setConclusions(initialStored?.conclusions || []);
        setSuggestions(initialStored?.suggestions || []);
        setIsManuallyEdited(Boolean(initialStored?.isManuallyEdited));
        setStreamingText('');
        setError(null);
        setEditingTarget(null);
        setConfirmRegen(false);
    }, [periodKey, initialStored]);

    const handleGenerateAI = async (overwrite = false) => {
        setIsGenerating(true);
        setError(null);
        setStreamingText('');
        setEditingTarget(null);
        setConfirmRegen(false);

        try {
            const response = await fetch('/api/report/conclusion', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    context: {
                        reportTitle: periodInfo?.reportTitle,
                        periodLabel,
                        isQuarterly: periodInfo?.isQuarterly ?? false,
                        quarterNum: periodInfo?.quarterNum ?? null,
                        seasonalTheme: periodInfo?.seasonalTheme,
                        dataYear,
                        baselineLabel: baseLabel,
                        endPointLabel: endLabel,
                        totalCompanies,
                        avgEmployment,
                        startEmployment,
                        endEmployment,
                        totalNewHires,
                        totalResigned,
                        netGrowth,
                        growthRate,
                        yoyGrowthRate,
                        growthTrend,
                        endShortage,
                        shortageRate,
                        shortageRateNum: Number(shortageRateNum.toFixed(2)),
                        turnoverRateNum,
                        topIndustriesShare,
                        topIndustryName,
                        topIndustrySharePct,
                        topTowns,
                        topTownsShare,
                        topShortageIndustry,
                        topTurnoverIndustry,
                        talentGeneralTechPct,
                        industryGrowthRates,
                        talentBreakdown,
                        plannedRecruitment: salaryBenchmarks?.plannedRecruitment || null,
                        quarterlyBreakdown,
                    },
                }),
            });

            if (!response.ok) {
                const errText = await response.text();
                if (
                    response.status === 500 &&
                    (errText.includes('Missing API Key') ||
                        errText.includes('Missing OPENAI_API_KEY'))
                ) {
                    throw new Error('missing_key');
                }
                let parsedMsg = errText;
                try {
                    const j = JSON.parse(errText);
                    if (j?.error) parsedMsg = j.error;
                } catch {
                    // keep text
                }
                throw new Error(parsedMsg || '生成失败');
            }

            const reader = response.body?.getReader();
            if (!reader) throw new Error('无法读取大模型响应流');

            const decoder = new TextDecoder();
            let done = false;
            let accumulatedText = '';

            while (!done) {
                const { value, done: doneReading } = await reader.read();
                done = doneReading;
                if (value) {
                    accumulatedText += decoder.decode(value, { stream: !done });
                    setStreamingText(accumulatedText);
                }
            }

            const parsed = parseConclusionMarkdown(accumulatedText);
            if (parsed.conclusions.length > 0 && parsed.suggestions.length > 0) {
                setConclusions(parsed.conclusions);
                setSuggestions(parsed.suggestions);
                setIsManuallyEdited(false);
                setStreamingText('');

                const saveRes = await saveGeneratedConclusionAction({
                    periodKey,
                    year: dataYear,
                    period,
                    conclusions: parsed.conclusions,
                    suggestions: parsed.suggestions,
                    overwrite,
                });
                if (saveRes.data) {
                    setConclusions(saveRes.data.conclusions);
                    setSuggestions(saveRes.data.suggestions);
                    setIsManuallyEdited(saveRes.data.isManuallyEdited);
                }
            } else {
                throw new Error('生成结果格式未完整解析，请点击重新生成');
            }
        } catch (err: any) {
            console.error('[ReportConclusion] AI generation error:', err);
            if (err.message === 'missing_key') {
                setError('key_missing');
            } else {
                setError(err.message || '连接 AI 研判服务失败，请稍后重试。');
            }
        } finally {
            setIsGenerating(false);
        }
    };

    // 若当前期次数据库中尚无缓存结论，打开报告时自动调用大模型生成初稿并持久化入库
    useEffect(() => {
        const hasSaved =
            (initialStored?.conclusions?.length || 0) > 0 &&
            (initialStored?.suggestions?.length || 0) > 0;
        if (hasSaved) return;
        if (autoTriggeredKeyRef.current === periodKey) return;
        autoTriggeredKeyRef.current = periodKey;
        void handleGenerateAI(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [periodKey, initialStored]);

    const startEditing = (section: 'conclusions' | 'suggestions', index: number) => {
        const list = section === 'conclusions' ? conclusions : suggestions;
        const item = list[index];
        if (!item) return;
        setEditingTarget({ section, index });
        setDraftTitle(item.title);
        setDraftContent(item.content);
    };

    const handleSaveParagraph = async () => {
        if (!editingTarget) return;
        const cleanTitle = draftTitle.trim();
        const cleanContent = draftContent.trim();
        if (!cleanTitle || !cleanContent) return;

        setSavingEdit(true);
        setError(null);
        try {
            const res = await updateConclusionParagraphAction({
                periodKey,
                year: dataYear,
                period,
                section: editingTarget.section,
                index: editingTarget.index,
                title: cleanTitle,
                content: cleanContent,
                currentConclusions: conclusions,
                currentSuggestions: suggestions,
            });
            if (res.error || !res.data) {
                setError(res.error || '保存修订失败');
                return;
            }
            setConclusions(res.data.conclusions);
            setSuggestions(res.data.suggestions);
            setIsManuallyEdited(true);
            setEditingTarget(null);
            setSaveToast('已保存段落定稿并同步全站');
            setTimeout(() => setSaveToast(null), 3000);
        } finally {
            setSavingEdit(false);
        }
    };

    // 流式生成过程中的实时预览
    const liveParsed = isGenerating && streamingText ? parseConclusionMarkdown(streamingText) : null;
    const activeConclusions =
        liveParsed && liveParsed.conclusions.length > 0 ? liveParsed.conclusions : conclusions;
    const activeSuggestions =
        liveParsed && liveParsed.suggestions.length > 0 ? liveParsed.suggestions : suggestions;
    const hasStructuredContent = activeConclusions.length > 0 || activeSuggestions.length > 0;

    const renderSectionList = (
        section: 'conclusions' | 'suggestions',
        heading: string,
        items: ConclusionItem[]
    ) => {
        if (items.length === 0) return null;
        return (
            <div className="mb-6">
                <h3 className="text-sm sm:text-base font-bold text-[#2c5282] mb-3">
                    {heading}
                </h3>
                <div className="text-sm sm:text-base text-slate-700 leading-relaxed space-y-2.5">
                    {items.map((item, idx) => {
                        const isEditingThis =
                            isSuperAdmin &&
                            !isGenerating &&
                            editingTarget?.section === section &&
                            editingTarget?.index === idx;

                        if (isEditingThis) {
                            return (
                                <div key={idx}>
                                    {/* 屏幕端超级管理员单段编辑器 */}
                                    <div className="no-print print:hidden bg-slate-50/95 border border-[#2c5282]/30 rounded-xl p-4 my-2 space-y-3 shadow-xs">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-[#1e3a5f]">
                                                正在编辑 {heading.replace(/（.）/, '')} · 第 {idx + 1} 段
                                            </span>
                                            <span className="text-[11px] text-slate-400">
                                                保存后所有查阅端与导出 PDF 立即同步生效
                                            </span>
                                        </div>
                                        <div>
                                            {(() => {
                                                const sym = inspectTitleSymmetry(draftTitle);
                                                return (
                                                    <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                                                        <label className="block text-xs font-semibold text-slate-600">
                                                            加粗小标题（双八言对仗，句末带句号）
                                                        </label>
                                                        <span
                                                            className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                                                sym.isExact8x8
                                                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                                            }`}
                                                        >
                                                            {sym.label}
                                                        </span>
                                                    </div>
                                                );
                                            })()}
                                            <input
                                                type="text"
                                                value={draftTitle}
                                                onChange={(e) => setDraftTitle(e.target.value)}
                                                className="w-full px-3 py-2 text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2c5282]/25 focus:border-[#2c5282]"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 mb-1">
                                                段落正文
                                            </label>
                                            <textarea
                                                rows={4}
                                                value={draftContent}
                                                onChange={(e) => setDraftContent(e.target.value)}
                                                className="w-full px-3 py-2 text-sm text-slate-800 leading-relaxed bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2c5282]/25 focus:border-[#2c5282]"
                                            />
                                        </div>
                                        <div className="flex items-center justify-end gap-2 pt-1">
                                            <button
                                                type="button"
                                                disabled={savingEdit}
                                                onClick={() => setEditingTarget(null)}
                                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                                            >
                                                <X size={13} />
                                                取消
                                            </button>
                                            <button
                                                type="button"
                                                disabled={
                                                    savingEdit ||
                                                    !draftTitle.trim() ||
                                                    !draftContent.trim()
                                                }
                                                onClick={handleSaveParagraph}
                                                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#1e3a5f] hover:bg-[#2c5282] disabled:opacity-50 cursor-pointer"
                                            >
                                                {savingEdit ? (
                                                    <Loader2 size={13} className="animate-spin" />
                                                ) : (
                                                    <Check size={13} />
                                                )}
                                                {savingEdit ? '保存中…' : '保存本段定稿'}
                                            </button>
                                        </div>
                                    </div>

                                    {/* 打印兜底：即便编辑框未关闭直接按打印，PDF 仍输出整洁公文段落 */}
                                    <p className="hidden print:block indent-8 mb-2 font-sans text-justify">
                                        {idx + 1}. <strong>{item.title}</strong> {item.content}
                                    </p>
                                </div>
                            );
                        }

                        return (
                            <div
                                key={idx}
                                className={`group relative rounded-lg transition-colors print:mx-0 print:px-0 print:py-0 ${
                                    isSuperAdmin && !isGenerating
                                        ? 'hover:bg-slate-50/90 hover:ring-1 hover:ring-slate-200/80 -mx-2 px-2 py-1 md:after:content-[""] md:after:absolute md:after:top-0 md:after:-right-12 md:after:w-12 md:after:h-full'
                                        : ''
                                }`}
                            >
                                <p className="indent-8 font-sans text-justify">
                                    {idx + 1}. <strong>{item.title}</strong> {item.content}
                                </p>
                                {isSuperAdmin && !isGenerating && (
                                    <button
                                        type="button"
                                        onClick={() => startEditing(section, idx)}
                                        title="按段编辑此条标题与正文"
                                        className="no-print print:hidden mt-1 sm:mt-0 sm:absolute sm:-top-3.5 sm:right-1 md:top-1 md:right-auto md:left-full md:ml-1 z-10 whitespace-nowrap inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-medium text-[#2c5282] bg-white/95 backdrop-blur-xs border border-slate-200 shadow-xs opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-blue-50 hover:border-[#2c5282]/40 transition-all cursor-pointer"
                                    >
                                        <Pencil size={10} />
                                        编辑
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <section className="mb-8 print:mb-10 page-break-inside-avoid">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-4 border-b-2 border-[#1e3a5f]">
                <h2
                    style={{ fontFamily: 'var(--font-noto-serif)' }}
                    className="text-xl sm:text-2xl font-semibold text-[#1e3a5f]"
                >
                    七、结论与建议
                </h2>

                <div className="flex items-center gap-2 flex-wrap no-print print:hidden">
                    {saveToast && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                            <CheckCircle2 size={12} />
                            {saveToast}
                        </span>
                    )}

                    {isManuallyEdited && !saveToast && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1e3a5f] bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full">
                            已人工审定
                        </span>
                    )}

                    {isSuperAdmin && !isGenerating && hasStructuredContent && (
                        <button
                            type="button"
                            onClick={() => {
                                if (isManuallyEdited) {
                                    setConfirmRegen(true);
                                } else {
                                    void handleGenerateAI(true);
                                }
                            }}
                            className="text-xs text-slate-600 hover:text-[#1e3a5f] flex items-center gap-1 bg-white border border-slate-200 hover:border-[#2c5282]/40 px-2.5 py-1 rounded-full shadow-2xs transition-all cursor-pointer"
                        >
                            <RefreshCw size={12} />
                            AI 重新生成
                        </button>
                    )}
                </div>
            </div>

            {/* 人工审定稿覆盖二次确认栏（仅超级管理员点重新生成且当前含人工修订时弹出） */}
            {confirmRegen && isSuperAdmin && (
                <div className="no-print print:hidden mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
                    <div className="flex items-start gap-2">
                        <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                        <span>
                            当前期次文稿包含人工编辑修订，重新调用大模型将覆盖现有 8 个段落内容，确定重新生成吗？
                        </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 justify-end">
                        <button
                            type="button"
                            onClick={() => setConfirmRegen(false)}
                            className="px-3 py-1 rounded-md bg-white border border-amber-200 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                        >
                            取消
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleGenerateAI(true)}
                            className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                        >
                            确认覆盖重生成
                        </button>
                    </div>
                </div>
            )}

            <div id="report-conclusion-export" className="min-h-[160px]">
                {hasStructuredContent ? (
                    <>
                        {renderSectionList('conclusions', '（一）主要结论', activeConclusions)}
                        {renderSectionList('suggestions', '（二）对策建议', activeSuggestions)}
                    </>
                ) : !isGenerating && !error ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 text-center space-y-3 no-print print:hidden">
                        <Sparkles className="text-[#2c5282] mx-auto" size={24} />
                        <p className="text-xs text-slate-600">
                            本期报告尚未生成研判结论，点击下方按钮立即结合全量监测指标自动撰写。
                        </p>
                        <button
                            type="button"
                            onClick={() => void handleGenerateAI(false)}
                            className="bg-[#1e3a5f] hover:bg-[#2c5282] text-white px-5 py-2 rounded-full text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer"
                        >
                            <Sparkles size={13} />
                            生成本期研判结论
                        </button>
                    </div>
                ) : null}

                {isGenerating && (
                    <div className="flex items-center gap-2 text-xs text-[#2c5282] font-medium pl-8 py-3 animate-pulse no-print print:hidden">
                        <Loader2 className="animate-spin" size={14} />
                        正在依据「{periodLabel}」全量监测数据与公文标尺生成双分句三层研判结论…
                    </div>
                )}

                {error && (
                    <div className="mt-4 no-print print:hidden">
                        {error === 'key_missing' ? (
                            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-xs">
                                <div className="flex gap-2 items-start">
                                    <AlertCircle className="text-amber-500 shrink-0 mt-0.5" size={16} />
                                    <div>
                                        <p className="font-bold mb-1">提示：当前环境尚未配置大模型密钥</p>
                                        <p>
                                            请在环境变量中配置 <code>DEEPSEEK_API_KEY</code> 或{' '}
                                            <code>OPENAI_API_KEY</code> 后刷新自动生成。
                                        </p>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-rose-800 text-xs">
                                <div className="flex gap-2 items-start">
                                    <AlertCircle className="text-rose-500 shrink-0 mt-0.5" size={16} />
                                    <div>
                                        <span className="font-semibold">操作提示：</span>
                                        {error}
                                        <button
                                            type="button"
                                            onClick={() => void handleGenerateAI(false)}
                                            className="mt-2 block bg-[#1e3a5f] hover:bg-[#2c5282] text-white px-3 py-1 rounded text-xs transition-colors cursor-pointer"
                                        >
                                            重试生成
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <footer className="mt-12 pt-6 border-t border-slate-200 text-center text-xs text-slate-400">
                <p className="mb-1">天门市劳动就业管理局 编制</p>
                <p>数据来源：{periodLabel}全市重点工业企业用工直报监测数据库</p>
            </footer>
        </section>
    );
}

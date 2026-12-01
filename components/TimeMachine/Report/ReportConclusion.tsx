'use client';

import React, { useState, useEffect } from 'react';
import { Sparkles, Loader2, RefreshCw, AlertCircle } from 'lucide-react';
import type { ReportPeriodDescriptor } from '@/lib/report-engine';

interface ReportConclusionProps {
    dataYear: string;
    growthRate: number;
    yoyGrowthRate?: number | null;
    growthTrend: 'up' | 'down' | 'stable';
    startEmployment: number;
    endEmployment: number;
    netGrowth: number;
    topIndustriesShare: number;
    topIndustryName: string;
    topIndustrySharePct: number;
    topTowns: string[];
    topTownsShare: number;
    shortageRateNum: number;
    turnoverRateNum: number;
    topShortageIndustry: string;
    topTurnoverIndustry: string;
    talentGeneralTechPct: number;
    industryGrowthRates: { name: string; rate: number }[];
    periodInfo?: ReportPeriodDescriptor;
}

const QUARTER_POLICY_SUGGESTIONS: Record<1 | 2 | 3 | 4, { title: string; content: string }> = {
    1: {
        title: '抓实节后复工与“春风行动”后续跟踪。',
        content:
            '抢抓一季度返乡人员留乡就业窗口期，加密乡镇大集巡回招聘、园区直通车看企选岗频次，推动达成就业意向人员尽快入职稳岗。',
    },
    2: {
        title: '强化年中稳岗扩岗与高校毕业生对接。',
        content:
            '针对二季度常态化稳产阶段需求，提前对接应届高校及职院毕业生实训实习岗位，落实稳岗返还与扩岗补助政策直达快享。',
    },
    3: {
        title: '全力保障“金九银十”订单旺季用工。',
        content:
            '围绕三季度电子信息、纺织服装及装备制造订单备货高峰，建立重点缺工企业“一企一策”用工服务专员调度台账，跨乡镇余缺调剂劳动力资源。',
    },
    4: {
        title: '统筹岁末稳产留工与来年招工提前谋划。',
        content:
            '聚焦四季度年末冲刺订单保障，指导重点企业优化年底绩效激励以稳定在岗员工，同步启动春节前后企业用工需求摸排与返乡招聘筹备。',
    },
};

export function ReportConclusion(props: ReportConclusionProps) {
    const {
        dataYear,
        growthRate,
        yoyGrowthRate,
        growthTrend,
        startEmployment,
        endEmployment,
        netGrowth,
        topIndustriesShare,
        topIndustryName,
        topIndustrySharePct,
        topTowns,
        topTownsShare,
        shortageRateNum,
        turnoverRateNum,
        topShortageIndustry,
        topTurnoverIndustry,
        talentGeneralTechPct,
        industryGrowthRates,
        periodInfo,
    } = props;

    const periodKey = periodInfo?.period || 'annual';
    const cacheKey = `ai_conclusion_general_${dataYear}_${periodKey}`;

    const [mode, setMode] = useState<'template' | 'ai'>('template');
    const [aiText, setAiText] = useState<string>('');
    const [isGenerating, setIsGenerating] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        setError(null);
        const saved = localStorage.getItem(cacheKey);
        setAiText(saved || '');
    }, [cacheKey]);

    useEffect(() => {
        if (mode === 'ai' && !aiText && !isGenerating && !error) {
            handleGenerateAI();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, cacheKey]);

    const periodLabel = periodInfo?.periodLabel || `${dataYear}年`;
    const endLabel = periodInfo?.endPointLabel || '年末';
    const baseLabel = periodInfo?.baselineLabel || '年初';

    const town1 = topTowns[0] || '重点乡镇';
    const town2 = topTowns[1] || '';
    const townPair = town2 ? `${town1}和${town2}` : town1;

    const growingIndustries = industryGrowthRates.filter((i) => i.rate > 0);
    const top2Growth = growingIndustries.slice(0, 2);

    const yoyClause =
        typeof yoyGrowthRate === 'number'
            ? `，较上年同期${yoyGrowthRate >= 0 ? '增长' : '回落'}${Math.abs(yoyGrowthRate)}%`
            : '';

    // ===== 传统公文模板：主要结论 =====
    const conclusions: { title: string; content: string }[] = [];

    if (growthTrend === 'up') {
        conclusions.push({
            title: '用工规模稳步增长。',
            content: `${periodLabel}，全市重点工业企业在岗规模由${baseLabel}的${startEmployment.toLocaleString()}人提升至${endLabel}的${endEmployment.toLocaleString()}人，净增长${netGrowth.toLocaleString()}人（+${Math.abs(growthRate)}%${yoyClause}），工业吸纳就业基本盘稳中向好。`,
        });
    } else if (growthTrend === 'down') {
        conclusions.push({
            title: '用工规模阶段回调。',
            content: `${periodLabel}，全市重点工业企业在岗规模由${baseLabel}的${startEmployment.toLocaleString()}人调整至${endLabel}的${endEmployment.toLocaleString()}人，较${baseLabel}回落${Math.abs(growthRate)}%${yoyClause}，需持续跟踪部分行业订单与季节性轮换波动。`,
        });
    } else {
        conclusions.push({
            title: '用工规模总体平稳。',
            content: `${periodLabel}，全市重点工业企业在岗规模稳定在${endEmployment.toLocaleString()}人左右，较${baseLabel}变动幅度仅${Math.abs(growthRate)}%${yoyClause}，重点企业生产用工保持平稳运行。`,
        });
    }

    conclusions.push({
        title: '主导产业支撑稳固。',
        content: `“一主两新三支撑”六大重点产业合计吸纳就业占全市监测总量的${topIndustriesShare}%，其中${topIndustryName}产业在岗占比达${topIndustrySharePct}%，支柱带动效应突出。`,
    });

    conclusions.push({
        title: '园区集聚效应显著。',
        content: `${townPair}作为核心产业集聚板块，合计吸纳就业占比达${topTownsShare}%，产城融合与工业园区规模化承载优势持续释放。`,
    });

    if (top2Growth.length >= 2) {
        conclusions.push({
            title: '重点赛道增势亮眼。',
            content: `${top2Growth[0].name}产业较${baseLabel}增长${top2Growth[0].rate}%，${top2Growth[1].name}产业增长${top2Growth[1].rate}%，新质生产力培育对高质量就业的拉动作用进一步显现。`,
        });
    } else if (top2Growth.length === 1) {
        conclusions.push({
            title: '优势行业表现稳健。',
            content: `${top2Growth[0].name}产业较${baseLabel}逆势增长${top2Growth[0].rate}%，发挥了就业增长稳定器作用；当前全市总体缺工率为${shortageRateNum.toFixed(2)}%，结构性补员需求可控。`,
        });
    } else {
        conclusions.push({
            title: '结构缺口相对温和。',
            content: `${endLabel}全市重点企业缺工率为${shortageRateNum.toFixed(2)}%，紧缺诉求主要集中在${topShortageIndustry}等行业的一线操作与技能岗位。`,
        });
    }

    // ===== 传统公文模板：对策建议 =====
    const suggestions: { title: string; content: string }[] = [];

    if (periodInfo?.isQuarterly && periodInfo.quarterNum) {
        suggestions.push(QUARTER_POLICY_SUGGESTIONS[periodInfo.quarterNum]);
    }

    suggestions.push({
        title: '深化产教融合定向育才。',
        content:
            talentGeneralTechPct > 0
                ? `针对普工与技能人才急缺占比达${talentGeneralTechPct}%的结构特征，深化政校企共建产业学院与企业新型学徒制，精准开展订单式技能培训。`
                : '紧扣园区企业技术升级需求，深化校企订单培养与岗前实训衔接，缓解结构性“技工难招”问题。',
    });

    suggestions.push({
        title: '优化园区就业配套服务。',
        content:
            '围绕“融圈、联群、强市”与加快建成新时代侨乡部署，强化侯口、多祥、岳口等重点工业园区的住宿、通勤及生活配套，增强就近就地就业吸引力。',
    });

    suggestions.push({
        title: '引导重点行业稳岗留工。',
        content: `针对${topTurnoverIndustry}等行业人员流动相对活跃的情况，指导企业完善薪酬晋升激励、改善车间作业环境，切实降低一线熟练工流失率。`,
    });

    if (!periodInfo?.isQuarterly) {
        suggestions.push({
            title: '健全智慧就业监测闭环。',
            content:
                '依托“乐业天门”公共就业服务体系与企业用工时序监测平台，健全月度跟踪、季度研判、红黄预警与专员包保服务长效机制，不断提升人岗匹配效能。',
        });
    }

    const handleGenerateAI = async () => {
        setIsGenerating(true);
        setError(null);
        setAiText('');

        try {
            const response = await fetch('/api/report/conclusion', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'general',
                    context: {
                        reportTitle: periodInfo?.reportTitle,
                        periodLabel,
                        isQuarterly: periodInfo?.isQuarterly ?? false,
                        quarterNum: periodInfo?.quarterNum ?? null,
                        seasonalTheme: periodInfo?.seasonalTheme,
                        dataYear,
                        baselineLabel: baseLabel,
                        endPointLabel: endLabel,
                        growthRate,
                        yoyGrowthRate,
                        growthTrend,
                        startEmployment,
                        endEmployment,
                        netGrowth,
                        topIndustriesShare,
                        topIndustryName,
                        topIndustrySharePct,
                        topTowns,
                        topTownsShare,
                        shortageRateNum,
                        turnoverRateNum,
                        topShortageIndustry,
                        topTurnoverIndustry,
                        talentGeneralTechPct,
                        industryGrowthRates,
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
                throw new Error(errText || '生成失败');
            }

            const reader = response.body?.getReader();
            if (!reader) throw new Error('无法读取响应流');

            const decoder = new TextDecoder();
            let done = false;
            let accumulatedText = '';

            while (!done) {
                const { value, done: doneReading } = await reader.read();
                done = doneReading;
                const chunkValue = decoder.decode(value);
                accumulatedText += chunkValue;
                setAiText(accumulatedText);
            }

            localStorage.setItem(cacheKey, accumulatedText);
        } catch (err: any) {
            console.error(err);
            if (err.message === 'missing_key') {
                setError('key_missing');
            } else {
                setError(err.message || '连接 AI 研判服务失败，请稍后重试。');
            }
        } finally {
            setIsGenerating(false);
        }
    };

    function renderMarkdown(text: string) {
        const headingIndex = text.search(/(?:^|\n)#+\s+/);
        if (headingIndex === -1) {
            return isGenerating ? (
                <div className="flex items-center gap-2 text-xs text-blue-600 font-medium pl-8 py-2 animate-pulse no-print">
                    <Loader2 className="animate-spin" size={14} />
                    AI 正在结合当期数据撰写公文结论…
                </div>
            ) : null;
        }

        const cleanText = text.substring(headingIndex).trim();
        const lines = cleanText.split('\n');

        return lines.map((line, idx) => {
            const trimmed = line.trim();
            if (!trimmed) return <div key={idx} className="h-2" />;

            if (trimmed.startsWith('###') || trimmed.startsWith('##')) {
                const headingText = trimmed.replace(/^#+\s*/, '');
                return (
                    <h3
                        key={idx}
                        className="text-sm font-bold text-[#2c5282] mt-5 mb-3 first:mt-0 font-sans print:mt-4 print:mb-2"
                    >
                        {headingText}
                    </h3>
                );
            }

            const numberedMatch = trimmed.match(/^(\d+)\.\s*\*\*(.*?)\*\*(.*)$/);
            if (numberedMatch) {
                const [, num, boldPart, normalPart] = numberedMatch;
                return (
                    <p
                        key={idx}
                        className="indent-8 mb-2 print:mb-1.5 text-sm sm:text-base text-slate-700 leading-relaxed font-sans"
                    >
                        {num}. <strong>{boldPart}</strong>
                        {normalPart}
                    </p>
                );
            }

            const boldMatch = trimmed.match(/^\*\*(.*?)\*\*(.*)$/);
            if (boldMatch) {
                const [, boldPart, normalPart] = boldMatch;
                return (
                    <p
                        key={idx}
                        className="indent-8 mb-2 print:mb-1.5 text-sm sm:text-base text-slate-700 leading-relaxed font-sans"
                    >
                        <strong>{boldPart}</strong>
                        {normalPart}
                    </p>
                );
            }

            return (
                <p
                    key={idx}
                    className="indent-8 mb-2 print:mb-1.5 text-sm sm:text-base text-slate-700 leading-relaxed font-sans"
                >
                    {trimmed}
                </p>
            );
        });
    }

    return (
        <section className="mb-8 print:mb-10 page-break-inside-avoid">
            <div className="flex items-center justify-between pb-2 mb-4 border-b-2 border-[#1e3a5f]">
                <h2
                    style={{ fontFamily: 'var(--font-noto-serif)' }}
                    className="text-xl sm:text-2xl font-semibold text-[#1e3a5f]"
                >
                    七、结论与建议
                </h2>
                <div className="flex items-center gap-2 no-print print:hidden">
                    <button
                        type="button"
                        onClick={() => setMode('template')}
                        className={`text-xs px-3 py-1 rounded-full border transition-all cursor-pointer ${
                            mode === 'template'
                                ? 'bg-[#1e3a5f] text-white font-medium border-[#1e3a5f]'
                                : 'bg-transparent text-gray-500 border-gray-300 hover:bg-gray-50'
                        }`}
                    >
                        传统分析
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('ai')}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-all flex items-center gap-1 cursor-pointer ${
                            mode === 'ai'
                                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white font-medium border-amber-500 shadow-sm shadow-amber-500/10'
                                : 'bg-transparent text-gray-500 border-gray-300 hover:bg-gray-50'
                        }`}
                    >
                        <Sparkles size={12} />
                        AI 智能研判
                    </button>
                </div>
            </div>

            {mode === 'template' ? (
                <div id="report-conclusion-export">
                    <div className="mb-6">
                        <h3 className="text-sm sm:text-base font-bold text-[#2c5282] mb-3">
                            （一）主要结论
                        </h3>
                        <div className="text-sm sm:text-base text-slate-700 leading-relaxed space-y-2">
                            {conclusions.map((c, i) => (
                                <p key={i} className="indent-8 mb-2 font-sans">
                                    {i + 1}. <strong>{c.title}</strong> {c.content}
                                </p>
                            ))}
                        </div>
                    </div>

                    <div className="mb-6">
                        <h3 className="text-sm sm:text-base font-bold text-[#2c5282] mb-3">
                            （二）对策建议
                        </h3>
                        <div className="text-sm sm:text-base text-slate-700 leading-relaxed space-y-2">
                            {suggestions.map((s, i) => (
                                <p key={i} className="indent-8 mb-2 font-sans">
                                    {i + 1}. <strong>{s.title}</strong> {s.content}
                                </p>
                            ))}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="min-h-[200px] flex flex-col justify-start">
                    {!aiText && !isGenerating && !error ? (
                        <div className="bg-slate-50 border border-blue-100 rounded-xl p-6 text-center space-y-4 no-print">
                            <div className="w-12 h-12 bg-blue-100/60 rounded-full flex items-center justify-center mx-auto">
                                <Sparkles className="text-amber-500" size={24} />
                            </div>
                            <div className="space-y-1">
                                <h4 className="font-bold text-sm text-slate-800">
                                    生成本期 AI 深度研判
                                </h4>
                                <p className="text-xs text-slate-500 max-w-md mx-auto">
                                    基于「{periodLabel}」统计指标与天门市产业发展战略自动撰写公文结论与对策。
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={handleGenerateAI}
                                className="bg-[#1e3a5f] hover:bg-blue-800 text-white px-5 py-2 rounded-full text-xs font-semibold transition-all shadow-xs flex items-center gap-1.5 mx-auto cursor-pointer"
                            >
                                <Sparkles size={14} />
                                一键生成 AI 研判
                            </button>
                        </div>
                    ) : (
                        <div className="relative">
                            {aiText && !isGenerating && (
                                <div className="absolute top-0 right-0 flex gap-2 no-print print:hidden z-10">
                                    <button
                                        type="button"
                                        onClick={handleGenerateAI}
                                        className="text-xs text-slate-500 hover:text-[#1e3a5f] flex items-center gap-1 bg-white border border-slate-200 px-2.5 py-1 rounded-md shadow-xs transition-all cursor-pointer"
                                    >
                                        <RefreshCw size={12} />
                                        重新生成
                                    </button>
                                </div>
                            )}

                            <div id="report-conclusion-export" className="space-y-2">
                                {renderMarkdown(aiText)}
                                {isGenerating && (
                                    <div className="flex items-center gap-2 text-xs text-blue-600 font-medium pl-8 py-2 animate-pulse no-print">
                                        <Loader2 className="animate-spin" size={14} />
                                        AI 正在研判并流式输出结论…
                                    </div>
                                )}
                            </div>

                            {error && (
                                <div className="mt-4 no-print">
                                    {error === 'key_missing' ? (
                                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800 text-xs">
                                            <div className="flex gap-2 items-start">
                                                <AlertCircle
                                                    className="text-amber-500 shrink-0 mt-0.5"
                                                    size={16}
                                                />
                                                <div>
                                                    <p className="font-bold mb-1">
                                                        提示：当前环境尚未配置大模型密钥
                                                    </p>
                                                    <p>
                                                        您可直接使用左侧「标准公文研判」模式导出报告；如需启用 AI 深度撰写，可在环境变量中配置{' '}
                                                        <code>DEEPSEEK_API_KEY</code> 或{' '}
                                                        <code>OPENAI_API_KEY</code>。
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-rose-800 text-xs">
                                            <div className="flex gap-2 items-start">
                                                <AlertCircle
                                                    className="text-rose-500 shrink-0 mt-0.5"
                                                    size={16}
                                                />
                                                <div>
                                                    <span className="font-semibold">生成出错：</span>
                                                    {error}
                                                    <button
                                                        type="button"
                                                        onClick={handleGenerateAI}
                                                        className="mt-2 block bg-[#1e3a5f] hover:bg-blue-800 text-white px-3 py-1 rounded text-xs transition-colors cursor-pointer"
                                                    >
                                                        重新生成
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            <footer className="mt-12 pt-6 border-t border-slate-200 text-center text-xs text-slate-400">
                <p className="mb-1">天门市劳动就业管理局 编制</p>
                <p>数据来源：{periodLabel}全市重点工业企业用工直报监测数据库</p>
            </footer>
        </section>
    );
}

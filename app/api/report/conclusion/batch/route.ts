import { createOpenAI, openai } from '@ai-sdk/openai';
import { generateText } from 'ai';
import { getSession } from '@/lib/auth';
import { getReportPeriodNavigation, getPeriodReportBundle, type ReportPeriodKey } from '@/lib/report-engine';
import {
    saveGeneratedReportConclusion,
    getStoredReportConclusion,
    type ConclusionItem,
} from '@/lib/report-conclusion-store';
import {
    buildDirectorBriefSystemPrompt,
    isExact8x8Title,
    hasAwkwardCoinedTitleWords,
    hasArabicDigitOrPercent,
    findContentQualityIssues,
    findSuggestionRepetitionIssues,
} from '@/lib/report-conclusion-prompt';
import { writeAuditLog } from '@/lib/audit';

export const maxDuration = 300;

function normalizeTitlePunctuation(title: string): string {
    const cleaned = (title || '')
        .trim()
        .replace(/^\*+|\*+$/g, '')
        .replace(/[。.！!？?]+$/, '');
    const parts = cleaned.split(/[，,]/);
    if (parts.length === 2) {
        return `${parts[0].trim()}，${parts[1].trim()}。`;
    }
    return `${cleaned}。`;
}

function parseConclusionMarkdown(raw: string): {
    conclusions: ConclusionItem[];
    suggestions: ConclusionItem[];
} {
    const conclusions: ConclusionItem[] = [];
    const suggestions: ConclusionItem[] = [];
    let currentSection: 'conclusions' | 'suggestions' | null = null;

    for (const rawLine of (raw || '').split('\n')) {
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

        const boldMatch = line.match(/^(?:\d+[\.、]\s*)?\*\*(.+?)\*\*\s*(.*)$/);
        if (boldMatch) {
            const title = normalizeTitlePunctuation(boldMatch[1]);
            const content = boldMatch[2].trim();
            if (title && content) {
                (currentSection === 'conclusions' ? conclusions : suggestions).push({
                    title,
                    content,
                });
            }
        }
    }
    return { conclusions, suggestions };
}

function resolveModel() {
    if (process.env.DEEPSEEK_API_KEY) {
        const rawBase = (process.env.DEEPSEEK_API_BASE || 'https://api.deepseek.com/v1')
            .trim()
            .replace(/\/+$/, '');
        const baseURL = rawBase.endsWith('/v1') ? rawBase : `${rawBase}/v1`;
        const deepseek = createOpenAI({
            baseURL,
            apiKey: process.env.DEEPSEEK_API_KEY.trim(),
        });
        return deepseek.chat('deepseek-chat');
    }
    if (process.env.OPENAI_API_KEY) {
        return openai('gpt-4o-mini');
    }
    return null;
}

async function repairNon8x8Titles(
    model: any,
    items: ConclusionItem[]
): Promise<ConclusionItem[]> {
    for (let attempt = 0; attempt < 3; attempt++) {
        const stillBad = items
            .map((it, idx) => ({ idx, oldTitle: it.title, summary: it.content.slice(0, 72) }))
            .filter(
                (entry) =>
                    !isExact8x8Title(items[entry.idx].title) ||
                    hasAwkwardCoinedTitleWords(items[entry.idx].title)
            );
        if (stillBad.length === 0) break;

        const { text } = await generateText({
            model,
            temperature: 0.2,
            abortSignal: AbortSignal.timeout(35_000),
            system: `你是严格的政府公文标题校准器。请将输入的每条小标题改写为严格的「8个汉字，8个汉字。」双八言对仗格式：
- 逗号“，”前必须恰好 8 个纯汉字（严格「四字词组+四字词组」合成 8 字，例如“总量高位企稳”只有 6 个字不合格，必须写足如“用工总量高位企稳”共 8 个字！）；
- 逗号“，”后、句号“。”前必须恰好 8 个纯汉字（同样严格「四字词组+四字词组」共 8 字，严禁 6 字或 7 字！）；
- 用词平实庄重，严禁出现数字、引号、括号、百分号，严禁使用“破瓶”“强核配城”“育匠才”等生造缩略词！
仅返回纯 JSON 数组：[{"idx": 数字, "title": "八个汉字，八个汉字。"}]，不要输出其他任何字符。`,
            prompt: JSON.stringify(stillBad),
        });

        try {
            const jsonMatch = text.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                const repaired = JSON.parse(jsonMatch[0]) as Array<{ idx: number; title: string }>;
                for (const r of repaired) {
                    const norm = normalizeTitlePunctuation(r.title);
                    if (
                        items[r.idx] &&
                        isExact8x8Title(norm) &&
                        !hasAwkwardCoinedTitleWords(norm)
                    ) {
                        items[r.idx] = { ...items[r.idx], title: norm };
                    }
                }
            }
        } catch {
            // ignore parse error
        }
    }

    return items;
}

async function repairQualityAndDeduplicateSuggestions(
    model: any,
    conclusions: ConclusionItem[],
    suggestions: ConclusionItem[]
): Promise<{ conclusions: ConclusionItem[]; suggestions: ConclusionItem[] }> {
    for (let attempt = 0; attempt < 2; attempt++) {
        const qualityIssues = findContentQualityIssues(conclusions, suggestions);
        const repeatIssues = findSuggestionRepetitionIssues(suggestions);
        if (qualityIssues.length === 0 && repeatIssues.length === 0) break;

        const { text } = await generateText({
            model,
            temperature: 0.25,
            abortSignal: AbortSignal.timeout(45_000),
            system: `你是地市级《企业用工情况分析报告》终审主编。当前草稿存在以下质检问题，请逐项精准修订：
1. 采用标准《监测分析报告》客观无主施动句，严禁出现“提请市级”“恳请”等越位请示字眼，严禁出现自我否定（如“基层公共就业服务下沉不足”）或刻意邀功套话，严禁出现“数据尚待补全”或“一般技能人才占比过高”病句；结论须保留原有核心真实数据（百分比两位小数）。
2. 对策建议正文严禁出现任何阿拉伯数字（0-9）和百分号（%），严禁设定量化KPI。
3. 四条对策建议必须严格遵守抓手独占、零跨段重复（MECE）：
   - 建议1独占：用工时序监测预警、返乡精准回引、跨镇余缺调剂；
   - 建议2独占：支柱产业“天门衣尚”品牌护盘、承压或高流行业就业服务专员“一企一策”上门问诊、稳岗返还与扩岗补助直达；
   - 建议3独占：深化政校企协同育人，支持本地职业院校与链主企业共建现代产业学院、推行订单定向培养与企业新型学徒制、健全技能等级薪酬挂钩；
   - 建议4独占：做实驻园零工服务驿站，强化跨部门与属地园区联动，推进定制通勤专线开通、职工安居宿舍盘活改造及随迁子女就近入学保障（建议4严禁再出现“监测”“预警”“一企一策”“专员”“返乡”“余缺调剂”！）。
4. 任意两条建议之间严禁出现 6 字以上相同短语，每段正文控制在 115–145 字，标题保持严格的「8个纯汉字，8个纯汉字。」（禁用“流转内因”“微类/微度”等词）。
仅返回纯 JSON 对象：{"conclusions":[{"title":"...","content":"..."},...],"suggestions":[{"title":"...","content":"..."},...]}。`,
            prompt: JSON.stringify({
                issues: [...qualityIssues, ...repeatIssues],
                conclusions,
                suggestions,
            }),
        });

        try {
            const m = text.match(/\{[\s\S]*\}/);
            if (m) {
                const obj = JSON.parse(m[0]);
                if (Array.isArray(obj.conclusions) && obj.conclusions.length === 4) {
                    conclusions = obj.conclusions.map((c: ConclusionItem, idx: number) => ({
                        title: isExact8x8Title(normalizeTitlePunctuation(c.title))
                            ? normalizeTitlePunctuation(c.title)
                            : conclusions[idx].title,
                        content: (c.content || conclusions[idx].content).trim(),
                    }));
                }
                if (Array.isArray(obj.suggestions) && obj.suggestions.length === 4) {
                    suggestions = obj.suggestions.map((s: ConclusionItem, idx: number) => ({
                        title: isExact8x8Title(normalizeTitlePunctuation(s.title))
                            ? normalizeTitlePunctuation(s.title)
                            : suggestions[idx].title,
                        content: (s.content || suggestions[idx].content).trim(),
                    }));
                }
            }
        } catch {
            // ignore parse error
        }
    }

    return { conclusions, suggestions };
}

async function generateOnePeriod(
    model: any,
    year: string,
    period: ReportPeriodKey,
    userId: string,
    username: string,
    skipEdited: boolean,
    skipExisting: boolean
) {
    const periodKey = `${year}_${period}`;
    if (skipEdited || skipExisting) {
        const existing = await getStoredReportConclusion(periodKey);
        if (skipExisting && existing && existing.conclusions.length >= 4 && existing.suggestions.length >= 4) {
            const all8x8 = [...existing.conclusions, ...existing.suggestions].every(
                (it) => isExact8x8Title(it.title) && !hasAwkwardCoinedTitleWords(it.title)
            );
            const qIssues = findContentQualityIssues(existing.conclusions, existing.suggestions);
            const rIssues = findSuggestionRepetitionIssues(existing.suggestions);
            if (all8x8 && qIssues.length === 0 && rIssues.length === 0) {
                return {
                    periodKey,
                    status: 'already_exists' as const,
                    all8x8: true,
                    suggestionsDigitFree: true,
                    zeroRepeats: true,
                };
            }
        }
        if (skipEdited && existing?.isManuallyEdited) {
            return { periodKey, status: 'skipped_edited' as const };
        }
    }

    const bundle = await getPeriodReportBundle(year, period);
    if (!bundle) {
        return { periodKey, status: 'unavailable' as const };
    }

    const { periodInfo, summary, talentData, salaryBenchmarks, quarterlyBreakdown } = bundle;
    const rawContext: Record<string, any> = {
        reportTitle: periodInfo.reportTitle,
        periodLabel: periodInfo.periodLabel,
        isQuarterly: periodInfo.isQuarterly,
        quarterNum: periodInfo.quarterNum,
        seasonalTheme: periodInfo.seasonalTheme,
        dataYear: periodInfo.year,
        baselineLabel: periodInfo.baselineLabel,
        endPointLabel: periodInfo.endPointLabel,
        totalCompanies: summary.totalCompanies,
        avgEmployment: summary.avgEmployees,
        startEmployment: summary.baselineEmployees,
        endEmployment: summary.endEmployees,
        totalNewHires: summary.totalNewHires,
        totalResigned: summary.totalResigned,
        netGrowth: summary.netGrowth,
        growthRate: summary.growthRate,
        yoyGrowthRate: summary.yoyGrowthRate,
        growthTrend: summary.growthTrend,
        endShortage: summary.endShortage,
        shortageRate: summary.shortageRate,
        shortageRateNum: Number(summary.shortageRateNum.toFixed(2)),
        turnoverRateNum: summary.turnoverRateNum,
        topIndustriesShare: summary.topIndustriesShare,
        topIndustryName: summary.topIndustryName,
        topIndustrySharePct: summary.topIndustrySharePct,
        topTowns: summary.topTowns,
        topTownsShare: summary.topTownsShare,
        topShortageIndustry: summary.topShortageIndustry,
        topTurnoverIndustry: summary.topTurnoverIndustry,
        talentGeneralTechPct: summary.talentGeneralTechPct,
        industryGrowthRates: summary.industryGrowthRates,
        talentBreakdown: talentData,
        salaryBenchmarks,
        quarterlyBreakdown,
    };

    const context = Object.fromEntries(
        Object.entries(rawContext).filter(([_, v]) => {
            if (v === null || v === undefined || v === '') return false;
            if (Array.isArray(v) && v.length === 0) return false;
            return true;
        })
    );

    const systemPrompt = buildDirectorBriefSystemPrompt();
    const periodScopeInstruction = `【本期报告时间口径约束】当前期次：「${periodInfo.periodLabel}」（标题：${periodInfo.reportTitle}）。若是季度报告，重点体现季度环比、同比及当季季节性特征（${periodInfo.seasonalTheme}），严禁误写为“全年”；若是已完成年度报告，作全年总结研判。\n`;

    let text = '';
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const out = await generateText({
                model,
                temperature: 0.3,
                abortSignal: AbortSignal.timeout(45_000),
                system: systemPrompt,
                prompt: `${periodScopeInstruction}监测统计数据上下文:\n${JSON.stringify(context, null, 2)}`,
            });
            text = out.text;
            if (text) break;
        } catch (err) {
            if (attempt === 1) throw err;
        }
    }

    const parsed = parseConclusionMarkdown(text);
    if (parsed.conclusions.length < 4 || parsed.suggestions.length < 4) {
        return { periodKey, status: 'parse_incomplete' as const };
    }

    let fixedConclusions = await repairNon8x8Titles(model, parsed.conclusions.slice(0, 4));
    let fixedSuggestions = await repairNon8x8Titles(model, parsed.suggestions.slice(0, 4));
    const polished = await repairQualityAndDeduplicateSuggestions(
        model,
        fixedConclusions,
        fixedSuggestions
    );
    fixedConclusions = await repairNon8x8Titles(model, polished.conclusions);
    fixedSuggestions = await repairNon8x8Titles(model, polished.suggestions);

    await saveGeneratedReportConclusion({
        periodKey,
        year,
        period,
        conclusions: fixedConclusions,
        suggestions: fixedSuggestions,
        userId,
        username,
        overwrite: true,
    });

    const all8x8 = [...fixedConclusions, ...fixedSuggestions].every(
        (it) => isExact8x8Title(it.title) && !hasAwkwardCoinedTitleWords(it.title)
    );
    const suggestionsDigitFree = fixedSuggestions.every(
        (s) => !hasArabicDigitOrPercent(s.content)
    );
    const repeatIssues = findSuggestionRepetitionIssues(fixedSuggestions);
    const qualityIssues = findContentQualityIssues(fixedConclusions, fixedSuggestions);

    return {
        periodKey,
        status: 'generated' as const,
        all8x8,
        suggestionsDigitFree,
        zeroRepeats: repeatIssues.length === 0 && qualityIssues.length === 0,
        conclusionTitles: fixedConclusions.map((c) => c.title),
        suggestionTitles: fixedSuggestions.map((s) => s.title),
    };
}

export async function POST(req: Request) {
    const session = await getSession();
    if (!session?.user || session.user.role !== 'SUPER_ADMIN') {
        return Response.json({ error: '仅市级总管可执行全量报告批量生成' }, { status: 403 });
    }

    const model = resolveModel();
    if (!model) {
        return Response.json({ error: '未配置大模型密钥 DEEPSEEK_API_KEY' }, { status: 500 });
    }

    let skipEdited = false;
    let skipExisting = false;
    let targetYear: string | null = null;
    let targetPeriod: ReportPeriodKey | null = null;
    try {
        const body = await req.json();
        skipEdited = Boolean(body?.skipEdited);
        skipExisting = Boolean(body?.skipExisting);
        if (typeof body?.year === 'string' && body.year.trim()) {
            targetYear = body.year.trim();
        }
        if (
            typeof body?.period === 'string' &&
            ['Q1', 'Q2', 'Q3', 'Q4', 'annual'].includes(body.period.trim())
        ) {
            targetPeriod = body.period.trim() as ReportPeriodKey;
        }
    } catch {
        // default false
    }

    const nav = await getReportPeriodNavigation();
    if (!nav) {
        return Response.json({ error: '暂无可用监测数据' }, { status: 400 });
    }

    const yearsToRun = targetYear ? nav.years.filter((y) => y === targetYear) : nav.years;
    const tasks: Array<{ year: string; period: ReportPeriodKey }> = [];
    for (const year of yearsToRun) {
        const yearNav = await getReportPeriodNavigation(year);
        if (!yearNav) continue;
        for (const opt of yearNav.periodOptions) {
            if (opt.available && (!targetPeriod || opt.key === targetPeriod)) {
                tasks.push({ year, period: opt.key });
            }
        }
    }

    const CONCURRENCY = 3;
    const results: any[] = [];
    for (let i = 0; i < tasks.length; i += CONCURRENCY) {
        const chunk = tasks.slice(i, i + CONCURRENCY);
        const batchOut = await Promise.all(
            chunk.map((t) =>
                generateOnePeriod(
                    model,
                    t.year,
                    t.period,
                    session.user.id,
                    session.user.username,
                    skipEdited,
                    skipExisting
                )
            )
        );
        results.push(...batchOut);
    }

    await writeAuditLog({
        adminId: session.user.id,
        action: 'REGENERATE_REPORT_CONCLUSION',
        details: {
            mode: 'BATCH_DIRECTOR_BRIEF',
            totalPeriods: tasks.length,
            generatedCount: results.filter((r) => r.status === 'generated').length,
        },
    });

    return Response.json({
        totalPeriods: tasks.length,
        generatedCount: results.filter((r) => r.status === 'generated').length,
        allExact8x8Count: results.filter((r) => r.all8x8).length,
        zeroRepeatCount: results.filter((r) => r.zeroRepeats).length,
        results,
    });
}

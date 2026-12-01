import { createOpenAI, openai } from '@ai-sdk/openai';
import { generateText } from 'ai';
import { getSession } from '@/lib/auth';
import { getReportPeriodNavigation, getPeriodReportBundle, type ReportPeriodKey } from '@/lib/report-engine';
import {
    saveGeneratedReportConclusion,
    getStoredReportConclusion,
    type ConclusionItem,
} from '@/lib/report-conclusion-store';
import { writeAuditLog } from '@/lib/audit';

export const maxDuration = 300;

const TIANMEN_OFFICIAL_STRATEGIES = `
1. 现代产业体系：坚定构建“一主两新三支撑”现代产业体系，以纺织服装和绿色食品（农副产品深加工）等优势产业为根基，加快壮大生物医药化工、电子信息、装备制造及新能源新材料产业集群。
2. 区域发展战略：紧扣湖北加快建成中部地区崛起重要战略支点部署，立足天门实际推动“融圈、联群、强市”，主动融入武汉都市圈与汉江生态经济带，打造区域先进制造业重要配套基地。
3. 侨乡与返乡创业：加快建成新时代侨乡，持续擦亮“天门衣尚”服装产业品牌，深入实施返乡创业行动，统筹推进就地就近就业与高技能产业工人引育留用。
4. 产教融合与公共就业服务：围绕政校企共建产业学院与企业新型学徒制，精准匹配侯口、多祥、岳口、小板、竟陵、皂市等重点工业镇区用工需求，健全用工时序监测预警与“一企一策”专员服务闭环。
`.trim();

function isExact8x8Title(title: string): boolean {
    const cleaned = (title || '').trim().replace(/[。.！!？?]+$/, '');
    const parts = cleaned.split(/[，,]/);
    if (parts.length !== 2) return false;
    const leftLen = Array.from(parts[0].trim()).length;
    const rightLen = Array.from(parts[1].trim()).length;
    return leftLen === 8 && rightLen === 8;
}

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
    const badIndices: number[] = [];
    items.forEach((it, idx) => {
        if (!isExact8x8Title(it.title)) badIndices.push(idx);
    });
    if (badIndices.length === 0) return items;

    const toFix = badIndices.map((idx) => ({
        idx,
        oldTitle: items[idx].title,
        summary: items[idx].content.slice(0, 70),
    }));

    for (let attempt = 0; attempt < 2; attempt++) {
        const stillBad = toFix.filter((entry) => !isExact8x8Title(items[entry.idx].title));
        if (stillBad.length === 0) break;

        const { text } = await generateText({
            model,
            temperature: 0.2,
            abortSignal: AbortSignal.timeout(35_000),
            system: `你是严格的政府公文标题校准器。请将输入的每条小标题改写为严格的「8个汉字，8个汉字。」双八言对仗格式：
- 逗号“，”前必须恰好 8 个汉字（四字+四字）；
- 逗号“，”后、句号“。”前必须恰好 8 个汉字（四字+四字）；
- 严禁出现数字、引号、括号、百分号，逐字核对字数！
仅返回纯 JSON 数组：[{"idx": 数字, "title": "八个汉字，八个汉字。"}]，不要输出其他任何字符。`,
            prompt: JSON.stringify(stillBad),
        });

        try {
            const jsonMatch = text.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                const repaired = JSON.parse(jsonMatch[0]) as Array<{ idx: number; title: string }>;
                for (const r of repaired) {
                    const norm = normalizeTitlePunctuation(r.title);
                    if (items[r.idx] && isExact8x8Title(norm)) {
                        items[r.idx] = { ...items[r.idx], title: norm };
                    }
                }
            }
        } catch {
            // ignore parse error and keep best effort
        }
    }

    return items;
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
            const all8x8 = [...existing.conclusions, ...existing.suggestions].every((it) =>
                isExact8x8Title(it.title)
            );
            if (all8x8) {
                return { periodKey, status: 'already_exists' as const, all8x8: true };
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
    const context = {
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

    const systemPrompt = `你是一位服务于天门市劳动就业管理局的资深劳动经济与产业就业研判专家。
请严格依据提供的监测统计数据上下文（JSON），撰写本报告第七章《结论与建议》。

【天门市官方发展战略与产业政策参考】
${TIANMEN_OFFICIAL_STRATEGIES}

【核心行文规格：严格「8+8 双八言对仗标题」+「三层研判结构」（铁律）】
1. **严格「8+8 双八言对仗」加粗小标题**：
   - 每一条（1–4）开头必须采用**「8个汉字，8个汉字。」**的双八言对仗标题，包裹在 \`**...**\` 内。
   - 逗号“，”前必须恰好 8 个纯汉字（四字+四字），逗号“，”后、句号“。”前必须恰好 8 个纯汉字（四字+四字），严禁在标题内放数字、引号或三字/五字/六字不规则行业名（具体行业和乡镇名统一放入正文第一句）。
   - **严禁照搬套话**：标题措辞必须精准反映本期真实走向（如大幅增长写“稳步扩增/跃升提速”，微幅波动写“高位企稳/韧性凸显”，季节回落写“阶段回调/存量稳固”），切勿所有期次使用相同标题。
2. **三层研判正文结构（每段 110–150 字，严禁编造 JSON 外数据，缺工率保留两位小数）**：
   - **（一）主要结论（严格 4 条）**：① 实证数据摆事实 → ② 季节与产业动因剖析 → ③ 趋势定性或结构提示（依次覆盖：总量同环比走势、现代产业体系支撑、镇域园区空间承载、招留平衡与缺工薪酬结构）。
   - **（二）对策建议（严格 4 条）**：① 靶向痛点对象 → ② 具体可操作抓手 → ③ 融入天门战略的预期成效（依次覆盖：季节窗口精准用工调度、产教融合与技能激励、重点高流行业稳岗留工、园区配套与监测预警闭环）。

【输出格式（禁止任何开场白或结语）】
### （一）主要结论
1. **八字前半标题，八字后半标题。** 正文……
2. **八字前半标题，八字后半标题。** 正文……
3. **八字前半标题，八字后半标题。** 正文……
4. **八字前半标题，八字后半标题。** 正文……

### （二）对策建议
1. **八字前半标题，八字后半标题。** 正文……
2. **八字前半标题，八字后半标题。** 正文……
3. **八字前半标题，八字后半标题。** 正文……
4. **八字前半标题，八字后半标题。** 正文……`;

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

    const fixedConclusions = await repairNon8x8Titles(model, parsed.conclusions.slice(0, 4));
    const fixedSuggestions = await repairNon8x8Titles(model, parsed.suggestions.slice(0, 4));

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

    const all8x8 = [...fixedConclusions, ...fixedSuggestions].every((it) =>
        isExact8x8Title(it.title)
    );

    return {
        periodKey,
        status: 'generated' as const,
        all8x8,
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
    try {
        const body = await req.json();
        skipEdited = Boolean(body?.skipEdited);
        skipExisting = Boolean(body?.skipExisting);
        if (typeof body?.year === 'string' && body.year.trim()) {
            targetYear = body.year.trim();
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
            if (opt.available) {
                tasks.push({ year, period: opt.key });
            }
        }
    }

    // 分批并发（每批 3 个期次 + 45s 超时自动重试），避免上游连接挂起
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
            mode: 'BATCH_ALL_PERIODS',
            totalPeriods: tasks.length,
            generatedCount: results.filter((r) => r.status === 'generated').length,
        },
    });

    return Response.json({
        totalPeriods: tasks.length,
        generatedCount: results.filter((r) => r.status === 'generated').length,
        allExact8x8Count: results.filter((r) => r.all8x8).length,
        results,
    });
}

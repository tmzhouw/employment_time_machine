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
- 逗号“，”前必须恰好 8 个汉字（必须是「四字词组+四字词组」合成 8 字，例如“总量高位企稳”只有 6 个字不合格，必须补足为“用工总量高位企稳”共 8 个字！）；
- 逗号“，”后、句号“。”前必须恰好 8 个汉字（同样必须是「四字词组+四字词组」合成 8 字，严禁输出 6 字或 7 字！）；
- 严禁出现数字、引号、括号、百分号，输出前逐字默数左 8 字、右 8 字！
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

function hasArabicDigitOrPercent(text: string): boolean {
    return /[0-9０-９%％]/.test(text || '');
}

async function repairSuggestionsWithDigits(
    model: any,
    items: ConclusionItem[]
): Promise<ConclusionItem[]> {
    const badIndices: number[] = [];
    items.forEach((it, idx) => {
        if (hasArabicDigitOrPercent(it.content)) badIndices.push(idx);
    });
    if (badIndices.length === 0) return items;

    const payload = badIndices.map((idx) => ({
        idx,
        title: items[idx].title,
        content: items[idx].content,
    }));

    const { text } = await generateText({
        model,
        temperature: 0.2,
        abortSignal: AbortSignal.timeout(35_000),
        system: `你是市委政研室公文审校专家。请将输入的对策建议正文改写为纯粹面向市领导决策部署的政务公文语言：
- 铁律：改写后的 content 中严禁出现任何阿拉伯数字（0-9）和百分号（%），严禁复读具体人数或占比，严禁设定任何量化百分比目标；
- 保留原有的跨部门协同抓手、行业/镇域指向与治理成效，字数控制在 115-145 字，语句凝练老道。
仅返回纯 JSON 数组：[{"idx": 数字, "content": "去数字后的决策建议正文"}]，不要输出其他任何字符。`,
        prompt: JSON.stringify(payload),
    });

    try {
        const jsonMatch = text.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
            const repaired = JSON.parse(jsonMatch[0]) as Array<{ idx: number; content: string }>;
            for (const r of repaired) {
                if (items[r.idx] && r.content && !hasArabicDigitOrPercent(r.content)) {
                    items[r.idx] = { ...items[r.idx], content: r.content.trim() };
                }
            }
        }
    } catch {
        // ignore parse error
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
            const suggestionsDigitFree = existing.suggestions.every(
                (s) => !hasArabicDigitOrPercent(s.content)
            );
            if (all8x8 && suggestionsDigitFree) {
                return {
                    periodKey,
                    status: 'already_exists' as const,
                    all8x8: true,
                    suggestionsDigitFree: true,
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

    const systemPrompt = `你是一位长期在市委政研室、市政府研究室执笔重点经济与民生参阅件的首席政策研判专家。
请严格依据提供的天门市监测统计数据上下文（JSON），撰写直接呈报市领导参阅决策的报告第七章《结论与建议》。

【天门市官方发展战略与产业政策参考】
${TIANMEN_OFFICIAL_STRATEGIES}

【核心行文规格：严格「8+8 双八言对仗标题」+「结论留核定性、建议去数重策」（铁律）】
1. **严格「8+8 双八言对仗」加粗小标题**：
   - 每一条（1–4）开头必须采用**「8个汉字，8个汉字。」**的双八言对仗标题，包裹在 \`**...**\` 内。
   - 逗号“，”前必须恰好 8 个纯汉字（严格「四字词组+四字词组」共 8 字，严禁写成“总量高位企稳”这种 6 字短句！），逗号“，”后、句号“。”前必须恰好 8 个纯汉字（严格「四字词组+四字词组」共 8 字，严禁写成 6 字或 7 字！），严禁在标题内放数字、百分号、引号、括号或长短不一的具体行业名/镇名（具体行业和乡镇名统一放入正文首句点名）。
   - **紧贴当期走势原创拟题**：标题措辞必须精准反映本期真实走向（如显著增长写“稳步攀升/扩岗提速”，微幅波动写“高位企稳/韧性凸显”，季节回落写“阶段回调/底盘稳固”），切勿套用固定词句。
2. **「（一）主要结论」（严格 4 条，每段 115–145 字 · 原则：留核去碎、以数定性）**：
   - **只留骨干锚点数据、拒绝报菜名**：每段仅精选 **2～3 组最核心的支撑数据**（百分比统一保留两位小数，如 1.26%、31.60%），**严禁把五六个细分行业的微幅涨跌幅挨个罗列成流水账**（仅点出领涨代表与承压代表形成结构对比即可）。
   - **严禁暴露底层缺失字段**：未提供的维度一律静默略过，**严禁出现“某数据尚待补全/未提供/暂无统计”等字眼**。
   - **三层递进研判**：① 骨干数据定基本态势 → ② 季节规律与产业机理析成因 → ③ 点透深层结构特征与前瞻提示（依次覆盖：总量运行态势、现代产业支撑、镇域园区承载、招留流转与技能紧缺症结）。
3. **「（二）对策建议」（严格 4 条，每段 115–145 字 · 原则：彻底零数字、升维市级统筹决策）**：
   - **零数字最高红线（必须死守）**：对策建议的正文与标题中**严禁出现任何阿拉伯数字（0–9）和百分号（%）**！严禁复读前文人数、占比或增幅，**更严禁擅自拍脑袋虚设未经市政府审定的量化考核指标**（如严禁写“控制在X%以内”；“一主两新三支撑”“一企一策”等固定中文专有词除外）。
   - **市级领导决策站位**：摒弃单一科室日常琐碎口吻，站在市委、市政府全局统筹高度，严格按 **「锚定靶向领域 → 部署跨部门协同机制与政策工具组合（统筹人社、经信、教育职院、园区及属地乡镇联动） → 指明预期治理成效」** 行文（依次覆盖：跨周期供需错峰调度、重点产业分类稳岗纾困、产教评融合与技能人才供给、核心园区产城配套与监测闭环）。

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
    const titleFixedSuggestions = await repairNon8x8Titles(model, parsed.suggestions.slice(0, 4));
    const fixedSuggestions = await repairSuggestionsWithDigits(model, titleFixedSuggestions);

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
    const suggestionsDigitFree = fixedSuggestions.every(
        (s) => !hasArabicDigitOrPercent(s.content)
    );

    return {
        periodKey,
        status: 'generated' as const,
        all8x8,
        suggestionsDigitFree,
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

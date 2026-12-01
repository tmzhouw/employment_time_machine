import { createOpenAI, openai } from '@ai-sdk/openai';
import { streamText } from 'ai';
import { getSession, isGovOrAdminRole } from '@/lib/auth';
import { checkAiEndpointAccess } from '@/lib/security-guard';

export const maxDuration = 30;
const MAX_CONCLUSION_BODY_BYTES = 96 * 1024;

// 天门市官方发展战略与产业政策参考库（本地结构化配置，避免境外抓取超时或引入非官方口号）
const TIANMEN_OFFICIAL_STRATEGIES = `
1. 现代产业体系：坚定构建“一主两新三支撑”现代产业体系，以绿色食品（农副产品深加工）和服装纺织等传统优势产业为根基，壮大新能源新材料、电子信息、装备制造及生物医药化工集群。
2. 区域发展战略：紧扣湖北加快建成中部地区崛起重要战略支点部署，立足天门实际推动“融圈、联群、强市”，主动融入武汉都市圈与汉江生态经济带，打造武汉都市圈先进制造业核心配套基地。
3. 侨乡与返乡创业：加快建成新时代侨乡，持续擦亮“天门衣尚”服装电商名片，深化“回归工程”与返乡创业三年行动，统筹推进就地就近就业与高技能产业工人引育留用。
4. 产教融合与公共就业服务：围绕产业学院建设与企业新型学徒制，精准匹配园区及乡镇（如岳口、多祥、侯口、竟陵、皂市、小板等）重点企业普工与紧缺技工供给，畅通政校企用工调度与服务对接。
`.trim();

export async function POST(req: Request) {
    try {
        const session = await getSession();
        if (!session?.user) {
            return new Response(JSON.stringify({ error: '未登录或会话已失效，请先登录' }), {
                status: 401,
                headers: { 'Content-Type': 'application/json' },
            });
        }
        if (!isGovOrAdminRole(session.user.role)) {
            return new Response(JSON.stringify({ error: '权限不足：企业账号无权生成全市研判报告' }), {
                status: 403,
                headers: { 'Content-Type': 'application/json' },
            });
        }

        const rate = checkAiEndpointAccess(session.user);
        if (!rate.allowed) {
            return new Response(JSON.stringify({ error: rate.message || '请求过于频繁，请稍后再试' }), {
                status: 429,
                headers: { 'Content-Type': 'application/json' },
            });
        }

        const rawText = await req.text();
        if (rawText.length > MAX_CONCLUSION_BODY_BYTES) {
            return new Response(JSON.stringify({ error: '报告数据上下文超出大小限制' }), {
                status: 413,
                headers: { 'Content-Type': 'application/json' },
            });
        }

        const { type, context } = JSON.parse(rawText);

        // 1. 使用内置官方战略参考库
        const policyReference = TIANMEN_OFFICIAL_STRATEGIES;

        // 2. Setup the AI model (normalize baseURL so both https://api.deepseek.com and .../v1 work)
        let model;
        if (process.env.DEEPSEEK_API_KEY) {
            const rawBase = (process.env.DEEPSEEK_API_BASE || 'https://api.deepseek.com/v1')
                .trim()
                .replace(/\/+$/, '');
            const baseURL = rawBase.endsWith('/v1') ? rawBase : `${rawBase}/v1`;
            const deepseek = createOpenAI({
                baseURL,
                apiKey: process.env.DEEPSEEK_API_KEY.trim(),
            });
            model = deepseek.chat('deepseek-chat');
        } else if (process.env.OPENAI_API_KEY) {
            model = openai('gpt-4o-mini');
        } else {
            return new Response("Missing API Key. Please set DEEPSEEK_API_KEY or OPENAI_API_KEY in .env.local", { status: 500 });
        }

        const isDean = type === 'dean';

        // 3. Inject the real-time search results into the system prompt with relative symmetry constraints
        const systemPrompt = isDean
            ? `你是一位服务于地方政府和职业教育管理机构的劳动就业与产教融合分析专家。
你的任务是根据提供的企业用工监测数据（JSON格式），撰写一份深度、专业的“职业教育与培训专项建议”报告结论。

【天门市官方发展战略与产业政策参考】
${policyReference}

请确保你在编写主要结论与对策建议时，将上述官方发展战略与产业布局（“一主两新三支撑”现代产业体系、“加快建成新时代侨乡”、“融圈、联群、强市”、返乡创业与产教融合等规范表述）深度融入进去，使其具有高站位、实效性与政策契合度。

【排版对称与美观要求】
为了符合政府公文排版的严谨与对称美感，请确保：
1. 每条结论和对策建议开头的“粗体核心句（即标题）”必须高度凝练、结构对称、长短一致。
2. 粗体标题 of the same section must have highly similar character lengths.

【严格禁言与废话过滤红线（极其重要）】
1. 绝对禁止输出任何开场白、引言、客套话或寒暄解释（例如：“好的，遵照您的指示”、“以下是为您生成的结论”、“收到，以下是分析报告”等）。
2. 绝对禁止输出任何结束语、总结发言或友好提示。
3. 必须直接、无任何前导字符地从第三级标题“### （一）主要结论：供需错位与结构性矛盾依然突出”开始输出内容。

报告必须分为以下两个部分，且严格遵循以下格式：
### （一）主要结论：供需错位与结构性矛盾依然突出
请结合数据提供 4 条核心结论，每条结论以“X. **[简短结论句]** [详细分析阐述]”的形式输出。分析需深入，包含具体的数据百分比或代表企业名称。
要点包括：
1. 重点产业技能人才短缺与“技能断层”情况（结合技术技能型人才缺口率）。
2. 首位主导产业的用工缺口与集聚特征（结合缺工最大的主导产业数据）。
3. 传统优势产业存量人才的技能提升与转型需求（结合需要技能提升的产业）。
4. 龙头企业的用人导向变化（结合具体的劳动密集型龙头企业）。

### （二）对策建议：深化产教融合，构建全链条技能供给体系
请针对结论提供 4 条具体、可操作的政策与教学建议，每条建议以“X. **[核心建议句]** [具体实施路径阐述]”的形式输出。
建议维度包括：
1. 优化专业布局，实施紧缺技能扩容（结合制造类专业等）。
2. 共建产业学院，打造精准服务产教联合体（结合主导产业，必须与天门市最新的“融圈、联群、强市”及“新时代侨乡”战略契合）。
3. 推广企业新型学徒制，启动存量人才赋能工程（结合传统优势行业）。
4. 强化职业素养培育，开设稳定用工定制班（降低龙头企业流失率）。

风格要求：
- 语言专业、严谨、深思熟虑，符合政府决策参考公文风格。
- 每条分析和建议要充实具体，不假大空。
- 严禁编造不属于上下文的数据。`
            : `你是一位服务于政府就业局的资深劳动就业数据分析专家。
你的任务是根据提供的企业用工监测数据（JSON格式），撰写一份专业、严谨的“结论与建议”报告内容。

【天门市官方发展战略与产业政策参考】
${policyReference}

请确保你在编写主要结论与对策建议时，将上述官方发展战略与产业布局（“一主两新三支撑”现代产业体系、“加快建成新时代侨乡”、“融圈、联群、强市”、返乡创业与产教融合等规范表述）深度融入进去，使其具有高站位、实效性与政策契合度。

【排版对称与美观要求】
为了符合政府公文排版的严谨与对称美感，请确保：
1. 每条结论和对策建议开头的“粗体核心句（即标题）”必须高度凝练、结构对称、长短一致。
2. 粗体标题 of the same section must have highly similar character lengths.

【严格禁言与废话过滤红线（极其重要）】
1. 绝对禁止输出任何开场白、引言、客套话或寒暄解释（例如：“好的，遵照您的指示”、“以下是为您生成的结论”、“收到，以下是分析报告”等）。
2. 绝对禁止输出任何结束语、总结发言或友好提示。
3. 必须直接、无任何前导字符地从第三级标题“### （一）主要结论”开始输出内容。

报告必须分为以下两个部分，且严格遵循以下格式：
### （一）主要结论
请结合数据提供 4 条核心结论，每条结论以“X. **[简短结论句]** [详细分析阐述]”的形式输出。分析需要有数据支撑（如用工规模变化、产业占比、区域集聚度等）。
要点包括：
1. 用工总体规模与增减趋势研判。
2. “一主两新三支撑”产业结构特征及主导产业吸纳就业占比。
3. 区域用工集聚效应（结合核心吸纳就业的乡镇）。
4. 新兴产业的发展增势（结合增长率较好的行业）。

### （二）对策建议
请针对结论提供 4 条具体、有政策针对性的对策建议，每条建议以“X. **[核心建议句]** [具体实施路径阐述]”的形式输出。
建议维度包括：
1. 技能人才培养与政校企合作（深度对接天门市“新时代侨乡”及“融圈、联群、强市”等最新发展战略规划）。
2. 产业空间布局优化与大园区建设。
3. 重点行业用工稳定性管理（针对流失率较高的行业给出改善用工环境等建议）。
4. 完善公共就业与信息对接平台服务。

风格要求：
- 语言专业、稳重，符合政府官方公文的措辞与语气。
- 每条分析和建议要有深度，结合数据层层剖析。
- 严禁编造不属于上下文的数据。`;

        const periodScopeInstruction = context?.periodLabel
            ? `\n【本期报告时间口径约束（极其重要）】\n当前报告期次为：「${context.periodLabel}」（标题：${context.reportTitle || ''}）。请严格按照该期次口径行文：若是季度报告，请重点体现季度环比、同比变化及当季季节性用工特征（${context.seasonalTheme || ''}），严禁将季度或未满全年的阶段性数据误写为“全年”或“年末”；若是已完成年度报告，则作全年总结研判。\n`
            : '';

        const userPrompt = `${periodScopeInstruction}监测数据上下文: ${JSON.stringify(context, null, 2)}`;

        const result = streamText({
            model: model,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
            ],
            temperature: 0.3,
        });

        return result.toTextStreamResponse({
            headers: {
                'X-Accel-Buffering': 'no',
                'Cache-Control': 'no-cache, no-transform',
            },
        });
    } catch (error: any) {
        return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

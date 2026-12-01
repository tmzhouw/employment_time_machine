import { createOpenAI, openai } from '@ai-sdk/openai';
import { streamText } from 'ai';
import { getSession, isGovOrAdminRole } from '@/lib/auth';
import { checkAiEndpointAccess } from '@/lib/security-guard';

export const maxDuration = 45;
const MAX_CONCLUSION_BODY_BYTES = 96 * 1024;

// 天门市官方发展战略与产业政策参考库
const TIANMEN_OFFICIAL_STRATEGIES = `
1. 现代产业体系：坚定构建“一主两新三支撑”现代产业体系，以纺织服装和绿色食品（农副产品深加工）等优势产业为根基，加快壮大生物医药化工、电子信息、装备制造及新能源新材料产业集群。
2. 区域发展战略：紧扣湖北加快建成中部地区崛起重要战略支点部署，立足天门实际推动“融圈、联群、强市”，主动融入武汉都市圈与汉江生态经济带，打造区域先进制造业重要配套基地。
3. 侨乡与返乡创业：加快建成新时代侨乡，持续擦亮“天门衣尚”服装产业品牌，深入实施返乡创业行动，统筹推进就地就近就业与高技能产业工人引育留用。
4. 产教融合与公共就业服务：围绕政校企共建产业学院与企业新型学徒制，精准匹配侯口、多祥、岳口、小板、竟陵、皂市等重点工业镇区用工需求，健全用工时序监测预警与“一企一策”专员服务闭环。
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

        const { context } = JSON.parse(rawText);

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
            return new Response(
                'Missing API Key. Please set DEEPSEEK_API_KEY or OPENAI_API_KEY in .env.local',
                { status: 500 }
            );
        }

        const systemPrompt = `你是一位服务于天门市劳动就业管理局的资深劳动经济与产业就业研判专家。
请严格依据用户提供的监测统计数据上下文（JSON），撰写本报告第七章《结论与建议》。

【天门市官方发展战略与产业政策参考】
${TIANMEN_OFFICIAL_STRATEGIES}

【核心行文规格：严格「8+8 双八言对仗标题」+「三层研判结构」（必须 100% 严格执行）】
1. **严格「8+8 双八言对仗」加粗小标题（铁律）**：
   - 每一条（1–4）开头必须采用**「8个汉字，8个汉字。」**的双八言对仗标题，整条标题包裹在 \`**...**\` 内。
   - **字数硬性要求**：中文逗号“，”前面**必须恰好 8 个纯汉字**（采用「四字词组 + 四字词组」节奏），中文逗号“，”后面、句号“。”前面**必须恰好 8 个纯汉字**（同样采用「四字词组 + 四字词组」节奏），不含标点合计严格 16 个汉字！
   - **避坑禁令**：标题内**严禁**出现阿拉伯数字、百分号、引号，也**严禁**直接塞入三字/五字/六字等长短不一的具体行业全称（具体行业名称和镇名一律放在紧随其后的正文第一句点名），确保全部 8 条加粗标题在排版上宽度一字不差、像刀切一样整齐对齐！
   - **格式结构示范（仅示范“8字，8字。”字数结构，严禁直接照搬原词！必须依据当期增减方向、领涨行业与季节特征原创拟定标题）**：
     - 句式结构示范：\`**四字词组+四字词组（共8字），四字词组+四字词组（共8字）。**\`（例如：显著增长期可用“用工规模稳步攀升，扩岗吸纳动能强劲。”；平稳期可用“用工总量高位企稳，工业就业韧性凸显。”；阶段回落期可用“用工规模阶段回调，核心产线总体稳固。”）
   - 输出每一条标题前，请先默数逗号前后是否均为严格的 8 个汉字（若为 6 字、7 字或 9 字，必须改写为四四对仗的 8 个汉字后再输出）。
2. **三层研判正文结构（每段正文控制在 110–150 字，充实严谨、不喊空口号）**：
   - **（一）主要结论（严格 4 条）**每段遵循「① 实证数据摆事实 → ② 季节与产业动因剖析 → ③ 趋势定性或结构提示」：
     - 第 1 条（总量与走势）：引用期末在岗人数、较期初增减及同比变化 → 结合当期生产季节特征剖析 → 定性全市工业就业基本盘状态。
     - 第 2 条（产业体系支撑）：引用“一主两新三支撑”占比及首位产业占比 → 对比领涨行业与回落/承压行业分化原因 → 定性产业吸纳就业结构。
     - 第 3 条（区域园区集聚）：引用排名前列重点乡镇合计用工占比 → 结合园区承载与镇域产业定位析因 → 定性产城融合空间集聚特征。
     - 第 4 条（招留平衡、缺工结构与薪酬）：引用当期累计新招人数、累计流失人数、流动率、总体缺工率（保持两位小数，如 1.06%）、普工与技工紧缺占比及岗位月薪均值 → 辨析是“总量缺工”还是“一线换手偏快/技能人才结构偏紧” → 给出前瞻提示。
   - **（二）对策建议（严格 4 条）**每段遵循「① 靶向痛点对象 → ② 具体可操作抓手 → ③ 融入天门发展战略的预期成效」，且必须与上述 4 条结论发现的痛点一一对应：
     - 第 1 条（精准用工调度）：紧扣当期季节窗口（一季度春风行动返乡留岗 / 二季度高校毕业生对接 / 三季度金九银十旺季保供 / 四季度岁末稳产留工与来年摸排），点名当期缺工首位行业开展专场对接与跨镇余缺调剂。
     - 第 2 条（产教融合育才）：针对普工与技工紧缺比例及技能岗位月薪水平，推进政校企共建产业学院、订单定向班与企业新型学徒制，强化技能溢价激励。
     - 第 3 条（重点行业稳岗降流）：点名当期流失率偏高的重点行业，指导企业优化计件薪酬、工龄稳岗津贴与车间食宿环境，降低熟练工流失。
     - 第 4 条（园区配套与监测闭环）：紧扣“融圈、联群、强市”与“加快建成新时代侨乡”部署，聚焦头部承载乡镇完善通勤生活配套，依托时序监测平台健全预警与专员包保闭环。

【严格禁言与输出格式红线（极其重要）】
1. 严禁输出任何开场白、寒暄、说明或结尾总结，严禁编造 JSON 上下文之外的数字（缺工率原样引用两位小数）。
2. 必须且只能输出以下两个三级标题及各自编号 1–4 的段落，每段独占一行：
### （一）主要结论
1. **前半句标题，后半句标题。** 正文内容……
2. **前半句标题，后半句标题。** 正文内容……
3. **前半句标题，后半句标题。** 正文内容……
4. **前半句标题，后半句标题。** 正文内容……

### （二）对策建议
1. **前半句标题，后半句标题。** 正文内容……
2. **前半句标题，后半句标题。** 正文内容……
3. **前半句标题，后半句标题。** 正文内容……
4. **前半句标题，后半句标题。** 正文内容……`;

        const periodScopeInstruction = context?.periodLabel
            ? `\n【本期报告时间口径约束（极其重要）】\n当前报告期次为：「${context.periodLabel}」（标题：${context.reportTitle || ''}）。请严格按照该期次口径行文：若是季度报告，重点体现季度环比、同比变化及当季季节性用工特征（${context.seasonalTheme || ''}），严禁将季度或未满全年的阶段性数据误写为“全年”或“年末”；若是已完成年度报告，则作全年总结研判。\n`
            : '';

        const userPrompt = `${periodScopeInstruction}监测统计数据上下文:\n${JSON.stringify(context, null, 2)}`;

        const result = streamText({
            model,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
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
            headers: { 'Content-Type': 'application/json' },
        });
    }
}

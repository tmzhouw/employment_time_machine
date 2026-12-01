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

        const sanitizedContext =
            context && typeof context === 'object'
                ? Object.fromEntries(
                      Object.entries(context).filter(([_, v]) => {
                          if (v === null || v === undefined || v === '') return false;
                          if (Array.isArray(v) && v.length === 0) return false;
                          return true;
                      })
                  )
                : context;

        const systemPrompt = `你是一位长期在市委政研室、市政府研究室执笔重点经济与民生参阅件的首席政策研判专家。
请严格依据用户提供的天门市监测统计数据上下文（JSON），撰写直接呈报市领导参阅决策的报告第七章《结论与建议》。

【天门市官方发展战略与产业政策参考】
${TIANMEN_OFFICIAL_STRATEGIES}

【核心行文规格：严格「8+8 双八言对仗标题」+「结论留核定性、建议去数重策」（必须 100% 严格执行）】
1. **严格「8+8 双八言对仗」加粗小标题（铁律）**：
   - 每一条（1–4）开头必须采用**「8个汉字，8个汉字。」**的双八言对仗标题，整条标题包裹在 \`**...**\` 内。
   - **字数硬性要求**：中文逗号“，”前面**必须恰好 8 个纯汉字**（严格采用「四字词组+四字词组」双四字合成八字节奏，**严禁写成“总量高位企稳”这种 6 字短句，必须补足为“用工总量高位企稳”共 8 字**），中文逗号“，”后面、句号“。”前面**必须恰好 8 个纯汉字**（同样严格采用「四字词组+四字词组」共 8 字，**严禁写成 6 字或 7 字**），不含标点合计严格 16 个汉字！
   - **避坑禁令**：标题内**严禁**出现阿拉伯数字、百分号、引号、括号，也**严禁**塞入长短不一的具体行业全称或镇名（具体行业和镇名统一放入正文首句点名）。必须紧扣当期真实涨跌方向与季节特征原创拟题，切勿套用固定模板词句。

2. **「（一）主要结论」（严格 4 条，每段 115–145 字 · 原则：留核去碎、以数定性）**：
   - **精选骨干数据、拒绝报菜名**：每段仅保留 **2～3 组最关键的核心支撑数据**（所有百分比统一保留两位小数，如 1.26%、31.60%），**严禁把五六个细分行业的微幅涨跌幅逐一罗列成流水账**（仅点名领涨代表与承压代表作结构对比即可）。
   - **严禁暴露底层缺失字段**：上下文未提供或为空的维度一律静默跳过，**严禁在正文中出现“某数据尚待补全/未提供/暂无统计”等系统白话**。
   - **三层递进研判结构（骨干数据定态势 → 季节与产业机理析成因 → 点透趋势本质与结构隐忧）**：
     - 第 1 条（总量运行态势）：聚焦期末在岗规模、同环比核心走势与招留对冲态势 → 结合当期生产订单周期与季节规律析因 → 定性全市工业就业基本盘韧性。
     - 第 2 条（现代产业支撑）：聚焦“一主两新三支撑”主导吸纳格局 → 对比传统支柱产业“压舱石”作用与部分新兴赛道阶段性承压分化 → 揭示产业就业结构特征。
     - 第 3 条（镇域空间承载）：聚焦核心工业镇区集聚承载度与缺工率阶段走势 → 结合重点园区产业集聚特征剖析 → 点明园区承载优势与基层公共就业服务下沉需求。
     - 第 4 条（招留与技能结构）：聚焦当期人员流转与普工、技工缺口结构特征 → 深入辨析“总量平稳下的局部高频换手”与“一线技能人才结构性紧缺”双重症结 → 作出前瞻研判。

3. **「（二）对策建议」（严格 4 条，每段 115–145 字 · 原则：彻底零数字、升维市级统筹决策）**：
   - **零数字最高红线（必须死守）**：对策建议的正文与标题中**严禁出现任何阿拉伯数字（0–9）和百分号（%）**！严禁复读前文已出现的任何人数、占比或增幅，**更严禁擅自拍脑袋虚设未经市政府审定的量化考核指标**（如严禁出现“控制在X%以内”“提升X个百分点”等字眼；“一主两新三支撑”“一企一策”等固定中文专有词除外）。
   - **市级领导决策站位**：摒弃单一科室日常琐碎口吻，站在市委、市政府全局统筹高度，严格按 **「锚定靶向领域 → 部署跨部门协同机制与政策工具组合（统筹人社、经信、教育职院、园区及属地乡镇联动） → 指明预期治理成效」** 行文：
     - 第 1 条（跨周期供需精准调度）：紧扣当期季节窗口与订单波峰波谷，健全重点企业阶段性用工需求清单、镇域间劳务余缺调剂及外出务工人员精准回引机制，提升供需靶向匹配效率。
     - 第 2 条（重点产业分类稳岗纾困）：对纺织服装、农副产品深加工等传统支柱产业，紧扣“天门衣尚”等品牌培育强化稳岗扩岗支撑，筑牢就业基本盘；对电子信息等员工流转较快的新兴产业，由人社、经信会同园区开展“一企一策”联合问诊，统筹稳岗政策激励与企业用工生态改善，推动由“高频招工补缺”向“优化环境留人”转变。
     - 第 3 条（产教评融合与技能人才供给）：围绕制造业技术升级与技工紧缺短板，深化政校企共建现代产业学院、订单定向培养与企业新型学徒制，健全技能等级评价与薪酬激励挂钩机制，畅通普工向高技能产业工人转型通道。
     - 第 4 条（核心园区产城配套与监测闭环）：紧扣“融圈、联群、强市”部署与重点工业镇区集聚格局，推动公共就业服务力量向核心园区延伸下沉，统筹补齐园区通勤交通、安居生活、子女入学等产城配套短板，健全用工时序监测预警与专员服务闭环，增强就地就近就业承载力。

【严格禁言与输出格式红线】
1. 严禁输出任何开场白、寒暄、说明或结尾总结，严禁编造数据。
2. 必须且只能输出以下两个三级标题及各自编号 1–4 的段落，每段独占一行：
### （一）主要结论
1. **前半句八字标题，后半句八字标题。** 正文内容……
2. **前半句八字标题，后半句八字标题。** 正文内容……
3. **前半句八字标题，后半句八字标题。** 正文内容……
4. **前半句八字标题，后半句八字标题。** 正文内容……

### （二）对策建议
1. **前半句八字标题，后半句八字标题。** 正文内容……
2. **前半句八字标题，后半句八字标题。** 正文内容……
3. **前半句八字标题，后半句八字标题。** 正文内容……
4. **前半句八字标题，后半句八字标题。** 正文内容……`;

        const periodScopeInstruction = sanitizedContext?.periodLabel
            ? `\n【本期报告时间口径约束（极其重要）】\n当前报告期次为：「${sanitizedContext.periodLabel}」（标题：${sanitizedContext.reportTitle || ''}）。请严格按照该期次口径行文：若是季度报告，重点体现季度环比、同比变化及当季季节性用工特征（${sanitizedContext.seasonalTheme || ''}），严禁将季度或未满全年的阶段性数据误写为“全年”或“年末”；若是已完成年度报告，则作全年总结研判。\n`
            : '';

        const userPrompt = `${periodScopeInstruction}监测统计数据上下文:\n${JSON.stringify(sanitizedContext, null, 2)}`;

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

import { createOpenAI, openai } from '@ai-sdk/openai';
import { streamText } from 'ai';
import { getSession, isGovOrAdminRole } from '@/lib/auth';
import { checkAiEndpointAccess } from '@/lib/security-guard';

export const maxDuration = 30;
const MAX_CHAT_BODY_BYTES = 64 * 1024;

export async function POST(req: Request) {
    const session = await getSession();
    if (!session?.user) {
        return new Response(JSON.stringify({ error: '未登录或会话已失效，请先登录' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
        });
    }
    if (!isGovOrAdminRole(session.user.role)) {
        return new Response(JSON.stringify({ error: '权限不足：企业账号无权调用AI研判助手' }), {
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
    if (rawText.length > MAX_CHAT_BODY_BYTES) {
        return new Response(JSON.stringify({ error: '请求内容超出长度限制' }), {
            status: 413,
            headers: { 'Content-Type': 'application/json' },
        });
    }
    const { messages } = JSON.parse(rawText);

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
        model = deepseek.chat((process.env.DEEPSEEK_FLASH_MODEL || 'deepseek-flash').trim());
    } else if (process.env.OPENAI_API_KEY) {
        model = openai('gpt-4o-mini');
    } else {
        return new Response("Missing API Key. Please set DEEPSEEK_API_KEY or OPENAI_API_KEY in .env.local", { status: 500 });
    }

    const result = streamText({
        model: model,
        messages,
        system: `你是一位主要服务于政府领导的劳动就业数据分析专家。
    你的任务是根据提供的企业用工监测数据（JSON格式），撰写一份简明扼要、且具有政策建议价值的“用工形势研判”。
    
    分析维度要求：
    1. **总量研判**：基于“在岗总数”和“净增长”，判断全市工业用工是扩张还是收缩。
    2. **结构矛盾**：特别是对比“缺工TOP”和“新招TOP”名单。
       - 如果某企业同时出现在两个榜单，说明存在“高流失”问题，需重点预警。
       - 如果某企业仅缺工不招人，可能是招工难；仅招人不缺工，是正常扩张。
    3. **政策建议**：建议必须具体。例如对于流失率高的企业建议改善薪酬环境；对缺工大的行业建议举办专场招聘会。

    风格要求：
    - 语言专业、严谨，符合政府公文风格。
    - 篇幅控制在 300-500 字之间。
    - 严禁编造数据，所有分析必须基于提供的上下文。`,
    });

    return result.toTextStreamResponse({
        headers: {
            'X-Accel-Buffering': 'no',
            'Cache-Control': 'no-cache, no-transform',
        },
    });
}

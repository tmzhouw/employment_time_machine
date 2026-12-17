import { createOpenAI, openai } from '@ai-sdk/openai';
import { streamText } from 'ai';
import { getSession, isGovOrAdminRole } from '@/lib/auth';
import { checkAiEndpointAccess } from '@/lib/security-guard';
import { buildDirectorBriefSystemPrompt } from '@/lib/report-conclusion-prompt';

export const maxDuration = 90;
const MAX_CONCLUSION_BODY_BYTES = 96 * 1024;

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
            model = deepseek.chat((process.env.DEEPSEEK_PRO_MODEL || 'deepseek-v4-pro').trim());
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
                      Object.entries(context).filter(([k, v]) => {
                          if (k === 'salaryBenchmarks') return false;
                          if (v === null || v === undefined || v === '') return false;
                          if (Array.isArray(v) && v.length === 0) return false;
                          return true;
                      })
                  )
                : context;

        const inferredPeriod = sanitizedContext?.isQuarterly
            ? `Q${sanitizedContext?.quarterNum || 1}`
            : 'annual';
        const systemPrompt = buildDirectorBriefSystemPrompt(
            sanitizedContext?.dataYear,
            inferredPeriod
        );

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

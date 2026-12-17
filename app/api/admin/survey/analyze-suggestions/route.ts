import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { createOpenAI, openai } from '@ai-sdk/openai';
import { generateText } from 'ai';
import { requireSuperAdmin } from '@/lib/auth';
import { checkAiEndpointAccess } from '@/lib/security-guard';
import { writeAuditLog } from '@/lib/audit';
import { listAllSurveyResponses } from '@/lib/survey-db';
import {
  QUESTION_MAP,
  computeSurveyAnalytics,
  formatAnswerForDisplay,
  type StoredResponseRecord,
} from '@/lib/survey-schema';
import {
  normalizeSuggestionText,
  partitionSuggestions,
  type SuggestionAiAnalysis,
  type SuggestionThemeItem,
} from '@/lib/survey-suggestions-ai';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const CACHE_FILE_PATH = path.join(process.cwd(), 'data', 'survey_suggestions_ai_cache.json');

let memoryCache: SuggestionAiAnalysis | null = null;

function computeFingerprint(effectiveTexts: string[]): string {
  const hash = crypto.createHash('sha256');
  hash.update(`v2-v4pro|count=${effectiveTexts.length}|`);
  for (const t of effectiveTexts) {
    hash.update(t);
    hash.update('\n');
  }
  return hash.digest('hex').slice(0, 24);
}

function readCachedAnalysis(): SuggestionAiAnalysis | null {
  if (memoryCache) return memoryCache;
  if (!fs.existsSync(CACHE_FILE_PATH)) return null;
  try {
    const raw = fs.readFileSync(CACHE_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as SuggestionAiAnalysis;
    if (parsed && Array.isArray(parsed.themes) && parsed.themes.length > 0) {
      memoryCache = parsed;
      return parsed;
    }
  } catch (err) {
    console.warn('[SurveyAI] Failed to read cache file:', (err as Error).message);
  }
  return null;
}

function writeCachedAnalysis(analysis: SuggestionAiAnalysis): void {
  memoryCache = analysis;
  try {
    fs.mkdirSync(path.dirname(CACHE_FILE_PATH), { recursive: true });
    const tmp = `${CACHE_FILE_PATH}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(analysis, null, 2), 'utf8');
    fs.renameSync(tmp, CACHE_FILE_PATH);
  } catch (err) {
    console.warn('[SurveyAI] Failed to persist cache file:', (err as Error).message);
  }
}

function getAiModel(): { model: any; modelName: string } {
  if (process.env.DEEPSEEK_API_KEY) {
    const rawBase = (process.env.DEEPSEEK_API_BASE || 'https://api.deepseek.com/v1')
      .trim()
      .replace(/\/+$/, '');
    const baseURL = rawBase.endsWith('/v1') ? rawBase : `${rawBase}/v1`;
    const modelId = (process.env.DEEPSEEK_PRO_MODEL || 'deepseek-v4-pro').trim();
    const deepseek = createOpenAI({
      baseURL,
      apiKey: process.env.DEEPSEEK_API_KEY.trim(),
    });
    const displayName =
      modelId === 'deepseek-v4-pro'
        ? 'DeepSeek-V4-Pro'
        : modelId === 'deepseek-flash'
          ? 'DeepSeek-V4.1-Flash'
          : modelId;
    return { model: deepseek.chat(modelId), modelName: displayName };
  }
  if (process.env.OPENAI_API_KEY) {
    return { model: openai('gpt-4o-mini'), modelName: 'GPT-4o-mini' };
  }
  throw new Error('未配置大模型密钥（DEEPSEEK_API_KEY 或 OPENAI_API_KEY）');
}

function extractJsonObject(raw: string): any {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('大模型返回内容未包含有效 JSON 结构');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

function stripOptionCode(formatted: string): string {
  return formatted.replace(/^[A-Z]\./, '').trim();
}

function buildPersonaTag(record: StoredResponseRecord | undefined): string {
  if (!record) return '';
  const tags: string[] = [];
  const q11 = stripOptionCode(formatAnswerForDisplay(QUESTION_MAP.q11, record.answers, record.otherTexts));
  const q12 = stripOptionCode(formatAnswerForDisplay(QUESTION_MAP.q12, record.answers, record.otherTexts));
  const q4 = stripOptionCode(formatAnswerForDisplay(QUESTION_MAP.q4, record.answers, record.otherTexts));
  const q7 = stripOptionCode(formatAnswerForDisplay(QUESTION_MAP.q7, record.answers, record.otherTexts));

  if (q11) tags.push(`意愿:${q11.slice(0, 8)}`);
  if (q12) tags.push(`方向:${q12.slice(0, 6)}`);
  if (q4) tags.push(`行业:${q4.slice(0, 10)}`);
  if (q7) tags.push(`务工地:${q7.slice(0, 6)}`);
  return tags.length > 0 ? `[${tags.join(' | ')}] ` : '';
}

export async function GET() {
  try {
    await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权访问';
    return NextResponse.json({ error: msg }, { status: msg.includes('未登录') ? 401 : 403 });
  }

  try {
    const { records } = await listAllSurveyResponses();
    const analytics = computeSurveyAnalytics(records);
    const { effective, noise } = partitionSuggestions(analytics.suggestions);
    const currentFingerprint = computeFingerprint(
      effective.map((s) => normalizeSuggestionText(s.text))
    );
    const cached = readCachedAnalysis();

    return NextResponse.json(
      {
        analysis: cached,
        isStale: Boolean(cached && cached.fingerprint !== currentFingerprint),
        currentStats: {
          rawCount: analytics.suggestions.length,
          effectiveCount: effective.length,
          filteredNoiseCount: noise.length,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[GET /api/admin/survey/analyze-suggestions] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '获取 AI 意见分析缓存失败' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  let admin;
  try {
    admin = await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权操作';
    return NextResponse.json({ error: msg }, { status: msg.includes('未登录') ? 401 : 403 });
  }

  const rate = checkAiEndpointAccess(admin);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: rate.message || 'AI 分析请求过于频繁，请稍后再试' },
      { status: 429 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const force = Boolean(body?.force);

    const { records } = await listAllSurveyResponses();
    const recordMap = new Map<number, StoredResponseRecord>(records.map((r) => [r.id, r]));
    const analytics = computeSurveyAnalytics(records);
    const { effective, noise } = partitionSuggestions(analytics.suggestions);
    const effectiveTexts = effective.map((s) => normalizeSuggestionText(s.text));
    const currentFingerprint = computeFingerprint(effectiveTexts);

    if (effectiveTexts.length === 0) {
      return NextResponse.json(
        { error: '当前暂无有效的实质性意见与建议可供大模型分析' },
        { status: 400 }
      );
    }

    if (!force) {
      const cached = readCachedAnalysis();
      if (cached && cached.fingerprint === currentFingerprint) {
        return NextResponse.json({
          analysis: cached,
          fromCache: true,
          isStale: false,
        });
      }
    }

    const { model, modelName } = getAiModel();

    // Feed all effective suggestions enriched with respondent persona tags (V4-Pro has 1M context)
    const numberedFeed = effective
      .slice(0, 800)
      .map((item, idx) => {
        const persona = buildPersonaTag(recordMap.get(item.id));
        const cleanText = normalizeSuggestionText(item.text).slice(0, 220);
        return `${idx + 1}. ${persona}${cleanText}`;
      })
      .join('\n');

    const systemPrompt = `你是湖北省天门市人力资源和社会保障局资深政策研究员与市政府政务公文撰写专家。
你的任务是对「2026年度天门市外出务工经商人员返乡就业创业意愿情况调查问卷」第28题的全部有效开放式意见与建议（每条均附有受访者返乡意愿、就业/创业方向、当前行业与务工地画像标签）进行深度语义聚类与交叉画像研判，形成可直接呈报市领导审阅的正式统计分析报告（PDF）核心章节。

要求：
1. 严格忠实于下方真实有效建言与画像标签，精准统计并归纳高频诉求，严禁凭空捏造数据、编造原话或空泛套话。
2. 将零散建言提炼为 **5至6个** 重点突出、边界清晰、直击痛点的核心诉求要点，按群众关注热度从高到低排序。
3. 充分发挥画像交叉分析优势：明确指出每一类诉求主要来自哪类群体（如服装电商创业意向人群、省外制造业返乡务工人群、观望/暂不返乡群体、农村宝妈/大龄群体等）。
4. 语言风格：严谨、犀利、可落地的市级政务公文体；政策建议要具体到部门抓手（如人社、经信、金融、教育、交通等协同举措、天门服装电商产业园/返乡创业贴息/社保监管/弹性妈妈岗等）。
5. 每条要点必须包含：
   - title：简明凝练的公文小标题（10–18字）
   - category：简短维度标签（4字以内，如「薪酬保障」「创业扶持」「产业岗位」「技能培训」「营商政务」「民生配套」）
   - targetGroup：重点反映群体画像（15–35字，基于画像标签准确概括）
   - mentionCount：基于下方有效建言中真实涉及该议题的严谨统计条数（整数，允许单条涉及多个议题）
   - sharePct：占本次有效建言总条数（${effectiveTexts.length}条）的百分比（保留1位小数）
   - summary：核心诉求归纳（90–140字，有层次地阐述具体痛点、差距与群众期待）
   - policyAdvice：部门落地建议（60–100字，给出可考核、可落地的具体政策动作）
   - typicalQuotes：从下方真实建言中严格摘选 2–3 条最具代表性的原话（仅提取留言正文，不要带上方的[意愿:...]画像标签，每条65字以内）
6. 严格只输出合法 JSON 对象，不要输出任何额外说明或 Markdown 之外的前后缀：
{
  "overallSummary": "140-200字的总体民意研判导语（公文风格，概括核心矛盾、分群体诉求差异与政策突破口）",
  "themes": [
    {
      "title": "...",
      "category": "...",
      "targetGroup": "...",
      "mentionCount": 0,
      "sharePct": 0.0,
      "summary": "...",
      "policyAdvice": "...",
      "typicalQuotes": ["...", "..."]
    }
  ]
}`;

    const userPrompt = `本次调研统计背景：
- 累计有效答卷：${analytics.totalResponses} 份（明确返乡意愿 ${analytics.returnWillingRate.toFixed(1)}%，意向就业 ${analytics.employmentIntentCount} 人，意向创业 ${analytics.entrepreneurshipIntentCount} 人，暂不确定 ${analytics.undecidedIntentCount} 人）
- 第28题原始填写总条数：${analytics.suggestions.length} 条
- 自动过滤「无/没有/暂无/非常满意」等无实质建议占位回复：${noise.length} 条
- 本次送审深度分析的实质性有效建言：${effectiveTexts.length} 条

以下是全部实质性有效建言原文（含受访者画像标签）：
${numberedFeed}`;

    const result = await generateText({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    const parsed = extractJsonObject(result.text);
    const rawThemes = Array.isArray(parsed?.themes) ? parsed.themes : [];
    if (rawThemes.length === 0) {
      throw new Error('大模型未能生成有效的归类要点，请重试');
    }

    const themes: SuggestionThemeItem[] = rawThemes.slice(0, 8).map((item: any) => {
      const mentionCount = Math.max(1, Math.round(Number(item?.mentionCount) || 1));
      const computedPct =
        Math.round((Math.min(mentionCount, effectiveTexts.length) / effectiveTexts.length) * 1000) /
        10;
      const sharePct =
        Number.isFinite(Number(item?.sharePct)) && Number(item?.sharePct) > 0
          ? Math.round(Number(item.sharePct) * 10) / 10
          : computedPct;
      const typicalQuotes = Array.isArray(item?.typicalQuotes)
        ? item.typicalQuotes
            .map((q: unknown) => String(q ?? '').trim())
            .filter(Boolean)
            .slice(0, 3)
        : [];
      const targetGroup = String(item?.targetGroup || '').trim();
      return {
        title: String(item?.title || '受访者核心诉求').trim(),
        category: String(item?.category || '综合建议').trim().slice(0, 8),
        ...(targetGroup ? { targetGroup } : {}),
        mentionCount,
        sharePct,
        summary: String(item?.summary || '').trim(),
        policyAdvice: String(item?.policyAdvice || '').trim(),
        typicalQuotes,
      };
    });

    const analysis: SuggestionAiAnalysis = {
      fingerprint: currentFingerprint,
      generatedAt: new Date().toISOString(),
      modelName,
      rawCount: analytics.suggestions.length,
      effectiveCount: effectiveTexts.length,
      filteredNoiseCount: noise.length,
      overallSummary: String(parsed?.overallSummary || '').trim(),
      themes,
    };

    writeCachedAnalysis(analysis);

    await writeAuditLog({
      adminId: admin.id,
      action: 'ANALYZE_SURVEY_SUGGESTIONS',
      details: {
        modelName,
        rawCount: analysis.rawCount,
        effectiveCount: analysis.effectiveCount,
        filteredNoiseCount: analysis.filteredNoiseCount,
        themeCount: themes.length,
      },
    });

    return NextResponse.json({
      analysis,
      fromCache: false,
      isStale: false,
    });
  } catch (err) {
    console.error('[POST /api/admin/survey/analyze-suggestions] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '大模型分析失败，请稍后重试' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { checkAiEndpointAccess } from '@/lib/security-guard';
import { writeAuditLog } from '@/lib/audit';
import {
  generateOrGetSuggestionAnalysis,
  getSuggestionAnalysisState,
} from '@/lib/survey-suggestions-ai-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET() {
  try {
    await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权访问';
    return NextResponse.json({ error: msg }, { status: msg.includes('未登录') ? 401 : 403 });
  }

  try {
    const state = await getSuggestionAnalysisState();
    return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } });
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

    const { analysis, fromCache } = await generateOrGetSuggestionAnalysis(force);

    if (!fromCache) {
      await writeAuditLog({
        adminId: admin.id,
        action: 'ANALYZE_SURVEY_SUGGESTIONS',
        details: {
          modelName: analysis.modelName,
          rawCount: analysis.rawCount,
          effectiveCount: analysis.effectiveCount,
          filteredNoiseCount: analysis.filteredNoiseCount,
          themeCount: analysis.themes.length,
        },
      });
    }

    return NextResponse.json({
      analysis,
      fromCache,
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

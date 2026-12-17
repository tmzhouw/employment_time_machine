import { NextRequest, NextResponse } from 'next/server';
import { isSurveyShareAuthenticated } from '@/lib/survey-share-auth';
import {
  generateOrGetSuggestionAnalysis,
  getSuggestionAnalysisState,
} from '@/lib/survey-suggestions-ai-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET() {
  const authed = await isSurveyShareAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: '未验证访问密码或会话已过期' }, { status: 401 });
  }

  try {
    const state = await getSuggestionAnalysisState();
    return NextResponse.json(state, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[GET /api/survey/share/analyze-suggestions] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '获取 AI 意见分析缓存失败' },
      { status: 500 }
    );
  }
}

export async function POST(_request: NextRequest) {
  const authed = await isSurveyShareAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: '未验证访问密码或会话已过期' }, { status: 401 });
  }

  try {
    // Share viewers can only trigger regeneration when cache is absent or stale (prevents quota abuse)
    const { analysis, fromCache } = await generateOrGetSuggestionAnalysis(false);
    return NextResponse.json({
      analysis,
      fromCache,
      isStale: false,
    });
  } catch (err) {
    console.error('[POST /api/survey/share/analyze-suggestions] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '大模型分析失败，请稍后重试' },
      { status: 500 }
    );
  }
}

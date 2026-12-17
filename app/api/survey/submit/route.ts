import { NextRequest, NextResponse } from 'next/server';
import {
  validateAndSanitizeSubmission,
  type SurveyAnswers,
  type SurveyOtherTexts,
} from '@/lib/survey-schema';
import { insertSurveyResponse } from '@/lib/survey-db';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: '提交数据格式不正确' }, { status: 400 });
    }

    const rawAnswers = (
      body.answers && typeof body.answers === 'object' ? body.answers : {}
    ) as SurveyAnswers;
    const rawOtherTexts = (
      body.otherTexts && typeof body.otherTexts === 'object' ? body.otherTexts : {}
    ) as SurveyOtherTexts;
    const durationSeconds = Number(body.durationSeconds);

    const validation = validateAndSanitizeSubmission(rawAnswers, rawOtherTexts);
    if (!validation.valid) {
      return NextResponse.json(
        {
          error: `还有 ${validation.missingQuestionIds.length} 道必答题未完成，请补充后再提交`,
          missingQuestionIds: validation.missingQuestionIds,
        },
        { status: 400 }
      );
    }

    const userAgent = request.headers.get('user-agent') || null;
    const inserted = await insertSurveyResponse({
      answers: validation.sanitizedAnswers,
      otherTexts: validation.sanitizedOtherTexts,
      durationSeconds: Number.isFinite(durationSeconds) && durationSeconds >= 0 ? durationSeconds : 0,
      userAgent,
    });

    return NextResponse.json(
      {
        id: inserted.id,
        receiptCode: inserted.receiptCode,
        submittedAt: inserted.submittedAt,
        durationSeconds: inserted.durationSeconds,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[POST /api/survey/submit] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '提交失败，请稍后重试' },
      { status: 500 }
    );
  }
}

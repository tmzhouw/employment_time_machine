import { NextRequest, NextResponse } from 'next/server';
import { getGraduateCallerSession } from '@/lib/graduate-auth';
import { lockSpecificGraduate } from '@/lib/graduate-db';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const session = await getGraduateCallerSession();
  if (!session) {
    return NextResponse.json({ error: '请先登录坐席工作台' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    const idCard = typeof body?.idCard === 'string' ? body.idCard.trim() : '';
    if (!idCard) {
      return NextResponse.json({ error: '缺少学生身份证号参数' }, { status: 400 });
    }

    const record = await lockSpecificGraduate(idCard, session.callerName);
    if (!record) {
      return NextResponse.json({ error: '未在毕业生名单中找到该同学' }, { status: 404 });
    }

    return NextResponse.json({ record }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[POST /api/graduate/caller/select] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '调取学生档案失败' },
      { status: 500 }
    );
  }
}

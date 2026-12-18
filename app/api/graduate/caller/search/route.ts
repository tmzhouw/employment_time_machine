import { NextRequest, NextResponse } from 'next/server';
import { getGraduateCallerSession } from '@/lib/graduate-auth';
import { searchGraduates } from '@/lib/graduate-db';
import type { CallStatus } from '@/lib/graduate-schema';

export const dynamic = 'force-dynamic';

const ALLOWED_STATUSES = new Set([
  'ALL',
  'PENDING',
  'RETRY',
  'COMPLETED',
  'UNREACHABLE',
  'EMPLOYED',
  'UNEMPLOYED',
  'DIFFICULTY',
  'TIANMEN_UNEMPLOYED',
]);

export async function GET(request: NextRequest) {
  const session = await getGraduateCallerSession();
  if (!session) {
    return NextResponse.json({ error: '请先登录坐席工作台' }, { status: 401 });
  }

  try {
    const sp = request.nextUrl.searchParams;
    const q = sp.get('q') || '';
    const statusRaw = sp.get('status') || 'ALL';
    const status = (ALLOWED_STATUSES.has(statusRaw) ? statusRaw : 'ALL') as
      | CallStatus
      | 'ALL'
      | 'EMPLOYED'
      | 'UNEMPLOYED'
      | 'DIFFICULTY'
      | 'TIANMEN_UNEMPLOYED';
    const limit = Math.min(80, Math.max(1, Number(sp.get('limit') || 30)));

    const items = await searchGraduates({ q, status, limit });
    return NextResponse.json({ items }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[GET /api/graduate/caller/search] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '检索毕业生名单失败' },
      { status: 500 }
    );
  }
}

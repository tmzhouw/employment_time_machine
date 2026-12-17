import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import { getSurveySyncStatus, syncRemoteSurveyData } from '@/lib/survey-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function hasValidSyncSecret(request: NextRequest): boolean {
  const secret = process.env.SURVEY_SYNC_SECRET?.trim();
  if (!secret) return false;
  const authHeader = request.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = request.headers.get('x-sync-secret')?.trim() || bearer;
  if (!headerToken) return false;
  const a = Buffer.from(headerToken);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function GET() {
  try {
    await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权访问';
    return NextResponse.json({ error: msg }, { status: msg.includes('未登录') ? 401 : 403 });
  }

  return NextResponse.json(
    { syncStatus: getSurveySyncStatus() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: NextRequest) {
  let adminId: string | null = null;
  const isCronAuthorized = hasValidSyncSecret(request);

  if (!isCronAuthorized) {
    try {
      const admin = await requireSuperAdmin();
      adminId = admin.id;
    } catch (err) {
      const msg = (err as Error).message || '无权操作';
      return NextResponse.json({ error: msg }, { status: msg.includes('未登录') ? 401 : 403 });
    }
  }

  try {
    const status = await syncRemoteSurveyData(isCronAuthorized ? 'cron-webhook' : 'admin-manual');

    if (adminId) {
      await writeAuditLog({
        adminId,
        action: 'SYNC_REMOTE_SURVEY',
        details: {
          sourceOrigin: status.sourceOrigin,
          lastStatus: status.lastStatus,
          remoteTotal: status.remoteTotal,
          addedCount: status.addedCount,
          totalCount: status.totalCount,
          lastError: status.lastError,
        },
      });
    }

    if (status.lastStatus === 'error') {
      return NextResponse.json(
        { error: status.lastError || '同步原站数据失败', syncStatus: status },
        { status: 502 }
      );
    }

    return NextResponse.json({ syncStatus: status });
  } catch (err) {
    console.error('[POST /api/admin/survey/sync] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '同步失败' },
      { status: 500 }
    );
  }
}

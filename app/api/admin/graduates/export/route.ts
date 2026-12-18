import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { listAllGraduates } from '@/lib/graduate-db';
import {
  buildBackfilledGraduateWorkbook,
  buildUnemployedTalentPoolWorkbook,
  buildUnreachableVerifyWorkbook,
} from '@/lib/graduate-excel';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  try {
    await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权访问';
    const status = msg.includes('未登录') ? 401 : 403;
    return NextResponse.json({ error: msg }, { status });
  }

  try {
    const sp = request.nextUrl.searchParams;
    const type = sp.get('type') || 'backfill';
    const dFormat = sp.get('dFormat') === 'coded' ? 'coded' : 'text';
    const fMode = sp.get('fMode') === 'single' ? 'primary_single' : 'multi';
    const unreachableDRaw = sp.get('unreachableD') || '';
    const unreachableD =
      unreachableDRaw === '未就业' || unreachableDRaw === '联系不上' ? unreachableDRaw : '';
    const includeOptional = sp.get('includeOptional') !== '0';

    const { records } = await listAllGraduates();
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    if (type === 'unreachable_only' || type === 'unreachable_with_retry') {
      const scope = type === 'unreachable_only' ? 'unreachable_only' : 'all_hard_to_reach';
      const { buffer, count } = buildUnreachableVerifyWorkbook(records, scope);
      const fname =
        scope === 'unreachable_only'
          ? `2026届高校毕业生_异常号码失联乡镇核查表_${today}.xlsx`
          : `2026届高校毕业生_全部难联人员乡镇核查表_${today}.xlsx`;
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="graduates_unreachable_verify_${today}.xlsx"; filename*=UTF-8''${encodeURIComponent(fname)}`,
          'X-Export-Count': String(count),
          'Cache-Control': 'no-store',
        },
      });
    }

    if (type === 'talent_all' || type === 'talent_tianmen') {
      const scope = type === 'talent_tianmen' ? 'tianmen_unemployed' : 'all_unemployed';
      const buf = buildUnemployedTalentPoolWorkbook(records, scope);
      const fname =
        scope === 'tianmen_unemployed'
          ? `2026届天门意向未就业重点帮扶台账_${today}.xlsx`
          : `2026届全部未就业重点帮扶台账_${today}.xlsx`;
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          'Content-Type':
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="graduates_talent_${today}.xlsx"; filename*=UTF-8''${encodeURIComponent(fname)}`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const { buffer, usedLosslessTemplate, filledRows } = buildBackfilledGraduateWorkbook(records, {
      employmentStatusFormat: dFormat,
      serviceExportMode: fMode,
      unreachableDValue: unreachableD,
      includeOptionalColumns: includeOptional,
    });
    const fname = `2026年高校毕业生_回访已回填_${today}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="graduates_backfilled_${today}.xlsx"; filename*=UTF-8''${encodeURIComponent(fname)}`,
        'X-Lossless-Template': usedLosslessTemplate ? '1' : '0',
        'X-Filled-Rows': String(filledRows),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[GET /api/admin/graduates/export] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '导出 Excel 文件失败' },
      { status: 500 }
    );
  }
}

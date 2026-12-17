import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { requireSuperAdmin } from '@/lib/auth';
import { listAllSurveyResponses } from '@/lib/survey-db';
import { buildCanonicalExportRows, SURVEY_QUESTIONS } from '@/lib/survey-schema';
import { writeAuditLog } from '@/lib/audit';

export const dynamic = 'force-dynamic';

function getDateStamp(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(new Date())
    .replace(/-/g, '');
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val == null ? '' : String(val);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ format: string }> }
) {
  let admin;
  try {
    admin = await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权导出';
    const status = msg.includes('未登录') ? 401 : 403;
    return NextResponse.json({ error: msg }, { status });
  }

  try {
    const { format } = await context.params;
    const normalized = String(format || '').toLowerCase();
    if (normalized !== 'excel' && normalized !== 'xlsx' && normalized !== 'csv') {
      return NextResponse.json({ error: '不支持的导出格式' }, { status: 400 });
    }

    const { records } = await listAllSurveyResponses();
    const rows = buildCanonicalExportRows(records);
    const headers = [
      '序号',
      '回执编号',
      '提交时间',
      '填写耗时(秒)',
      ...SURVEY_QUESTIONS.map((q) => `Q${q.number}.${q.title}`),
    ];
    const dateStamp = getDateStamp();

    await writeAuditLog({
      adminId: admin.id,
      action: 'EXPORT_SURVEY_RESPONSES',
      details: {
        format: normalized,
        rowCount: records.length,
      },
    });

    if (normalized === 'csv') {
      const lines: string[] = [headers.map(escapeCsvCell).join(',')];
      for (const row of rows) {
        lines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
      }
      const csvContent = `\uFEFF${lines.join('\r\n')}`;
      const filename = `2026天门返乡就业创业调查问卷明细_${dateStamp}.csv`;

      return new NextResponse(csvContent, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="survey_export_${dateStamp}.csv"; filename*=UTF-8''${encodeURIComponent(filename)}`,
          'Cache-Control': 'no-store',
        },
      });
    }

    // Excel (.xlsx)
    const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
    ws['!cols'] = [
      { wch: 8 },
      { wch: 20 },
      { wch: 22 },
      { wch: 14 },
      ...SURVEY_QUESTIONS.map((q) => ({ wch: q.type === 'textarea' ? 42 : 28 })),
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '答卷明细');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const filename = `2026天门返乡就业创业调查问卷明细_${dateStamp}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="survey_export_${dateStamp}.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[GET /api/admin/survey/export/[format]] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '导出失败' },
      { status: 500 }
    );
  }
}

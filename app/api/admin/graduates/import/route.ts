import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { applyTownshipPhoneCorrections, importGraduatesBatch } from '@/lib/graduate-db';
import {
  parseGraduateExcelBuffer,
  parseTownshipCorrectionExcelBuffer,
} from '@/lib/graduate-excel';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权访问';
    const status = msg.includes('未登录') ? 401 : 403;
    return NextResponse.json({ error: msg }, { status });
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: '请上传就业局毕业生名单或乡镇核查校正表 (.xlsx) 文件' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buf = Buffer.from(arrayBuffer);
    if (buf.length === 0) {
      return NextResponse.json({ error: '上传文件为空' }, { status: 400 });
    }

    // 1. 自动识别是否为「乡镇核查回传的新号码校正表」
    const correctionCheck = parseTownshipCorrectionExcelBuffer(buf);
    if (correctionCheck.isCorrectionSheet) {
      if (correctionCheck.rows.length === 0) {
        return NextResponse.json(
          { error: '已识别为乡镇核查表，但未检测到任何填写了「新联系电话」或「情况说明」的行' },
          { status: 400 }
        );
      }
      const res = await applyTownshipPhoneCorrections(correctionCheck.rows);
      return NextResponse.json({
        ok: true,
        importMode: 'phone_correction',
        parsedCount: correctionCheck.rows.length,
        ...res,
      });
    }

    // 2. 否则按就业局标准花名册批量导入/追加
    const parsedRows = parseGraduateExcelBuffer(buf);
    if (parsedRows.length === 0) {
      return NextResponse.json(
        { error: '未在 Excel 中识别到有效的毕业生记录（需包含身份证号码与姓名列）' },
        { status: 400 }
      );
    }

    const result = await importGraduatesBatch(parsedRows);
    return NextResponse.json({
      ok: true,
      importMode: 'roster_import',
      parsedCount: parsedRows.length,
      ...result,
    });
  } catch (err) {
    console.error('[POST /api/admin/graduates/import] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '导入毕业生数据失败' },
      { status: 500 }
    );
  }
}

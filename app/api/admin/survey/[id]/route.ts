import { NextRequest, NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/auth';
import { deleteSurveyResponseById } from '@/lib/survey-db';
import { writeAuditLog } from '@/lib/audit';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  let admin;
  try {
    admin = await requireSuperAdmin();
  } catch (err) {
    const msg = (err as Error).message || '无权操作';
    const status = msg.includes('未登录') ? 401 : 403;
    return NextResponse.json({ error: msg }, { status });
  }

  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: '无效的答卷编号' }, { status: 400 });
    }

    const result = await deleteSurveyResponseById(id);
    if (!result.deleted) {
      return NextResponse.json({ error: '未找到该答卷记录' }, { status: 404 });
    }

    await writeAuditLog({
      adminId: admin.id,
      action: 'DELETE_SURVEY_RESPONSE',
      details: {
        responseId: id,
        receiptCode: result.receiptCode || null,
        storageMode: result.storageMode,
      },
    });

    return NextResponse.json({ success: true, id, receiptCode: result.receiptCode });
  } catch (err) {
    console.error('[DELETE /api/admin/survey/[id]] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '删除答卷失败' },
      { status: 500 }
    );
  }
}

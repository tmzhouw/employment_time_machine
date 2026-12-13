import { NextRequest, NextResponse } from 'next/server';
import { authenticateMpRequest, clearUserOpenId } from '@/lib/miniprogram-auth';
import { removeUserSession } from '@/lib/security-guard';
import { writeAuditLog } from '@/lib/audit';

export async function POST(request: NextRequest) {
    const session = await authenticateMpRequest(request);
    if (!session?.user) {
        return NextResponse.json({ ok: true });
    }

    const body = await request.json().catch(() => ({}));
    const shouldUnbindWeChat = body?.unbindWeChat === true;

    if (shouldUnbindWeChat) {
        await clearUserOpenId(session.user.id);
        await writeAuditLog({
            adminId: session.user.id,
            action: 'UNBIND_WECHAT',
            targetUserId: session.user.id,
            targetCompanyId: session.user.companyId || null,
            details: { selfUnbind: true, username: session.user.username },
        });
    }

    await removeUserSession(session.user.id, session.sid);
    return NextResponse.json({ ok: true, unbound: shouldUnbindWeChat });
}

import { NextRequest, NextResponse } from 'next/server';
import { requireMpUser } from '@/lib/mp-guard';
import {
    isWeChatMpConfigured,
    exchangeWeChatCode,
    findAuthUserByUsername,
    bindOpenIdToUser,
} from '@/lib/miniprogram-auth';
import { writeAuditLog } from '@/lib/audit';

/**
 * GET /api/mp/auth/bind
 * 查询当前登录账号在数据库中的真实微信免密绑定状态
 */
export async function GET(request: NextRequest) {
    const auth = await requireMpUser(request);
    if (!auth.ok) return auth.response;

    const wechatConfigured = isWeChatMpConfigured();
    try {
        const userRow = await findAuthUserByUsername(auth.user.username);
        const wechatBound = Boolean(userRow && userRow.id === auth.user.id && userRow.wx_openid);
        return NextResponse.json(
            { wechatConfigured, wechatBound },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    } catch {
        return NextResponse.json(
            { wechatConfigured, wechatBound: false },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    }
}

/**
 * POST /api/mp/auth/bind
 * 已登录用户在「账号与安全」页主动绑定当前微信号以启用免密登录
 */
export async function POST(request: NextRequest) {
    const auth = await requireMpUser(request);
    if (!auth.ok) return auth.response;

    if (!isWeChatMpConfigured()) {
        return NextResponse.json(
            { error: '服务端尚未配置正式小程序密钥，完成小程序配置后即可开启微信免密绑定' },
            { status: 400 }
        );
    }

    const body = await request.json().catch(() => ({}));
    const wxCode = typeof body?.wxCode === 'string' ? body.wxCode.trim() : '';
    if (!wxCode) {
        return NextResponse.json({ error: '未获取到微信登录凭证，请重试' }, { status: 400 });
    }

    try {
        const userRow = await findAuthUserByUsername(auth.user.username);
        if (!userRow || userRow.id !== auth.user.id) {
            return NextResponse.json({ error: '账号信息异常，请重新登录' }, { status: 401 });
        }
        if (!userRow.is_active) {
            return NextResponse.json({ error: '当前账号已被停用' }, { status: 403 });
        }

        const { openid } = await exchangeWeChatCode(wxCode);
        const wasUnbound = userRow.wx_openid !== openid;
        const bindRes = await bindOpenIdToUser(userRow, openid);

        if (!bindRes.bound) {
            return NextResponse.json(
                { error: bindRes.error || '微信绑定失败，请稍后重试' },
                { status: 409 }
            );
        }

        if (wasUnbound) {
            await writeAuditLog({
                adminId: userRow.id,
                action: 'BIND_WECHAT',
                targetCompanyId: userRow.company_id || null,
                targetUserId: userRow.id,
                details: {
                    channel: 'account_page',
                    username: userRow.username,
                    role: userRow.role,
                },
            });
        }

        return NextResponse.json({ ok: true, wechatBound: true });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '微信身份核验失败，请稍后重试' },
            { status: 500 }
        );
    }
}

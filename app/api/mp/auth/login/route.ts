import { NextRequest, NextResponse } from 'next/server';
import { verifyPasswordAsync } from '@/lib/bcrypt-worker';
import {
    isWeChatMpConfigured,
    exchangeWeChatCode,
    exchangeWeChatPhoneCode,
    findAuthUserByOpenId,
    findAuthUserByUsername,
    findEnterpriseUserByPhone,
    bindOpenIdToUser,
    buildSessionUserFromRow,
    formatMpClientUser,
    getCompanyNameById,
    issueMpBearerSession,
    touchUserLastLogin,
} from '@/lib/miniprogram-auth';
import {
    checkLoginRateLimit,
    recordLoginFailure,
    clearLoginFailures,
} from '@/lib/login-rate-limit';
import { writeAuditLog } from '@/lib/audit';

function extractClientIp(req: NextRequest): string {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0].trim();
    return req.headers.get('x-real-ip') || 'unknown';
}

export async function GET() {
    return NextResponse.json({
        appName: '天门用工监测',
        wechatConfigured: isWeChatMpConfigured(),
    });
}

export async function POST(request: NextRequest) {
    try {
        const body = await request.json().catch(() => ({}));
        const mode = String(body?.mode || 'password');
        const wxCode = typeof body?.wxCode === 'string' ? body.wxCode.trim() : '';

        // 1. 微信静默免登（已绑定过微信号的领导或企业 HR 打开即进）
        if (mode === 'wechat_silent') {
            if (!isWeChatMpConfigured() || !wxCode) {
                return NextResponse.json({
                    authenticated: false,
                    needBind: true,
                    wechatConfigured: isWeChatMpConfigured(),
                });
            }

            let openid = '';
            try {
                const wx = await exchangeWeChatCode(wxCode);
                openid = wx.openid;
            } catch {
                return NextResponse.json({
                    authenticated: false,
                    needBind: true,
                    wechatConfigured: true,
                });
            }

            const userRow = await findAuthUserByOpenId(openid);
            if (!userRow) {
                return NextResponse.json({
                    authenticated: false,
                    needBind: true,
                    wechatConfigured: true,
                });
            }
            if (!userRow.is_active) {
                return NextResponse.json(
                    { error: '该账号已被停用，请联系辖区就业服务机构或市级管理员' },
                    { status: 403 }
                );
            }

            const sessionUser = buildSessionUserFromRow(userRow);
            const [issued, companyName] = await Promise.all([
                issueMpBearerSession(sessionUser),
                getCompanyNameById(userRow.company_id),
                touchUserLastLogin(userRow.id),
            ]);

            return NextResponse.json({
                authenticated: true,
                token: issued.token,
                expires: issued.expires,
                user: formatMpClientUser(sessionUser, companyName),
            });
        }

        // 2. 企业 HR 微信手机号快速验证一键免密登录
        if (mode === 'wechat_phone') {
            const phoneCode = typeof body?.phoneCode === 'string' ? body.phoneCode.trim() : '';
            if (!phoneCode) {
                return NextResponse.json({ error: '未获取到微信手机号授权凭证' }, { status: 400 });
            }

            const phone = await exchangeWeChatPhoneCode(phoneCode);
            const userRow = await findEnterpriseUserByPhone(phone);
            if (!userRow) {
                return NextResponse.json(
                    {
                        error: `手机号 ${phone} 尚未在重点企业名录库登记，请使用企业分配的账号密码登录或联系辖区专干核对联系人手机号`,
                    },
                    { status: 404 }
                );
            }
            if (!userRow.is_active) {
                return NextResponse.json(
                    { error: '该企业账号已被停用，请联系主管单位核实' },
                    { status: 403 }
                );
            }

            if (wxCode && isWeChatMpConfigured()) {
                try {
                    const { openid } = await exchangeWeChatCode(wxCode);
                    const wasUnbound = userRow.wx_openid !== openid;
                    const bindRes = await bindOpenIdToUser(userRow, openid);
                    if (bindRes.bound && wasUnbound) {
                        await writeAuditLog({
                            adminId: userRow.id,
                            action: 'BIND_WECHAT',
                            targetCompanyId: userRow.company_id,
                            targetUserId: userRow.id,
                            details: { channel: 'wechat_phone', phone },
                        });
                    }
                } catch {
                    // Non-fatal: phone ownership already verified by WeChat
                }
            }

            const sessionUser = buildSessionUserFromRow(userRow);
            const [issued, companyName] = await Promise.all([
                issueMpBearerSession(sessionUser),
                getCompanyNameById(userRow.company_id),
                touchUserLastLogin(userRow.id),
            ]);

            return NextResponse.json({
                authenticated: true,
                token: issued.token,
                expires: issued.expires,
                user: formatMpClientUser(sessionUser, companyName),
            });
        }

        // 3. 账号密码登录（支持政务领导首次登录绑定微信 + 企业兜底登录 + 本地无 AppID 联调）
        if (mode === 'password') {
            const username = typeof body?.username === 'string' ? body.username.trim() : '';
            const password = typeof body?.password === 'string' ? body.password : '';
            const bindWeChat = body?.bindWeChat !== false;

            if (!username || !password) {
                return NextResponse.json({ error: '请输入登录账号和密码' }, { status: 400 });
            }

            const clientIp = extractClientIp(request);
            const rateCheck = checkLoginRateLimit(username, clientIp);
            if (rateCheck.blocked) {
                return NextResponse.json(
                    { error: rateCheck.message || '登录尝试过于频繁，请稍后再试' },
                    { status: 429 }
                );
            }

            const userRow = await findAuthUserByUsername(username);
            if (!userRow) {
                const fail = recordLoginFailure(username, clientIp);
                return NextResponse.json(
                    {
                        error: fail.locked
                            ? '连续输错密码 5 次，该账号已临时锁定 10 分钟'
                            : fail.remainingAttempts <= 2
                              ? `账号或密码错误，剩余可尝试 ${fail.remainingAttempts} 次`
                              : '账号或密码错误，请核对后重试',
                    },
                    { status: 401 }
                );
            }

            if (!userRow.is_active) {
                return NextResponse.json(
                    { error: '该账号已被停用，请联系相关主管单位' },
                    { status: 403 }
                );
            }

            const matched = await verifyPasswordAsync(password, userRow.password_hash);
            if (!matched) {
                const fail = recordLoginFailure(username, clientIp);
                return NextResponse.json(
                    {
                        error: fail.locked
                            ? '连续输错密码 5 次，该账号已临时锁定 10 分钟'
                            : fail.remainingAttempts <= 2
                              ? `账号或密码错误，剩余可尝试 ${fail.remainingAttempts} 次`
                              : '账号或密码错误，请核对后重试',
                    },
                    { status: 401 }
                );
            }

            clearLoginFailures(username, clientIp);

            let wechatBound = Boolean(userRow.wx_openid);
            if (bindWeChat && wxCode && isWeChatMpConfigured()) {
                try {
                    const { openid } = await exchangeWeChatCode(wxCode);
                    const wasUnbound = userRow.wx_openid !== openid;
                    const bindRes = await bindOpenIdToUser(userRow, openid);
                    if (bindRes.error) {
                        return NextResponse.json({ error: bindRes.error }, { status: 403 });
                    }
                    wechatBound = bindRes.bound;
                    if (bindRes.bound && wasUnbound) {
                        await writeAuditLog({
                            adminId: userRow.id,
                            action: 'BIND_WECHAT',
                            targetCompanyId: userRow.company_id,
                            targetUserId: userRow.id,
                            details: {
                                channel: 'password_bind',
                                username: userRow.username,
                                role: userRow.role,
                            },
                        });
                    }
                } catch {
                    // Ignore wxCode exchange errors during local DevTools testing with touristappid
                }
            }

            const sessionUser = buildSessionUserFromRow(userRow);
            const [issued, companyName] = await Promise.all([
                issueMpBearerSession(sessionUser),
                getCompanyNameById(userRow.company_id),
                touchUserLastLogin(userRow.id),
            ]);

            return NextResponse.json({
                authenticated: true,
                wechatBound,
                token: issued.token,
                expires: issued.expires,
                user: formatMpClientUser(sessionUser, companyName),
            });
        }

        return NextResponse.json({ error: '不支持的登录模式' }, { status: 400 });
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '登录服务异常，请稍后重试' },
            { status: 500 }
        );
    }
}

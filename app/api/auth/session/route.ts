import { NextResponse } from 'next/server';
import { getSession, ROLE_LABELS } from '@/lib/auth';

export async function GET() {
    const session = await getSession();
    if (!session?.user) {
        return NextResponse.json({ authenticated: false, user: null }, { status: 200 });
    }

    return NextResponse.json({
        authenticated: true,
        user: {
            id: session.user.id,
            username: session.user.username,
            role: session.user.role,
            roleLabel: ROLE_LABELS[session.user.role] || session.user.role,
            town: session.user.town ?? null,
            company_id: session.user.company_id ?? null,
        },
    });
}

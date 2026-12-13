import { NextResponse } from 'next/server';

const GONE_BODY = {
    error: '小程序已升级为纯原生架构，不再使用 WebView 免登票据',
};

export async function GET() {
    return NextResponse.json(GONE_BODY, { status: 410 });
}

export async function POST() {
    return NextResponse.json(GONE_BODY, { status: 410 });
}

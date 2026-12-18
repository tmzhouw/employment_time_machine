import { NextResponse } from 'next/server';
import { clearGraduateCallerCookie } from '@/lib/graduate-auth';

export async function POST() {
  await clearGraduateCallerCookie();
  return NextResponse.json({ ok: true });
}

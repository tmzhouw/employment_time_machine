import { NextResponse } from 'next/server';
import { clearGraduateViewCookie } from '@/lib/graduate-auth';

export async function POST() {
  await clearGraduateViewCookie();
  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { clearSurveyShareCookie } from '@/lib/survey-share-auth';

export async function POST() {
  await clearSurveyShareCookie();
  return NextResponse.json({ success: true });
}

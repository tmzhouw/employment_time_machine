import { NextRequest, NextResponse } from 'next/server';
import { getGraduateCallerSession } from '@/lib/graduate-auth';
import { listAllGraduates, submitGraduateFollowup } from '@/lib/graduate-db';
import {
  computeGraduateAnalytics,
  getDestinationOption,
  parseServiceContents,
  requiresJobSuccessDate,
  serializeServiceContents,
  type CallOutcome,
  type CallStatus,
} from '@/lib/graduate-schema';

export const dynamic = 'force-dynamic';

const VALID_OUTCOMES = new Set<CallOutcome>([
  'CONNECTED_SELF',
  'CONNECTED_FAMILY',
  'NO_ANSWER',
  'BUSY',
  'POWER_OFF',
  'WRONG_NUMBER',
  'REFUSED',
]);

export async function POST(request: NextRequest) {
  const session = await getGraduateCallerSession();
  if (!session) {
    return NextResponse.json({ error: '坐席登录状态已失效，请重新输入口令' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
    }

    const idCard = typeof body.idCard === 'string' ? body.idCard.trim().toUpperCase() : '';
    if (!idCard) {
      return NextResponse.json({ error: '缺少学生身份证号' }, { status: 400 });
    }

    const callOutcome = String(body.callOutcome || '') as CallOutcome;
    if (!VALID_OUTCOMES.has(callOutcome)) {
      return NextResponse.json({ error: '请选择本次电话接通结果' }, { status: 400 });
    }

    let callStatus: CallStatus = 'COMPLETED';
    if (callOutcome === 'NO_ANSWER' || callOutcome === 'BUSY' || callOutcome === 'POWER_OFF') {
      callStatus = 'RETRY';
    } else if (callOutcome === 'WRONG_NUMBER' || callOutcome === 'REFUSED') {
      callStatus = 'UNREACHABLE';
    } else {
      callStatus = 'COMPLETED';
    }

    const employmentDestination = String(body.employmentDestination || '').trim();
    const rawServiceList = Array.isArray(body.serviceContents) ? body.serviceContents : null;
    const rawServiceStr = typeof body.serviceContent === 'string' ? body.serviceContent : '';
    const parsedServices = parseServiceContents(rawServiceStr, rawServiceList);
    const serviceContent = serializeServiceContents(parsedServices);
    const jobSuccessDate = String(body.jobSuccessDate || '').trim();
    const employmentProvince = String(body.employmentProvince || '').trim();
    const employmentCity = String(body.employmentCity || '').trim();
    const jobIntentionCity = String(body.jobIntentionCity || '').trim();
    const jobIntentionDistrict = String(body.jobIntentionDistrict || '').trim();

    if (callStatus === 'COMPLETED') {
      const destOpt = getDestinationOption(employmentDestination);
      if (!destOpt || destOpt.group === 'UNREACHABLE') {
        return NextResponse.json({ error: '请选择该生当前的就业去向（E列必填）' }, { status: 400 });
      }
      if (parsedServices.length === 0) {
        return NextResponse.json({ error: '请至少勾选 1 项本次提供的服务内容（F列必填）' }, { status: 400 });
      }
      if (requiresJobSuccessDate(employmentDestination)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(jobSuccessDate)) {
          return NextResponse.json(
            { error: '常规就业（011-023）需填写求职成功日期（Q列必填，如 2026-07-01）' },
            { status: 400 }
          );
        }
      }
      if (destOpt.countsAsEmployed && destOpt.group === 'EMPLOYED_WORK') {
        if (!employmentProvince || !employmentCity) {
          return NextResponse.json(
            { error: '已就业同学请填写就业城市（J列省 / K列市）' },
            { status: 400 }
          );
        }
      }
      if (destOpt.group === 'UNEMPLOYED' && employmentDestination === '043-正在求职') {
        if (!jobIntentionCity) {
          return NextResponse.json(
            { error: '正在求职的同学请填写求职意向地区（H列市）' },
            { status: 400 }
          );
        }
      }
    }

    const updated = await submitGraduateFollowup({
      idCard,
      callerName: session.callerName,
      callOutcome,
      callStatus,
      employmentDestination,
      serviceContent,
      jobIntentionCity,
      jobIntentionDistrict,
      employmentProvince,
      employmentCity,
      jobSuccessDate,
      jobIntention: typeof body.jobIntention === 'string' ? body.jobIntention : '',
      expectedSalary: typeof body.expectedSalary === 'string' ? body.expectedSalary : '',
      recommendationCount:
        body.recommendationCount !== undefined && body.recommendationCount !== null && body.recommendationCount !== ''
          ? Number(body.recommendationCount)
          : null,
      recommendationResult:
        typeof body.recommendationResult === 'string' ? body.recommendationResult : '',
      contactInfo: typeof body.contactInfo === 'string' ? body.contactInfo : '',
      remarks: typeof body.remarks === 'string' ? body.remarks : '',
      followupMeta:
        body.followupMeta && typeof body.followupMeta === 'object'
          ? { ...body.followupMeta, serviceContents: parsedServices }
          : { serviceContents: parsedServices },
    });

    const { records } = await listAllGraduates();
    const analytics = computeGraduateAnalytics(records);
    const myStat = analytics.callerStats.find((c) => c.callerName === session.callerName);

    return NextResponse.json(
      {
        record: updated,
        summary: {
          totalRoster: analytics.totalRoster,
          pendingCount: analytics.pendingCount,
          retryCount: analytics.retryCount,
          completedCount: analytics.completedCount,
          unreachableCount: analytics.unreachableCount,
          settledCount: analytics.settledCount,
          completionRate: analytics.completionRate,
          difficultyTotal: analytics.difficultyTotal,
          difficultyCompleted: analytics.difficultyCompleted,
          difficultyRemaining: Math.max(
            0,
            analytics.difficultyTotal - analytics.difficultyCompleted - analytics.difficultyUnreachable
          ),
          myTodayCount: myStat?.todayCount ?? 0,
          myTotalHandled: myStat?.totalHandled ?? 0,
          myCompleted: myStat?.completed ?? 0,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[POST /api/graduate/caller/submit] Error:', err);
    return NextResponse.json(
      { error: (err as Error).message || '保存回访结果失败' },
      { status: 500 }
    );
  }
}

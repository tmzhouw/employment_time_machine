import { NextRequest, NextResponse } from 'next/server';
import { requireMpGovUser } from '@/lib/mp-guard';
import { getPeriodReportBundle } from '@/lib/report-engine';
import { getStoredReportConclusion } from '@/lib/report-conclusion-store';
import { getRawMonitoringRows } from '@/lib/data';
import { buildMpReportPayload } from '@/lib/mp-report-text';

export async function GET(request: NextRequest) {
    const auth = await requireMpGovUser(request);
    if (!auth.ok) return auth.response;

    try {
        const requestedYear = request.nextUrl.searchParams.get('year')?.trim() || undefined;
        const requestedPeriod = request.nextUrl.searchParams.get('period')?.trim() || undefined;

        const bundle = await getPeriodReportBundle(requestedYear, requestedPeriod);
        if (!bundle) {
            return NextResponse.json(
                { error: '暂无可用监测数据生成报告' },
                { status: 404 }
            );
        }

        const periodKey = `${bundle.periodInfo.year}_${bundle.periodInfo.period}`;
        const [storedConclusion, rawRows] = await Promise.all([
            getStoredReportConclusion(periodKey),
            getRawMonitoringRows(),
        ]);

        // 统计当期期末快照的各行业、各乡镇急缺人数，补齐 industryBars.shortageRate 与 townBars.shortage
        const endMonthPrefix = `${bundle.periodInfo.year}-${String(
            bundle.periodInfo.endMonthNum
        ).padStart(2, '0')}`;

        const industryShortageMap = new Map<string, number>();
        const rawTownShortageMap = new Map<string, number>();

        for (const r of rawRows) {
            if (!String(r.report_month || '').startsWith(endMonthPrefix)) continue;
            const comp = (Array.isArray(r.companies) ? r.companies[0] : r.companies) || {};
            const ind = comp.industry || '其他';
            const town = comp.town || '其他';
            const sh = Number(r.shortage_total) || 0;
            industryShortageMap.set(ind, (industryShortageMap.get(ind) || 0) + sh);
            rawTownShortageMap.set(town, (rawTownShortageMap.get(town) || 0) + sh);
        }

        // 对齐 townData 中的前 10 乡镇与“其他乡镇”汇总口径
        const listedTownNames = new Set(
            bundle.townData.filter((t) => t.name !== '其他乡镇').map((t) => t.name)
        );
        const townShortageMap = new Map<string, number>();
        let otherTownShortage = 0;

        rawTownShortageMap.forEach((sh, townName) => {
            if (listedTownNames.has(townName)) {
                townShortageMap.set(townName, sh);
            } else {
                otherTownShortage += sh;
            }
        });
        if (bundle.townData.some((t) => t.name === '其他乡镇')) {
            townShortageMap.set('其他乡镇', otherTownShortage);
        }

        const payload = buildMpReportPayload({
            bundle,
            storedConclusion,
            industryShortageMap,
            townShortageMap,
        });

        return NextResponse.json(payload);
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '获取公文监测报告失败，请稍后重试' },
            { status: 500 }
        );
    }
}

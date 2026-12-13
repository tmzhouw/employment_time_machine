import { NextRequest, NextResponse } from 'next/server';
import {
    requireMpGovUser,
    assertTownScope,
    resolveEffectiveTown,
    buildWeakEtag,
    isIfNoneMatchHit,
    createNotModifiedResponse,
    jsonWithEtag,
} from '@/lib/mp-guard';
import { isAdminRole } from '@/lib/session-utils';
import { getPeriodReportBundle } from '@/lib/report-engine';
import { getStoredReportConclusion } from '@/lib/report-conclusion-store';
import { getRawMonitoringRows, getDataVersion } from '@/lib/data';
import { buildMpReportPayload } from '@/lib/mp-report-text';

interface ReportShortageMaps {
    industryShortageMap: Map<string, number>;
    rawTownShortageMap: Map<string, number>;
}

interface ReportShortageCache {
    version: string;
    byMonthPrefix: Map<string, ReportShortageMaps>;
}

declare global {
    // eslint-disable-next-line no-var
    var __etmMpReportShortageCache: ReportShortageCache | undefined;
}

function getReportShortageCache(version: string): Map<string, ReportShortageMaps> {
    if (
        !globalThis.__etmMpReportShortageCache ||
        globalThis.__etmMpReportShortageCache.version !== version
    ) {
        globalThis.__etmMpReportShortageCache = {
            version,
            byMonthPrefix: new Map(),
        };
    }
    return globalThis.__etmMpReportShortageCache.byMonthPrefix;
}

export async function GET(request: NextRequest) {
    const auth = await requireMpGovUser(request);
    if (!auth.ok) return auth.response;

    const { user } = auth;
    const requestedTown = request.nextUrl.searchParams.get('town')?.trim();
    const scopeError = assertTownScope(user, requestedTown);
    if (scopeError) return scopeError;

    const effectiveTown = resolveEffectiveTown(user, requestedTown);
    const canReview = isAdminRole(user.role);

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
        const storedConclusion = await getStoredReportConclusion(periodKey);

        const dataVersion = getDataVersion();
        const etag = buildWeakEtag({
            dataVersion,
            route: '/api/mp/gov/report',
            user,
            effectiveTown,
            canReview,
            params: {
                year: requestedYear || '',
                period: requestedPeriod || '',
                town: effectiveTown,
                periodKey,
                conclusionUpdatedAt: storedConclusion?.updatedAt || '',
            },
        });
        if (isIfNoneMatchHit(request, etag)) {
            return createNotModifiedResponse(etag);
        }

        // 统计当期期末快照的各行业、各乡镇急缺人数，补齐 industryBars.shortageRate 与 townBars.shortage
        const endMonthPrefix = `${bundle.periodInfo.year}-${String(
            bundle.periodInfo.endMonthNum
        ).padStart(2, '0')}`;

        const shortageCache = getReportShortageCache(dataVersion);
        let cachedMaps = shortageCache.get(endMonthPrefix);

        if (!cachedMaps) {
            const rawRows = await getRawMonitoringRows();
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

            cachedMaps = { industryShortageMap, rawTownShortageMap };
            getReportShortageCache(getDataVersion()).set(endMonthPrefix, cachedMaps);
        }

        const { industryShortageMap, rawTownShortageMap } = cachedMaps;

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

        const postVersion = getDataVersion();
        const finalEtag =
            postVersion === dataVersion
                ? etag
                : buildWeakEtag({
                      dataVersion: postVersion,
                      route: '/api/mp/gov/report',
                      user,
                      effectiveTown,
                      canReview,
                      params: {
                          year: requestedYear || '',
                          period: requestedPeriod || '',
                          town: effectiveTown,
                          periodKey,
                          conclusionUpdatedAt: storedConclusion?.updatedAt || '',
                      },
                  });

        return jsonWithEtag(payload, finalEtag);
    } catch (err: any) {
        return NextResponse.json(
            { error: err?.message || '获取公文监测报告失败，请稍后重试' },
            { status: 500 }
        );
    }
}

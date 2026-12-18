import type { Metadata } from 'next';
import { isGraduateViewAuthenticated } from '@/lib/graduate-auth';
import { listAllGraduates } from '@/lib/graduate-db';
import { findGraduateTemplatePath } from '@/lib/graduate-excel';
import { computeGraduateAnalytics } from '@/lib/graduate-schema';
import { GraduateShareClient } from './GraduateShareClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '2026届高校毕业生回访实时看板 · 天门市就业局',
  description: '2026届高校毕业生电话回访实时统计看板与就业局原表无损回填导出',
  robots: { index: false, follow: false },
};

export default async function GraduateShareViewPage() {
  const authed = await isGraduateViewAuthenticated();
  if (!authed) {
    return <GraduateShareClient initialAuthenticated={false} />;
  }

  const { records, storageMode } = await listAllGraduates();
  const analytics = computeGraduateAnalytics(records);

  const sanitizedAnalytics = { ...analytics, callerStats: [] };
  const sanitizedRecords = records.map((r) => ({
    ...r,
    callerName: r.callerName ? '就业局回访专员' : '',
    lockedBy: null,
    lockedUntil: null,
    followupMeta: {
      ...(r.followupMeta || {}),
      callHistory: Array.isArray(r.followupMeta?.callHistory)
        ? r.followupMeta.callHistory.map((h) => ({ ...h, callerName: '回访专员' }))
        : [],
    },
  }));

  return (
    <GraduateShareClient
      initialAuthenticated
      initialAnalytics={sanitizedAnalytics}
      initialRecords={sanitizedRecords}
      initialStorageMode={storageMode}
      initialHasTemplate={Boolean(findGraduateTemplatePath())}
    />
  );
}

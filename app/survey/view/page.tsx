import type { Metadata } from 'next';
import { isSurveyShareAuthenticated } from '@/lib/survey-share-auth';
import { listAllSurveyResponses } from '@/lib/survey-db';
import { computeSurveyAnalytics } from '@/lib/survey-schema';
import { getSurveySyncStatus, triggerBackgroundSyncIfStale } from '@/lib/survey-sync';
import { SurveyShareClient } from './SurveyShareClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '天门市人社局 · 2026返乡就业创业调研统计看板',
  description: '2026年度天门市外出务工经商人员返乡就业创业意愿情况调查问卷统计分析与汇报看板',
};

export default async function SurveyShareViewPage() {
  triggerBackgroundSyncIfStale();
  const authenticated = await isSurveyShareAuthenticated();

  if (!authenticated) {
    return <SurveyShareClient initialAuthenticated={false} />;
  }

  const { records, storageMode } = await listAllSurveyResponses();
  const analytics = computeSurveyAnalytics(records);
  const syncStatus = getSurveySyncStatus();

  return (
    <SurveyShareClient
      initialAuthenticated={true}
      initialAnalytics={analytics}
      initialResponses={records}
      initialStorageMode={storageMode}
      initialSyncStatus={syncStatus}
    />
  );
}

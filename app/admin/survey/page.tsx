import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { listAllSurveyResponses } from '@/lib/survey-db';
import { computeSurveyAnalytics } from '@/lib/survey-schema';
import { getSurveySyncStatus, triggerBackgroundSyncIfStale } from '@/lib/survey-sync';
import { SurveyAdminClient } from './SurveyAdminClient';

export const dynamic = 'force-dynamic';

export default async function AdminSurveyPage() {
  const session = await getSession();
  if (!session?.user) {
    redirect('/login?redirect=/admin/survey');
  }
  if (session.user.role !== 'SUPER_ADMIN') {
    redirect('/admin');
  }

  triggerBackgroundSyncIfStale();
  const { records, storageMode } = await listAllSurveyResponses();
  const analytics = computeSurveyAnalytics(records);
  const syncStatus = getSurveySyncStatus();

  return (
    <SurveyAdminClient
      mode="admin"
      initialAnalytics={analytics}
      initialResponses={records}
      initialStorageMode={storageMode}
      initialSyncStatus={syncStatus}
    />
  );
}

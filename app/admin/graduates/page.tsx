import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { listAllGraduates } from '@/lib/graduate-db';
import { findGraduateTemplatePath } from '@/lib/graduate-excel';
import { computeGraduateAnalytics } from '@/lib/graduate-schema';
import { GraduateDashboardClient } from '@/components/Graduate/GraduateDashboardClient';

export const dynamic = 'force-dynamic';

export default async function AdminGraduatesPage() {
  const session = await getSession();
  if (!session?.user) {
    redirect('/login?redirect=/admin/graduates');
  }
  if (session.user.role !== 'SUPER_ADMIN') {
    redirect('/admin');
  }

  const { records, storageMode } = await listAllGraduates();
  const analytics = computeGraduateAnalytics(records);

  return (
    <GraduateDashboardClient
      mode="admin"
      initialAnalytics={analytics}
      initialRecords={records}
      initialStorageMode={storageMode}
      initialHasTemplate={Boolean(findGraduateTemplatePath())}
    />
  );
}

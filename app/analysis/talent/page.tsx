import { Suspense } from 'react';
import { getIndustryStats } from '@/lib/data';
import { EnterpriseDetailModal } from '@/components/TimeMachine/EnterpriseDetailModal';
import TalentAnalysisClient from './TalentAnalysisClient';

export const dynamic = 'force-dynamic';

export default async function TalentAnalysisPage() {
    const stats = await getIndustryStats();
    return (
        <>
            <TalentAnalysisClient initialStats={stats} />
            <Suspense fallback={null}>
                <EnterpriseDetailModal data={null} />
            </Suspense>
        </>
    );
}

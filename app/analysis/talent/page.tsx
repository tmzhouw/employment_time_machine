import { getIndustryStats } from '@/lib/data';
import TalentAnalysisClient from './TalentAnalysisClient';

export const dynamic = 'force-dynamic';

export default async function TalentAnalysisPage() {
    const stats = await getIndustryStats();
    return <TalentAnalysisClient initialStats={stats} />;
}

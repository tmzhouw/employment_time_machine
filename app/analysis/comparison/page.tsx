import { getIndustryStats, getTownStats } from '@/lib/data';
import { ComparisonDashboard } from '@/components/Analysis/ComparisonDashboard';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';
import { GitCompare } from 'lucide-react';

export const metadata = {
    title: '横向对比研判 | 天门市企业用工时序监测平台',
    description: '多维度对比不同重点行业与乡镇的用工运行情况',
};

export const dynamic = 'force-dynamic';

export default async function ComparisonPage() {
    const [industryStats, townStats] = await Promise.all([
        getIndustryStats(),
        getTownStats(),
    ]);

    const allIndustries = industryStats.map(i => i.name);
    const allTowns = townStats.map(t => t.name);

    return (
        <div className="space-y-6 animate-in">
            <GovModuleHeader
                icon={GitCompare}
                title="行业与区域横向对比研判"
                description="任选多个重点行业或乡镇进行并排指标对照，直观评估规模承载、招工成效与流失差异"
                unitNote="支持多对象同屏比对"
            />

            <ComparisonDashboard
                allIndustries={allIndustries}
                allTowns={allTowns}
            />
        </div>
    );
}

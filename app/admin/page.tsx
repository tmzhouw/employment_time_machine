import { getReportingStatus } from './actions';
import AdminClient from './AdminClient';
import { Suspense } from 'react';
import { ClipboardList } from 'lucide-react';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';

export const metadata = {
    title: '填报管理 - 政府管理后台',
};

// Force dynamic so we get live progress data
export const dynamic = 'force-dynamic';
export const revalidate = 0; // Disable cache

function getShanghaiCurrentMonth(): string {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Shanghai',
        year: 'numeric',
        month: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
    const m = parts.find((p) => p.type === 'month')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
    return `${y}-${m}-01`;
}

async function DashboardOverview({ reportMonth, currentMonth }: { reportMonth: string; currentMonth: string }) {
    const reports = await getReportingStatus(reportMonth);
    return (
        <AdminClient initialData={reports} reportMonth={reportMonth} currentMonth={currentMonth} />
    );
}

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
    const params = await searchParams;
    const defaultMonth = getShanghaiCurrentMonth();

    // Use month from URL or default to current month
    const reportMonth = params.month || defaultMonth;

    // Extract display values
    const [yearStr, monthStr] = reportMonth.split('-');
    const isCurrent = reportMonth === defaultMonth;

    return (
        <div className="space-y-5 md:space-y-6">
            <GovModuleHeader
                icon={ClipboardList}
                title={`${yearStr}年${monthStr}月 填报与波动预警管理`}
                description="实时追踪所辖企业用工直报情况，对数据异动进行人工审核归档"
                unitNote={`统计期：${yearStr}年${monthStr}月`}
                rightSlot={
                    <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border ${
                            isCurrent
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                    >
                        <span
                            className={`w-1.5 h-1.5 rounded-full ${
                                isCurrent ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                        />
                        {isCurrent ? '当月实时采集' : '历史月份归档'}
                    </span>
                }
            />

            <Suspense
                fallback={
                    <div className="animate-pulse space-y-5">
                        <div className="h-14 bg-white rounded-2xl border border-slate-100" />
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                            <div className="h-28 bg-white rounded-xl border border-slate-100" />
                            <div className="h-28 bg-white rounded-xl border border-slate-100" />
                            <div className="h-28 bg-white rounded-xl border border-slate-100" />
                            <div className="h-28 bg-white rounded-xl border border-slate-100" />
                        </div>
                        <div className="h-96 bg-white rounded-xl border border-slate-100" />
                    </div>
                }
            >
                <DashboardOverview reportMonth={reportMonth} currentMonth={defaultMonth} />
            </Suspense>
        </div>
    );
}

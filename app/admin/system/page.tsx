import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getSystemData } from './actions';
import SystemClient from './SystemClient';
import { ShieldCheck } from 'lucide-react';
import { getSession } from '@/lib/auth';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';

export const metadata = {
    title: '系统管理 - 政府管理后台',
};

// Force dynamic since audit logs change frequently
export const dynamic = 'force-dynamic';

async function SystemOverview() {
    const session = await getSession();
    if (!session?.user || session.user.role !== 'SUPER_ADMIN') {
        redirect('/admin');
    }
    const data = await getSystemData();
    return <SystemClient initialData={data} />;
}

export default function SystemPage() {
    return (
        <div className="space-y-5 md:space-y-6">
            <GovModuleHeader
                icon={ShieldCheck}
                title="系统管理与操作审计"
                description="全局安全策略与高危指令操作审查，全流程留痕保障政务数据资产安全追溯"
                unitNote="最近 100 条审计记录"
                rightSlot={
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full">
                        <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                        市级总管专属
                    </span>
                }
            />

            <Suspense
                fallback={
                    <div className="animate-pulse space-y-5">
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
                            <div className="h-24 bg-white rounded-xl border border-slate-100" />
                            <div className="h-24 bg-white rounded-xl border border-slate-100" />
                            <div className="h-24 bg-white rounded-xl border border-slate-100" />
                            <div className="h-24 bg-white rounded-xl border border-slate-100" />
                        </div>
                        <div className="h-96 bg-white rounded-xl border border-slate-100" />
                    </div>
                }
            >
                <SystemOverview />
            </Suspense>
        </div>
    );
}

import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAccountData, createManager, createViewer, createAdmin } from './actions';
import AccountsClient from './AccountsClient';
import { Users, ShieldCheck } from 'lucide-react';
import { getSession } from '@/lib/auth';
import { GovModuleHeader } from '@/components/ui/GovPrimitives';

export const metadata = {
    title: '账号管理 - 政府管理后台',
};

export const dynamic = 'force-dynamic';

async function AccountsOverview() {
    const session = await getSession();
    if (!session?.user || session.user.role !== 'SUPER_ADMIN') {
        redirect('/admin');
    }
    const data = await getAccountData();
    return (
        <AccountsClient
            initialData={data}
            createAction={createManager}
            createViewerAction={createViewer}
            createAdminAction={createAdmin}
            currentUserId={session.user.id}
            currentUsername={session.user.username}
            currentRole={session.user.role}
        />
    );
}

export default function AccountsPage() {
    return (
        <div className="space-y-5 md:space-y-6">
            <GovModuleHeader
                icon={Users}
                title="账号与权限管理"
                description="集中管理决策查阅账号、乡镇专员、企业直报及市级总管账号，支持启停控制与安全密码重置"
                unitNote="角色分级授权"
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
                        <div className="h-14 bg-white rounded-xl border border-slate-100" />
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <div className="h-72 bg-white rounded-xl border border-slate-100" />
                            <div className="h-72 bg-white rounded-xl border border-slate-100" />
                        </div>
                    </div>
                }
            >
                <AccountsOverview />
            </Suspense>
        </div>
    );
}

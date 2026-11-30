import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getAccountData, createManager, createViewer, createAdmin } from './actions';
import AccountsClient from './AccountsClient';
import { Users } from 'lucide-react';
import { getSession } from '@/lib/auth';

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
        <div className="p-6 md:p-8 max-w-[1600px] w-full mx-auto flex flex-col min-h-[calc(100vh-4rem)]">
            <div className="mb-6 shrink-0">
                <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                    <Users className="w-7 h-7 text-blue-600" />
                    账号与权限管理
                </h1>
                <p className="text-slate-500 mt-2">
                    集中管理决策查阅账号、乡镇专员、企业直报及超级管理员账号，支持启停控制与安全密码重置。此页面仅市级总管可见。
                </p>
            </div>

            <div className="flex-1 min-h-0">
                <Suspense
                    fallback={
                        <div className="animate-pulse space-y-4">
                            <div className="h-48 bg-slate-100 rounded-xl"></div>
                            <div className="h-64 bg-slate-100 rounded-xl"></div>
                        </div>
                    }
                >
                    <AccountsOverview />
                </Suspense>
            </div>
        </div>
    );
}

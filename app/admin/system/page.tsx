import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getSystemData } from './actions';
import SystemClient from './SystemClient';
import { ShieldCheck } from 'lucide-react';
import { getSession } from '@/lib/auth';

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
        <div className="p-6 md:p-8 max-w-[1600px] w-full mx-auto flex flex-col min-h-[calc(100vh-4rem)]">
            <div className="mb-6 shrink-0">
                <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
                    <ShieldCheck className="w-7 h-7 text-blue-500" />
                    系统管理
                </h1>
                <p className="text-gray-500 mt-2">
                    全局安全策略与高危指令操作审查。此页面仅超级管理员可见。
                </p>
            </div>

            <div className="flex-1 min-h-0">
                <Suspense fallback={
                    <div className="animate-pulse space-y-4">
                        <div className="h-full bg-gray-100 rounded-xl"></div>
                    </div>
                }>
                    <SystemOverview />
                </Suspense>
            </div>
        </div>
    );
}

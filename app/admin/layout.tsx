import { getSession, logout } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { LogOut, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import AdminNav from './AdminNav';
import MobileSidebar from './MobileSidebar';

export default async function AdminLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const session = await getSession();

    if (!session || (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'TOWN_ADMIN')) {
        redirect('/login');
    }

    return (
        <div className="min-h-screen bg-[#F8FAFC] flex flex-col md:flex-row">
            <MobileSidebar username={session.user.username} role={session.user.role} />

            {/* Desktop Sidebar — 明快皇家蓝 */}
            <aside className="hidden md:flex w-64 bg-blue-900 text-blue-100 flex-col flex-shrink-0 sticky top-0 h-screen border-r border-blue-800 shadow-lg">
                <div className="p-5 border-b border-blue-800 bg-blue-950/30">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0 shadow-xs ring-1 ring-white/25">
                            <img
                                src="/logo-employment.png"
                                alt="天门市劳动就业管理局标志"
                                className="w-full h-full object-contain"
                            />
                        </div>
                        <div>
                            <h1 className="text-base font-bold text-white tracking-tight">政府管理后台</h1>
                            <p className="text-xs text-blue-200 mt-0.5">运行监测调度端</p>
                        </div>
                    </div>
                </div>

                <AdminNav role={session.user.role} />

                <div className="p-4 border-t border-blue-800 bg-blue-950/30 space-y-2">
                    <Link
                        href="/"
                        className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-amber-300 transition-colors"
                    >
                        <span>查看前台监测大盘</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                    </Link>

                    <div className="flex items-center gap-3 px-3 py-2">
                        <div className="w-8 h-8 rounded-full bg-blue-800 border border-blue-700 flex items-center justify-center text-sm font-bold text-amber-300">
                            {session.user.username.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-white truncate">{session.user.username}</p>
                            <p className="text-xs text-blue-200/80 truncate">
                                {session.user.role === 'SUPER_ADMIN' ? '超级管理员' : '乡镇管理员'}
                            </p>
                        </div>
                    </div>

                    <form
                        action={async () => {
                            'use server';
                            await logout();
                            redirect('/login');
                        }}
                    >
                        <button
                            type="submit"
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-blue-200 hover:text-white text-sm transition-colors cursor-pointer"
                        >
                            <LogOut className="w-4 h-4" />
                            退出登录
                        </button>
                    </form>
                </div>
            </aside>

            <main className="flex-1 overflow-x-hidden overflow-y-auto pb-16 md:pb-6">
                {children}
            </main>
        </div>
    );
}

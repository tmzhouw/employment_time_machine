import { getSession, logout } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { Settings, LogOut } from 'lucide-react';
import Link from 'next/link';

export default async function PortalLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const session = await getSession();

    if (!session) {
        redirect('/login');
    }

    const headersList = await headers();
    const pathname = headersList.get('x-invoke-path') || '';

    if (session.user.role === 'GOV_VIEWER' && pathname !== '/portal/profile') {
        redirect('/');
    }

    if ((session.user.role === 'SUPER_ADMIN' || session.user.role === 'TOWN_ADMIN') && pathname !== '/portal/profile') {
        redirect('/admin');
    }

    if (session.user.role === 'ENTERPRISE' && session.user.mustChangePassword && pathname !== '/portal/profile') {
        redirect('/portal/profile');
    }

    return (
        <div className="min-h-screen bg-[#F8FAFC]">
            <header className="bg-blue-900 text-white shadow-md border-b-4 border-amber-500 sticky top-0 z-30">
                <div className="max-w-3xl mx-auto px-4 py-3.5 flex justify-between items-center gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 shadow-xs ring-1 ring-white/25">
                            <img
                                src="/logo-employment.png"
                                alt="天门市劳动就业管理局标志"
                                className="w-full h-full object-contain"
                            />
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-base md:text-lg font-bold tracking-tight text-white truncate">
                                重点工业企业用工直报平台
                            </h1>
                            <p className="text-xs text-blue-200 hidden sm:block">天门市劳动就业管理局监测系统</p>
                        </div>
                    </div>

                    <div className="text-xs md:text-sm text-blue-100 flex items-center gap-2.5 shrink-0">
                        <span className="hidden sm:inline-block">欢迎，{session.user.username}</span>
                        {!session.user.mustChangePassword && (
                            <Link
                                href="/portal/profile"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white font-medium transition-colors"
                            >
                                <Settings className="w-3.5 h-3.5" />
                                <span>设置</span>
                            </Link>
                        )}
                        <form
                            action={async () => {
                                'use server';
                                await logout();
                                redirect('/login');
                            }}
                        >
                            <button
                                type="submit"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/10 hover:bg-rose-500/30 text-white font-medium transition-colors cursor-pointer"
                            >
                                <LogOut className="w-3.5 h-3.5" />
                                <span>退出</span>
                            </button>
                        </form>
                    </div>
                </div>
            </header>

            <main className="max-w-3xl mx-auto p-4 pb-24">
                {children}
            </main>
        </div>
    );
}

import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { NavBar } from '@/components/TimeMachine/NavBar';
import { SecurityWatermark } from '@/components/ui/SecurityWatermark';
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
        <div className="min-h-screen bg-[#F8FAFC] flex flex-col relative">
            <SecurityWatermark mode="fixed" />
            <div className="no-print">
                <NavBar />
            </div>

            <div className="flex flex-1">
                {/* Desktop Sidebar — 明快皇家蓝 w-56 双行菜单，完全对齐 /analysis */}
                <aside className="no-print hidden md:block w-56 flex-shrink-0 relative z-10">
                    <div className="sticky top-[72px] h-[calc(100vh-72px)]">
                        <AdminNav
                            role={session.user.role}
                            town={session.user.town}
                        />
                    </div>
                </aside>

                <main className="flex-1 min-w-0">
                    <div className="no-print">
                        <MobileSidebar role={session.user.role} />
                    </div>
                    <div className="max-w-7xl mx-auto p-4 md:p-7 print:max-w-none print:p-0">
                        {children}
                    </div>
                </main>
            </div>
        </div>
    );
}

'use client';

import { NavBar } from '@/components/TimeMachine/NavBar';
import AnalysisSidebar from '@/components/Analysis/Sidebar';
import MobileNav from '@/components/Analysis/MobileNav';
import { SecurityWatermark } from '@/components/ui/SecurityWatermark';

export default function AnalysisLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <div className="min-h-screen bg-[#F8FAFC] flex flex-col relative">
            <SecurityWatermark mode="fixed" />
            <NavBar />

            <div className="flex flex-1">
                {/* Desktop Sidebar — 明快皇家蓝 */}
                <aside className="hidden md:block w-56 flex-shrink-0 relative z-10">
                    <div className="sticky top-[72px] h-[calc(100vh-72px)]">
                        <AnalysisSidebar />
                    </div>
                </aside>

                <main className="flex-1 min-w-0">
                    <MobileNav />
                    <div className="max-w-7xl mx-auto p-4 md:p-7">
                        {children}
                    </div>
                </main>
            </div>
        </div>
    );
}

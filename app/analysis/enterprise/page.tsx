import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getLatestCompaniesWithTrends, getCompanyHistory, getFilterOptions } from '@/lib/data';
import { getSession, isGovOrAdminRole, maskPhone, canViewRawPhone } from '@/lib/auth';
import EnterpriseLibraryClient from '@/components/Analysis/EnterpriseLibraryClient';
import { EnterpriseDetailModal } from '@/components/TimeMachine/EnterpriseDetailModal';

export const dynamic = 'force-dynamic';

interface Props {
    searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function EnterpriseLibraryPage({ searchParams }: Props) {
    const session = await getSession();
    if (!session?.user) redirect('/login?redirect=/analysis/enterprise');
    if (!isGovOrAdminRole(session.user.role)) redirect('/portal');

    // Fetch data on server
    const companies = await getLatestCompaniesWithTrends();
    const filterOptions = await getFilterOptions();

    const params = await searchParams;
    const selectedCompanyName = params?.company as string;
    let selectedCompanyData = null;

    if (selectedCompanyName) {
        const raw = await getCompanyHistory(selectedCompanyName);
        if (raw.info) {
            selectedCompanyData = {
                ...raw,
                info: {
                    ...raw.info,
                    contact_phone: maskPhone(raw.info.contact_phone),
                    canRevealPhone: canViewRawPhone(session.user, raw.info.town, raw.info.manager_id),
                },
            };
        } else {
            selectedCompanyData = raw;
        }
    }

    return (
        <div className="relative">
            <Suspense fallback={
                <div className="flex items-center justify-center h-96">
                    <div className="text-center">
                        <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
                        <p className="text-slate-600">加载中...</p>
                    </div>
                </div>
            }>
                <EnterpriseLibraryClient
                    initialCompanies={companies}
                    filterOptions={filterOptions}
                />
            </Suspense>

            {selectedCompanyData && (
                <EnterpriseDetailModal data={selectedCompanyData} />
            )}
        </div>
    );
}

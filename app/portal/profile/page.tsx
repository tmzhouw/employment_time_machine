import { getSession } from '@/lib/auth';
import ProfileClient from './ProfileClient';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
    const session = await getSession();
    const role = session?.user?.role;
    const homeHref = role === 'ENTERPRISE' ? '/portal' : role === 'GOV_VIEWER' ? '/' : '/admin';
    return <ProfileClient homeHref={homeHref} />;
}

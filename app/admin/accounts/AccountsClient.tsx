'use client';

import { useState, useMemo, useEffect } from 'react';
import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import {
    UserPlus,
    KeyRound,
    Building2,
    ShieldCheck,
    Search,
    Users,
    Eye,
    ChevronLeft,
    ChevronRight,
    CheckCircle2,
    AlertTriangle,
    X,
    Smartphone,
} from 'lucide-react';
import {
    resetManagerPassword,
    resetViewerPassword,
    resetEnterprisePassword,
    changeAdminPassword,
    resetAdminPassword,
    toggleUserActive,
    unbindUserWeChat,
} from './actions';

const ENT_PAGE_SIZE = 20;

const shanghaiDateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

function formatLoginTime(val: string | null | undefined, emptyLabel = '从未登录'): string {
    if (!val) return emptyLabel;
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return emptyLabel;
    return shanghaiDateTimeFormatter.format(d);
}

function SubmitButton({
    label = '生成账号',
    pendingLabel = '创建中…',
}: {
    label?: string;
    pendingLabel?: string;
}) {
    const { pending } = useFormStatus();
    return (
        <button
            type="submit"
            disabled={pending}
            className={`w-full py-2.5 rounded-xl text-white text-sm font-semibold shadow-xs transition-all cursor-pointer ${
                pending ? 'bg-blue-400 cursor-wait' : 'bg-blue-600 hover:bg-blue-700'
            }`}
        >
            {pending ? pendingLabel : label}
        </button>
    );
}

interface ConfirmDialogState {
    title: string;
    subtitle: string;
    targetLabel: string;
    targetRole: string;
    description: string;
    confirmText: string;
    tone: 'danger' | 'amber' | 'emerald';
    onConfirm: () => Promise<string>;
}

const allTabs = [
    { key: 'viewers', label: '决策查阅账号', icon: Eye },
    { key: 'managers', label: '乡镇专员账号', icon: Users },
    { key: 'enterprises', label: '企业直报账号', icon: Building2 },
    { key: 'admins', label: '市级总管', icon: ShieldCheck },
];

export default function AccountsClient({
    initialData,
    createAction,
    createViewerAction,
    createAdminAction,
    currentUserId,
    currentUsername,
    currentRole,
}: {
    initialData: any;
    createAction: any;
    createViewerAction: any;
    createAdminAction: any;
    currentUserId: string;
    currentUsername: string;
    currentRole: string;
}) {
    const router = useRouter();
    const { managers, viewers, enterprises, admins } = initialData;
    const isSuperAdmin = currentRole === 'SUPER_ADMIN';
    const tabs = isSuperAdmin ? allTabs : allTabs.filter((t) => t.key !== 'admins');

    const [activeTab, setActiveTab] = useState('viewers');
    const [actionMsg, setActionMsg] = useState({ type: '', text: '' });
    const [viewerMsg, setViewerMsg] = useState({ type: '', text: '' });
    const [adminActionMsg, setAdminActionMsg] = useState({ type: '', text: '' });
    const [pwdMsg, setPwdMsg] = useState({ type: '', text: '' });
    const [entSearch, setEntSearch] = useState('');
    const [entPage, setEntPage] = useState(1);

    // Unified Gov Confirm Dialog & Feedback Banner (replaces native confirm/alert)
    const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
    const [isConfirming, setIsConfirming] = useState(false);
    const [confirmError, setConfirmError] = useState<string | null>(null);
    const [feedbackBanner, setFeedbackBanner] = useState<{
        type: 'success' | 'error';
        text: string;
    } | null>(null);

    useEffect(() => {
        if (!confirmDialog) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isConfirming) {
                setConfirmDialog(null);
                setConfirmError(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [confirmDialog, isConfirming]);

    const openConfirmDialog = (cfg: ConfirmDialogState) => {
        setConfirmError(null);
        setConfirmDialog(cfg);
    };

    const executeConfirmDialog = async () => {
        if (!confirmDialog || isConfirming) return;
        setIsConfirming(true);
        setConfirmError(null);
        try {
            const successText = await confirmDialog.onConfirm();
            setConfirmDialog(null);
            setFeedbackBanner({ type: 'success', text: successText });
            router.refresh();
        } catch (err: any) {
            setConfirmError(err?.message || '操作失败，请稍后重试');
        } finally {
            setIsConfirming(false);
        }
    };

    const tabCounts: Record<string, number> = {
        viewers: viewers?.length || 0,
        managers: managers?.length || 0,
        enterprises: enterprises?.length || 0,
        admins: admins?.length || 0,
    };

    const handleCreate = async (formData: FormData) => {
        setActionMsg({ type: '', text: '' });
        const res = await createAction(null, formData);
        if (res?.error) {
            setActionMsg({ type: 'error', text: res.error });
        } else if (res?.success) {
            setActionMsg({ type: 'success', text: res.message });
            (document.getElementById('createManagerForm') as HTMLFormElement)?.reset();
            router.refresh();
        }
    };

    const handleCreateViewer = async (formData: FormData) => {
        setViewerMsg({ type: '', text: '' });
        const res = await createViewerAction(null, formData);
        if (res?.error) {
            setViewerMsg({ type: 'error', text: res.error });
        } else if (res?.success) {
            setViewerMsg({ type: 'success', text: res.message });
            (document.getElementById('createViewerForm') as HTMLFormElement)?.reset();
            router.refresh();
        }
    };

    const handleCreateAdmin = async (formData: FormData) => {
        setAdminActionMsg({ type: '', text: '' });
        const res = await createAdminAction(null, formData);
        if (res?.error) {
            setAdminActionMsg({ type: 'error', text: res.error });
        } else if (res?.success) {
            setAdminActionMsg({ type: 'success', text: res.message });
            (document.getElementById('createAdminForm') as HTMLFormElement)?.reset();
            router.refresh();
        }
    };

    const handlePasswordChange = async (formData: FormData) => {
        setPwdMsg({ type: '', text: '' });
        const oldRaw = formData.get('oldRaw') as string;
        const newRaw = formData.get('newRaw') as string;
        const newRawConfirm = formData.get('newRawConfirm') as string;
        if (newRaw !== newRawConfirm) {
            setPwdMsg({ type: 'error', text: '两次输入的新密码不一致' });
            return;
        }
        try {
            await changeAdminPassword(oldRaw, newRaw);
            setPwdMsg({ type: 'success', text: '密码修改成功' });
            (document.getElementById('pwdForm') as HTMLFormElement)?.reset();
        } catch (err: any) {
            setPwdMsg({ type: 'error', text: err.message });
        }
    };

    const requestToggleActive = (user: any, roleLabel: string) => {
        const nextState = !user.is_active;
        const actionLabel = nextState ? '启用' : '停用';
        openConfirmDialog({
            title: `${actionLabel}系统账号`,
            subtitle: '变更账号访问权限状态并写入操作审计日志',
            targetLabel: user.username,
            targetRole: roleLabel,
            description: nextState
                ? `确认重新启用账号「${user.username}」？启用后该账号可立即恢复正常登录访问。`
                : `确认停用账号「${user.username}」？停用后该账号将被立即禁止登录系统。`,
            confirmText: `确认${actionLabel}`,
            tone: nextState ? 'emerald' : 'amber',
            onConfirm: async () => {
                await toggleUserActive(user.id, nextState);
                return `已成功${actionLabel}${roleLabel}「${user.username}」`;
            },
        });
    };

    const requestResetPassword = ({
        roleLabel,
        targetName,
        action,
    }: {
        roleLabel: string;
        targetName: string;
        action: () => Promise<any>;
    }) => {
        openConfirmDialog({
            title: '强制重置登录密码',
            subtitle: '高危账号安全操作 · 执行后自动记录审计留痕',
            targetLabel: targetName,
            targetRole: roleLabel,
            description: `确认将「${targetName}」的登录密码重置为初始密码 123456？重置后建议及时通知持有人修改为高强度密码。`,
            confirmText: '确认重置为 123456',
            tone: 'danger',
            onConfirm: async () => {
                await action();
                return `已将「${targetName}」的登录密码重置为 123456`;
            },
        });
    };

    const requestUnbindWeChat = (userId: string, targetName: string, roleLabel: string) => {
        openConfirmDialog({
            title: '解绑微信小程序身份',
            subtitle: '解除「天门用工监测」小程序一对一微信号绑定',
            targetLabel: targetName,
            targetRole: roleLabel,
            description: `确认解除「${targetName}」与当前微信号的绑定关系？解绑后原微信将无法静默免登，持有人可在新手机微信重新登录绑定。`,
            confirmText: '确认解绑微信',
            tone: 'amber',
            onConfirm: async () => {
                await unbindUserWeChat(userId);
                return `已解除「${targetName}」的微信小程序绑定`;
            },
        });
    };

    const filteredEnterprises = useMemo(() => {
        const kw = entSearch.trim();
        if (!kw) return enterprises || [];
        return (enterprises || []).filter(
            (e: any) => e.companyName.includes(kw) || e.username.includes(kw)
        );
    }, [enterprises, entSearch]);

    const entTotalPages = Math.max(1, Math.ceil(filteredEnterprises.length / ENT_PAGE_SIZE));
    const safeEntPage = Math.min(entPage, entTotalPages);
    const paginatedEnterprises = useMemo(() => {
        const start = (safeEntPage - 1) * ENT_PAGE_SIZE;
        return filteredEnterprises.slice(start, start + ENT_PAGE_SIZE);
    }, [filteredEnterprises, safeEntPage]);

    const entStartIdx = filteredEnterprises.length > 0 ? (safeEntPage - 1) * ENT_PAGE_SIZE + 1 : 0;
    const entEndIdx = Math.min(safeEntPage * ENT_PAGE_SIZE, filteredEnterprises.length);

    return (
        <div className="space-y-5">
            {feedbackBanner && (
                <div
                    className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm font-medium ${
                        feedbackBanner.type === 'error'
                            ? 'bg-rose-50 border-rose-200 text-rose-800'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                >
                    <span className="flex items-center gap-2">
                        {feedbackBanner.type === 'error' ? (
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                        ) : (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                        {feedbackBanner.text}
                    </span>
                    <button
                        type="button"
                        aria-label="关闭提示"
                        onClick={() => setFeedbackBanner(null)}
                        className="opacity-70 hover:opacity-100 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* Tab Bar — 纯白通透胶囊切换条 */}
            <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-1.5 flex flex-wrap gap-1.5">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const count = tabCounts[tab.key] || 0;
                    const isActive = activeTab === tab.key;
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setActiveTab(tab.key)}
                            className={`flex-1 min-w-[135px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                                isActive
                                    ? 'bg-blue-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-blue-700 hover:bg-blue-50/60'
                            }`}
                        >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{tab.label}</span>
                            <span
                                className={`gov-num text-xs px-2 py-0.5 rounded-full font-bold ${
                                    isActive
                                        ? 'bg-white/20 text-white'
                                        : 'bg-slate-100 text-slate-600'
                                }`}
                            >
                                {count}
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Tab 0: GOV_VIEWER */}
            {activeTab === 'viewers' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70">
                            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <Eye className="w-5 h-5 text-blue-600" />
                                新增领导/部门决策查阅账号
                            </h2>
                            <p className="text-xs md:text-sm text-slate-500 mt-1">
                                仅允许只读查看全市驾驶舱、全景分析与研究报告，无法进入管理后台或修改数据
                            </p>
                        </div>
                        <form id="createViewerForm" action={handleCreateViewer} className="p-5 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    查阅账号名称 <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    name="username"
                                    required
                                    type="text"
                                    minLength={4}
                                    placeholder="例如：leader_office"
                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    部门或岗位说明
                                </label>
                                <input
                                    name="desc"
                                    type="text"
                                    placeholder="例如：市委办 / 市人社局领导查阅"
                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                />
                            </div>
                            {viewerMsg.text && (
                                <div
                                    className={`p-3 rounded-xl text-sm font-medium ${
                                        viewerMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}
                                >
                                    {viewerMsg.text}
                                </div>
                            )}
                            <SubmitButton label="生成决策查阅账号" pendingLabel="创建中…" />
                        </form>
                    </div>

                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold text-slate-900">
                                决策查阅账号列表（
                                <span className="gov-num">{viewers?.length || 0}</span>）
                            </h3>
                            <span className="text-xs px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                                全站只读权限
                            </span>
                        </div>
                        <ul className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                            {viewers?.map((v: any) => (
                                <li
                                    key={v.id}
                                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-blue-50/40 transition-colors"
                                >
                                    <div className="min-w-0">
                                        <p className="font-semibold text-slate-900 flex items-center gap-2 text-sm">
                                            <span className="truncate">{v.username}</span>
                                            <span
                                                className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-semibold border ${
                                                    v.is_active
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        : 'bg-rose-50 text-rose-700 border-rose-200'
                                                }`}
                                            >
                                                <span
                                                    className={`w-1.5 h-1.5 rounded-full ${
                                                        v.is_active ? 'bg-emerald-500' : 'bg-rose-500'
                                                    }`}
                                                />
                                                {v.is_active ? '启用中' : '已停用'}
                                            </span>
                                            {v.wx_bound && (
                                                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                                    <Smartphone className="w-3 h-3" /> 已绑微信
                                                </span>
                                            )}
                                        </p>
                                        <p
                                            className="gov-num text-xs text-slate-500 mt-1"
                                            suppressHydrationWarning
                                        >
                                            {v.last_login
                                                ? `最后登录：${formatLoginTime(v.last_login, '尚未登录')}`
                                                : '尚未登录'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {v.wx_bound && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    requestUnbindWeChat(v.id, v.username, '决策查阅账号')
                                                }
                                                className="text-xs px-2.5 py-1 rounded-full font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
                                            >
                                                解绑微信
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => requestToggleActive(v, '决策查阅账号')}
                                            className={`text-xs px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer border ${
                                                v.is_active
                                                    ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                                                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                                            }`}
                                        >
                                            {v.is_active ? '停用' : '启用'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                requestResetPassword({
                                                    roleLabel: '决策查阅账号',
                                                    targetName: v.username,
                                                    action: () => resetViewerPassword(v.id),
                                                })
                                            }
                                            className="text-xs text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200/70 px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer"
                                        >
                                            重置密码
                                        </button>
                                    </div>
                                </li>
                            ))}
                            {(!viewers || viewers.length === 0) && (
                                <li className="px-6 py-12 text-center text-sm text-slate-400">
                                    暂无决策查阅账号，请在左侧按需创建
                                </li>
                            )}
                        </ul>
                    </div>
                </div>
            )}

            {/* Tab 1: Specialist Managers */}
            {activeTab === 'managers' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70">
                            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <UserPlus className="w-5 h-5 text-blue-600" />
                                新增乡镇填报专员
                            </h2>
                            <p className="text-xs md:text-sm text-slate-500 mt-1">
                                创建可分配管辖企业的乡镇专干管理账号
                            </p>
                        </div>
                        <form id="createManagerForm" action={handleCreate} className="p-5 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    登录账号名称 <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    name="username"
                                    required
                                    type="text"
                                    minLength={4}
                                    placeholder="例如：town_yuekou"
                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                />
                            </div>
                            {actionMsg.text && (
                                <div
                                    className={`p-3 rounded-xl text-sm font-medium ${
                                        actionMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}
                                >
                                    {actionMsg.text}
                                </div>
                            )}
                            <SubmitButton label="生成专员账号" pendingLabel="创建中…" />
                        </form>
                    </div>

                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70">
                            <h3 className="text-base font-bold text-slate-900">
                                乡镇专员列表（<span className="gov-num">{managers?.length || 0}</span>）
                            </h3>
                        </div>
                        <ul className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                            {managers?.map((m: any) => (
                                <li
                                    key={m.id}
                                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-blue-50/40 transition-colors"
                                >
                                    <div className="min-w-0">
                                        <p className="font-semibold text-slate-900 flex items-center gap-2 text-sm">
                                            <span className="truncate">{m.username}</span>
                                            <span
                                                className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-semibold border ${
                                                    m.is_active
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        : 'bg-rose-50 text-rose-700 border-rose-200'
                                                }`}
                                            >
                                                <span
                                                    className={`w-1.5 h-1.5 rounded-full ${
                                                        m.is_active ? 'bg-emerald-500' : 'bg-rose-500'
                                                    }`}
                                                />
                                                {m.is_active ? '启用中' : '已停用'}
                                            </span>
                                            {m.wx_bound && (
                                                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                                    <Smartphone className="w-3 h-3" /> 已绑微信
                                                </span>
                                            )}
                                        </p>
                                        <p
                                            className="gov-num text-xs text-slate-500 mt-1"
                                            suppressHydrationWarning
                                        >
                                            {m.last_login
                                                ? `最后登录：${formatLoginTime(m.last_login, '尚未登录')}`
                                                : '尚未登录'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {m.wx_bound && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    requestUnbindWeChat(m.id, m.username, '乡镇专员账号')
                                                }
                                                className="text-xs px-2.5 py-1 rounded-full font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
                                            >
                                                解绑微信
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => requestToggleActive(m, '乡镇专员账号')}
                                            className={`text-xs px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer border ${
                                                m.is_active
                                                    ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200'
                                                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                                            }`}
                                        >
                                            {m.is_active ? '停用' : '启用'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                requestResetPassword({
                                                    roleLabel: '乡镇专员账号',
                                                    targetName: m.username,
                                                    action: () => resetManagerPassword(m.id),
                                                })
                                            }
                                            className="text-xs text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200/70 px-2.5 py-1 rounded-full font-semibold transition-colors shrink-0 cursor-pointer"
                                        >
                                            重置密码
                                        </button>
                                    </div>
                                </li>
                            ))}
                            {(!managers || managers.length === 0) && (
                                <li className="px-6 py-12 text-center text-sm text-slate-400">
                                    暂无专员账号
                                </li>
                            )}
                        </ul>
                    </div>
                </div>
            )}

            {/* Tab 2: Enterprise Accounts — 统一表格与分页样式 */}
            {activeTab === 'enterprises' && (
                <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                    <div className="px-4 md:px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center bg-slate-50/70 gap-3">
                        <h3 className="text-sm md:text-base font-bold text-slate-900">
                            企业登录账号总览
                        </h3>
                        <div className="relative w-full sm:w-80">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="text"
                                placeholder="搜索企业名称或登录账号…"
                                className="w-full pl-9 pr-8 py-2 min-h-[40px] border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none bg-white text-slate-900 placeholder:text-slate-400"
                                value={entSearch}
                                onChange={(e) => {
                                    setEntSearch(e.target.value);
                                    setEntPage(1);
                                }}
                            />
                            {entSearch && (
                                <button
                                    type="button"
                                    aria-label="清空搜索"
                                    onClick={() => {
                                        setEntSearch('');
                                        setEntPage(1);
                                    }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="overflow-x-auto max-h-[600px]">
                        <table className="w-full min-w-[680px] text-sm border-collapse whitespace-nowrap">
                            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                                <tr>
                                    <th className="px-5 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                        企业名称
                                    </th>
                                    <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                        登录账号
                                    </th>
                                    <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                        状态
                                    </th>
                                    <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                        最后登录
                                    </th>
                                    <th className="px-4 py-3.5 text-center text-xs md:text-sm font-semibold text-slate-700 bg-slate-50 w-28">
                                        操作
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {paginatedEnterprises.map((e: any) => (
                                    <tr
                                        key={e.id}
                                        className="hover:bg-blue-50/40 transition-colors"
                                    >
                                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                                            {e.companyName}
                                        </td>
                                        <td className="gov-num px-4 py-3.5 text-slate-700 font-mono text-xs md:text-sm">
                                            {e.username}
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                {e.is_active ? (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                        启用
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                        停用
                                                    </span>
                                                )}
                                                {e.wx_bound && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                                        <Smartphone className="w-3 h-3" /> 已绑微信
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td
                                            className="gov-num px-4 py-3.5 text-slate-500 text-xs"
                                            suppressHydrationWarning
                                        >
                                            {formatLoginTime(e.last_login, '从未登录')}
                                        </td>
                                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                                            <div className="inline-flex items-center gap-1.5">
                                                {e.wx_bound && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            requestUnbindWeChat(
                                                                e.id,
                                                                `${e.companyName}（${e.username}）`,
                                                                '企业直报账号'
                                                            )
                                                        }
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer whitespace-nowrap"
                                                    >
                                                        解绑微信
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        requestResetPassword({
                                                            roleLabel: '企业直报账号',
                                                            targetName: `${e.companyName}（${e.username}）`,
                                                            action: () => resetEnterprisePassword(e.id),
                                                        })
                                                    }
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/70 transition-colors cursor-pointer whitespace-nowrap"
                                                >
                                                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                                                    重置密码
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                                {filteredEnterprises.length === 0 && (
                                    <tr>
                                        <td
                                            colSpan={5}
                                            className="px-6 py-14 text-center text-slate-400 text-sm"
                                        >
                                            {entSearch ? '当前筛选条件下暂无匹配账号' : '暂无企业账号'}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Unified Pagination Footer */}
                    <div className="px-4 md:px-5 py-3 bg-slate-50/90 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs md:text-sm text-slate-600">
                        <div>
                            共 <strong className="gov-num text-slate-900">{enterprises?.length || 0}</strong>{' '}
                            个企业账号，匹配{' '}
                            <strong className="gov-num text-slate-900">{filteredEnterprises.length}</strong> 条
                            {filteredEnterprises.length > 0 && (
                                <span>
                                    ，当前显示第{' '}
                                    <strong className="gov-num text-slate-800">
                                        {entStartIdx}–{entEndIdx}
                                    </strong>{' '}
                                    条
                                </span>
                            )}
                        </div>
                        {entTotalPages > 1 && (
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={safeEntPage <= 1}
                                    onClick={() => setEntPage((p) => Math.max(1, p - 1))}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs font-medium transition-colors"
                                >
                                    <ChevronLeft className="w-3.5 h-3.5" /> 上一页
                                </button>
                                <span className="gov-num px-2.5 text-xs font-semibold text-slate-700">
                                    {safeEntPage} / {entTotalPages}
                                </span>
                                <button
                                    type="button"
                                    disabled={safeEntPage >= entTotalPages}
                                    onClick={() => setEntPage((p) => Math.min(entTotalPages, p + 1))}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs font-medium transition-colors"
                                >
                                    下一页 <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Tab 3: Admin Accounts (visible to any SUPER_ADMIN) */}
            {activeTab === 'admins' && isSuperAdmin && (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70">
                            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <ShieldCheck className="w-5 h-5 text-blue-600" />
                                新增市级总管
                            </h2>
                            <p className="text-xs md:text-sm text-slate-500 mt-1">
                                创建拥有全站系统管理权限的超管账号
                            </p>
                        </div>
                        <form id="createAdminForm" action={handleCreateAdmin} className="p-5 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    登录账号名称 <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    name="username"
                                    required
                                    type="text"
                                    minLength={4}
                                    placeholder="例如：admin_li"
                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                />
                            </div>
                            {adminActionMsg.text && (
                                <div
                                    className={`p-3 rounded-xl text-sm font-medium ${
                                        adminActionMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}
                                >
                                    {adminActionMsg.text}
                                </div>
                            )}
                            <SubmitButton label="创建管理员账号" pendingLabel="创建中…" />
                            <p className="text-xs text-slate-400 leading-relaxed">
                                初始密码为 <span className="font-mono font-semibold text-slate-600">123456</span>
                                ，建议登录后及时前往个人中心或本页右侧修改密码。
                            </p>
                        </form>
                    </div>

                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70">
                            <h3 className="text-base font-bold text-slate-900">
                                市级总管列表（<span className="gov-num">{admins?.length || 0}</span>）
                            </h3>
                        </div>
                        <ul className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                            {admins?.map((a: any) => {
                                const isCurrent =
                                    a.id === currentUserId || a.username === currentUsername;
                                return (
                                    <li
                                        key={a.id}
                                        className="px-5 py-3.5 flex items-center justify-between gap-2 hover:bg-blue-50/40 transition-colors"
                                    >
                                        <div className="min-w-0">
                                            <p className="font-semibold text-slate-900 flex items-center gap-2 text-sm flex-wrap">
                                                <span className="truncate">{a.username}</span>
                                                <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold shrink-0">
                                                    市级总管
                                                </span>
                                                {a.wx_bound && (
                                                    <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md font-semibold bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                                                        <Smartphone className="w-3 h-3" /> 已绑微信
                                                    </span>
                                                )}
                                            </p>
                                            <p
                                                className="gov-num text-xs text-slate-500 mt-1"
                                                suppressHydrationWarning
                                            >
                                                {a.last_login
                                                    ? `最后登录：${formatLoginTime(a.last_login, '从未登录')}`
                                                    : '从未登录'}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            {a.wx_bound && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        requestUnbindWeChat(a.id, a.username, '市级总管')
                                                    }
                                                    className="text-xs px-2.5 py-1 rounded-full font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
                                                >
                                                    解绑微信
                                                </button>
                                            )}
                                            {!isCurrent ? (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        requestResetPassword({
                                                            roleLabel: '市级总管',
                                                            targetName: a.username,
                                                            action: () => resetAdminPassword(a.id),
                                                        })
                                                    }
                                                    className="text-xs text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200/70 px-2.5 py-1 rounded-full font-semibold transition-colors shrink-0 cursor-pointer"
                                                >
                                                    重置密码
                                                </button>
                                            ) : (
                                                <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold shrink-0">
                                                    当前账号
                                                </span>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                            {(!admins || admins.length === 0) && (
                                <li className="px-6 py-12 text-center text-sm text-slate-400">
                                    暂无管理员账号
                                </li>
                            )}
                        </ul>
                    </div>

                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70">
                            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <KeyRound className="w-5 h-5 text-blue-600" />
                                修改我的密码
                            </h2>
                        </div>
                        <form id="pwdForm" action={handlePasswordChange} className="p-5 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    原密码
                                </label>
                                <input
                                    name="oldRaw"
                                    required
                                    type="password"
                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    新密码
                                </label>
                                <input
                                    name="newRaw"
                                    required
                                    type="password"
                                    minLength={6}
                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    确认新密码
                                </label>
                                <input
                                    name="newRawConfirm"
                                    required
                                    type="password"
                                    minLength={6}
                                    className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                />
                            </div>
                            {pwdMsg.text && (
                                <div
                                    className={`p-3 rounded-xl text-sm font-medium ${
                                        pwdMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}
                                >
                                    {pwdMsg.text}
                                </div>
                            )}
                            <button
                                type="submit"
                                className="w-full py-2.5 rounded-xl text-white text-sm font-semibold shadow-xs bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer"
                            >
                                确认修改
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* 政务操作确认弹窗 — 统一皇家蓝 + 琥珀金顶栏（替代原生 confirm / alert） */}
            {confirmDialog && (
                <div
                    className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in"
                    onClick={() => {
                        if (!isConfirming) {
                            setConfirmDialog(null);
                            setConfirmError(null);
                        }
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label={confirmDialog.title}
                        className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden zoom-in-95"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="bg-blue-900 text-white px-6 py-4 border-b-4 border-amber-500 flex items-center justify-between">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="p-2 rounded-lg bg-white/10 text-amber-400 shrink-0">
                                    {confirmDialog.tone === 'danger' ? (
                                        <KeyRound className="w-5 h-5" />
                                    ) : (
                                        <ShieldCheck className="w-5 h-5" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-base md:text-lg font-bold truncate">
                                        {confirmDialog.title}
                                    </h3>
                                    <p className="text-xs text-blue-200 truncate">
                                        {confirmDialog.subtitle}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                aria-label="关闭弹窗"
                                disabled={isConfirming}
                                onClick={() => {
                                    setConfirmDialog(null);
                                    setConfirmError(null);
                                }}
                                className="p-1.5 rounded-full hover:bg-white/10 text-blue-200 hover:text-white transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3 flex items-center justify-between gap-2">
                                <span className="text-xs text-slate-500 font-medium shrink-0">
                                    目标对象
                                </span>
                                <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-sm font-bold text-slate-900 truncate">
                                        {confirmDialog.targetLabel}
                                    </span>
                                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold shrink-0">
                                        {confirmDialog.targetRole}
                                    </span>
                                </div>
                            </div>

                            <div
                                className={`p-3.5 rounded-xl border text-sm leading-relaxed flex items-start gap-2.5 ${
                                    confirmDialog.tone === 'danger'
                                        ? 'bg-rose-50/70 border-rose-200 text-rose-900'
                                        : confirmDialog.tone === 'amber'
                                          ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                                          : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                                }`}
                            >
                                <AlertTriangle
                                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                                        confirmDialog.tone === 'danger'
                                            ? 'text-rose-600'
                                            : confirmDialog.tone === 'amber'
                                              ? 'text-amber-600'
                                              : 'text-emerald-600'
                                    }`}
                                />
                                <span>{confirmDialog.description}</span>
                            </div>

                            {confirmError && (
                                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                                    {confirmError}
                                </div>
                            )}
                        </div>

                        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
                            <button
                                type="button"
                                disabled={isConfirming}
                                onClick={() => {
                                    setConfirmDialog(null);
                                    setConfirmError(null);
                                }}
                                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer disabled:opacity-40"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                disabled={isConfirming}
                                onClick={executeConfirmDialog}
                                className={`px-5 py-2 rounded-xl text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 ${
                                    confirmDialog.tone === 'danger'
                                        ? 'bg-rose-600 hover:bg-rose-700'
                                        : confirmDialog.tone === 'amber'
                                          ? 'bg-amber-600 hover:bg-amber-700'
                                          : 'bg-blue-600 hover:bg-blue-700'
                                }`}
                            >
                                {isConfirming ? '执行中…' : confirmDialog.confirmText}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

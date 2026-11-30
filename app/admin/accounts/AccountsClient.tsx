'use client';

import { useState, useMemo } from 'react';
import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { UserPlus, KeyRound, Building2, ShieldCheck, Search, Users, Eye, ChevronLeft, ChevronRight } from 'lucide-react';
import {
    resetManagerPassword,
    resetViewerPassword,
    resetEnterprisePassword,
    changeAdminPassword,
    resetAdminPassword,
    toggleUserActive,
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

function SubmitButton({ label = '生成账号', pendingLabel = '创建中...' }: { label?: string; pendingLabel?: string }) {
    const { pending } = useFormStatus();
    return (
        <button
            type="submit"
            disabled={pending}
            className={`w-full py-2.5 rounded-lg text-white font-medium shadow-xs transition-all cursor-pointer ${
                pending ? 'bg-blue-400 cursor-wait' : 'bg-blue-600 hover:bg-blue-700 active:scale-[0.99]'
            }`}
        >
            {pending ? pendingLabel : label}
        </button>
    );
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

    const handleToggleActive = async (user: any) => {
        const nextState = !user.is_active;
        const actionLabel = nextState ? '启用' : '停用';
        if (!confirm(`确定要${actionLabel}账号 ${user.username} 吗？`)) return;
        try {
            await toggleUserActive(user.id, nextState);
            router.refresh();
        } catch (err: any) {
            alert(`${actionLabel}失败: ${err.message}`);
        }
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

    return (
        <div className="space-y-6">
            {/* Tab Bar — 明快皇家蓝配色 */}
            <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200/70">
                {tabs.map((tab) => {
                    const Icon = tab.icon;
                    const count = tabCounts[tab.key] || 0;
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setActiveTab(tab.key)}
                            className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                                activeTab === tab.key
                                    ? 'bg-white text-blue-950 shadow-xs border border-slate-100'
                                    : 'text-slate-600 hover:text-blue-900 hover:bg-white/50'
                            }`}
                        >
                            <Icon className="w-4 h-4" />
                            <span>{tab.label}</span>
                            <span
                                className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                                    activeTab === tab.key
                                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                        : 'bg-slate-200 text-slate-600'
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
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="p-5 border-b border-slate-100 bg-slate-50/80">
                            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <Eye className="w-5 h-5 text-blue-600" />
                                新增领导/部门决策查阅账号
                            </h2>
                            <p className="text-sm text-slate-500 mt-1">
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
                                    placeholder="例如: leader_office"
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">
                                    部门或岗位说明
                                </label>
                                <input
                                    name="desc"
                                    type="text"
                                    placeholder="例如: 市委办 / 市人社局领导查阅"
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                            </div>
                            {viewerMsg.text && (
                                <div
                                    className={`p-3 rounded-lg text-sm ${
                                        viewerMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-100'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                    }`}
                                >
                                    {viewerMsg.text}
                                </div>
                            )}
                            <SubmitButton label="生成决策查阅账号" pendingLabel="创建中..." />
                        </form>
                    </div>

                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="p-5 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between">
                            <h3 className="font-bold text-slate-900">决策查阅账号列表 ({viewers?.length || 0})</h3>
                            <span className="text-xs px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                                全站只读权限
                            </span>
                        </div>
                        <ul className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                            {viewers?.map((v: any) => (
                                <li
                                    key={v.id}
                                    className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                                >
                                    <div className="min-w-0">
                                        <p className="font-semibold text-slate-900 flex items-center gap-2">
                                            <span className="truncate">{v.username}</span>
                                            <span
                                                className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                                    v.is_active
                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                                                }`}
                                            >
                                                {v.is_active ? '启用中' : '已停用'}
                                            </span>
                                        </p>
                                        <p className="text-xs text-slate-500 mt-1" suppressHydrationWarning>
                                            {v.last_login
                                                ? `最后登录: ${formatLoginTime(v.last_login, '尚未登录')}`
                                                : '尚未登录'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => handleToggleActive(v)}
                                            className={`text-xs px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                                                v.is_active
                                                    ? 'text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                                                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                                            }`}
                                        >
                                            {v.is_active ? '停用' : '启用'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                if (confirm(`确定要将查阅账号 ${v.username} 的密码重置为 123456 吗？`)) {
                                                    try {
                                                        await resetViewerPassword(v.id);
                                                        alert('密码已成功重置为 123456');
                                                    } catch (e: any) {
                                                        alert('重置失败: ' + e.message);
                                                    }
                                                }
                                            }}
                                            className="text-xs text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer"
                                        >
                                            重置密码
                                        </button>
                                    </div>
                                </li>
                            ))}
                            {(!viewers || viewers.length === 0) && (
                                <li className="p-8 text-center text-sm text-slate-500">
                                    暂无决策查阅账号，请在左侧按需创建
                                </li>
                            )}
                        </ul>
                    </div>
                </div>
            )}

            {/* Tab 1: Specialist Managers */}
            {activeTab === 'managers' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="p-5 border-b border-slate-100 bg-slate-50/80">
                            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <UserPlus className="w-5 h-5 text-blue-600" />
                                新增乡镇填报专员
                            </h2>
                            <p className="text-sm text-slate-500 mt-1">创建可分配管辖企业的乡镇专干管理账号</p>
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
                                    placeholder="例如: town_yuekou"
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                            </div>
                            {actionMsg.text && (
                                <div
                                    className={`p-3 rounded-lg text-sm ${
                                        actionMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-100'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                    }`}
                                >
                                    {actionMsg.text}
                                </div>
                            )}
                            <SubmitButton label="生成专员账号" pendingLabel="创建中..." />
                        </form>
                    </div>

                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="p-5 border-b border-slate-100 bg-slate-50/80">
                            <h3 className="font-bold text-slate-900">专员列表 ({managers?.length || 0})</h3>
                        </div>
                        <ul className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                            {managers?.map((m: any) => (
                                <li
                                    key={m.id}
                                    className="p-4 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                                >
                                    <div>
                                        <p className="font-semibold text-slate-900 flex items-center gap-2">
                                            <span>{m.username}</span>
                                            <span
                                                className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                                    m.is_active
                                                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                                                }`}
                                            >
                                                {m.is_active ? '启用中' : '已停用'}
                                            </span>
                                        </p>
                                        <p className="text-xs text-slate-500 mt-1" suppressHydrationWarning>
                                            {m.last_login
                                                ? `最后登录: ${formatLoginTime(m.last_login, '尚未登录')}`
                                                : '尚未登录'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => handleToggleActive(m)}
                                            className={`text-xs px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                                                m.is_active
                                                    ? 'text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                                                    : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                                            }`}
                                        >
                                            {m.is_active ? '停用' : '启用'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                if (confirm(`确定要将专员 ${m.username} 的密码重置为 123456 吗？`)) {
                                                    try {
                                                        await resetManagerPassword(m.id);
                                                        alert('密码已成功重置为 123456');
                                                    } catch (e: any) {
                                                        alert('重置失败: ' + e.message);
                                                    }
                                                }
                                            }}
                                            className="text-xs text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2.5 py-1.5 rounded-md font-medium transition-colors shrink-0 cursor-pointer"
                                        >
                                            重置密码
                                        </button>
                                    </div>
                                </li>
                            ))}
                            {(!managers || managers.length === 0) && (
                                <li className="p-6 text-center text-sm text-slate-500">暂无专员账号</li>
                            )}
                        </ul>
                    </div>
                </div>
            )}

            {/* Tab 2: Enterprise Accounts */}
            {activeTab === 'enterprises' && (
                <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
                    <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center bg-slate-50/80 gap-3">
                        <h3 className="font-semibold text-slate-800">企业登录账号总览</h3>
                        <div className="relative w-full sm:w-80">
                            <input
                                type="text"
                                placeholder="搜索企业名称或账号..."
                                className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none bg-white"
                                value={entSearch}
                                onChange={(e) => {
                                    setEntSearch(e.target.value);
                                    setEntPage(1);
                                }}
                            />
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        </div>
                    </div>
                    <div className="overflow-x-auto max-h-[600px]">
                        <table className="w-full text-left text-sm whitespace-nowrap">
                            <thead className="bg-slate-50/80 sticky top-0 z-10 shadow-xs backdrop-blur">
                                <tr>
                                    <th className="px-6 py-3 font-medium text-slate-500">企业名称</th>
                                    <th className="px-6 py-3 font-medium text-slate-500">登录账号</th>
                                    <th className="px-6 py-3 font-medium text-slate-500">状态</th>
                                    <th className="px-6 py-3 font-medium text-slate-500">最后登录</th>
                                    <th className="px-6 py-3 font-medium text-slate-500 w-28">操作</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {paginatedEnterprises.map((e: any) => (
                                    <tr key={e.id} className="hover:bg-slate-50 transition-colors">
                                        <td className="px-6 py-4 font-medium text-slate-900">{e.companyName}</td>
                                        <td className="px-6 py-4 text-slate-600 font-mono text-xs">{e.username}</td>
                                        <td className="px-6 py-4">
                                            {e.is_active ? (
                                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    启用
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200">
                                                    停用
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 text-slate-500 text-xs" suppressHydrationWarning>
                                            {formatLoginTime(e.last_login, '从未登录')}
                                        </td>
                                        <td className="px-6 py-4">
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    if (confirm(`确定将 ${e.companyName} 的企业密码重置为 123456 吗？`)) {
                                                        try {
                                                            await resetEnterprisePassword(e.id);
                                                            alert(`${e.companyName} 的密码已重置为 123456`);
                                                        } catch (err: any) {
                                                            alert('重置失败: ' + err.message);
                                                        }
                                                    }
                                                }}
                                                className="text-xs text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer"
                                            >
                                                重置密码
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {filteredEnterprises.length === 0 && (
                                    <tr>
                                        <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                                            {entSearch ? '无匹配结果' : '暂无企业账号'}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                    <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                            共 {enterprises?.length || 0} 个企业账号，匹配 {filteredEnterprises.length} 条
                            {filteredEnterprises.length > 0 &&
                                `（当前第 ${(safeEntPage - 1) * ENT_PAGE_SIZE + 1}–${Math.min(
                                    safeEntPage * ENT_PAGE_SIZE,
                                    filteredEnterprises.length
                                )} 条）`}
                        </span>
                        {entTotalPages > 1 && (
                            <div className="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    disabled={safeEntPage <= 1}
                                    onClick={() => setEntPage((p) => Math.max(1, p - 1))}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium"
                                >
                                    <ChevronLeft className="w-3.5 h-3.5" /> 上一页
                                </button>
                                <span className="px-2 font-semibold text-slate-700 tabular-nums">
                                    {safeEntPage} / {entTotalPages}
                                </span>
                                <button
                                    type="button"
                                    disabled={safeEntPage >= entTotalPages}
                                    onClick={() => setEntPage((p) => Math.min(entTotalPages, p + 1))}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer font-medium"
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
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="p-5 border-b border-slate-100 bg-slate-50/80">
                            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <ShieldCheck className="w-5 h-5 text-blue-600" />
                                新增市级总管
                            </h2>
                            <p className="text-sm text-slate-500 mt-1">创建拥有全站系统管理权限的超管账号</p>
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
                                    placeholder="例如: admin_li"
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                            </div>
                            {adminActionMsg.text && (
                                <div
                                    className={`p-3 rounded-lg text-sm ${
                                        adminActionMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-100'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                    }`}
                                >
                                    {adminActionMsg.text}
                                </div>
                            )}
                            <SubmitButton label="创建管理员账号" pendingLabel="创建中..." />
                            <p className="text-xs text-slate-400 leading-relaxed">
                                初始密码为 123456，建议登录后及时前往个人中心或本页右侧修改密码。
                            </p>
                        </form>
                    </div>

                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="p-5 border-b border-slate-100 bg-slate-50/80">
                            <h3 className="font-bold text-slate-900 flex items-center gap-2">
                                市级总管列表 ({admins?.length || 0})
                            </h3>
                        </div>
                        <ul className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
                            {admins?.map((a: any) => {
                                const isCurrent = a.id === currentUserId || a.username === currentUsername;
                                return (
                                    <li
                                        key={a.id}
                                        className="p-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
                                    >
                                        <div>
                                            <p className="font-medium text-slate-900 flex items-center gap-2">
                                                {a.username}
                                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                                                    市级总管
                                                </span>
                                            </p>
                                            <p className="text-xs text-slate-500 mt-0.5" suppressHydrationWarning>
                                                {a.last_login
                                                    ? `最后登录: ${formatLoginTime(a.last_login, '从未登录')}`
                                                    : '从未登录'}
                                            </p>
                                        </div>
                                        {!isCurrent ? (
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    if (confirm(`确定要将管理员 ${a.username} 的密码重置为 123456 吗？`)) {
                                                        try {
                                                            await resetAdminPassword(a.id);
                                                            alert('密码已成功重置为 123456');
                                                        } catch (e: any) {
                                                            alert('重置失败: ' + e.message);
                                                        }
                                                    }
                                                }}
                                                className="text-xs text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2.5 py-1.5 rounded-md font-medium transition-colors shrink-0 cursor-pointer"
                                            >
                                                重置密码
                                            </button>
                                        ) : (
                                            <span className="text-xs px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                                                当前账号
                                            </span>
                                        )}
                                    </li>
                                );
                            })}
                            {(!admins || admins.length === 0) && (
                                <li className="p-6 text-center text-sm text-slate-500">暂无管理员账号</li>
                            )}
                        </ul>
                    </div>

                    <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                        <div className="p-5 border-b border-slate-100 bg-slate-50/80">
                            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                <KeyRound className="w-5 h-5 text-blue-600" />
                                修改我的密码
                            </h2>
                        </div>
                        <form id="pwdForm" action={handlePasswordChange} className="p-5 space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">原密码</label>
                                <input
                                    name="oldRaw"
                                    required
                                    type="password"
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">新密码</label>
                                <input
                                    name="newRaw"
                                    required
                                    type="password"
                                    minLength={6}
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-1">确认新密码</label>
                                <input
                                    name="newRawConfirm"
                                    required
                                    type="password"
                                    minLength={6}
                                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
                                />
                            </div>
                            {pwdMsg.text && (
                                <div
                                    className={`p-3 rounded-lg text-sm ${
                                        pwdMsg.type === 'error'
                                            ? 'bg-rose-50 text-rose-700 border border-rose-100'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                                    }`}
                                >
                                    {pwdMsg.text}
                                </div>
                            )}
                            <button
                                type="submit"
                                className="w-full py-2.5 rounded-lg text-white font-medium shadow-xs bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer"
                            >
                                确认修改
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

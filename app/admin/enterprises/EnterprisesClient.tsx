'use client';

import { useState, useCallback, useTransition, useMemo, useEffect } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import {
    Search,
    Plus,
    Edit2,
    ChevronLeft,
    ChevronRight,
    X,
    CheckCircle2,
    Building2,
} from 'lucide-react';
import { updateEnterpriseData } from './actions';
import { useFormStatus } from 'react-dom';
import { GovSelect, GovSelectOption } from '@/components/ui/GovSelect';
import { PolicyBadge } from '@/components/ui/GovPrimitives';
import {
    TIANMEN_TOWNS,
    INDUSTRY_POLICY_ORDER,
    mergeStandardOptions,
    getIndustryPolicyMeta,
} from '@/lib/constants';

function SubmitButton({
    pendingStr = '保存中…',
    defaultStr = '确认创建',
    disabled = false,
}: {
    pendingStr?: string;
    defaultStr?: string;
    disabled?: boolean;
}) {
    const { pending } = useFormStatus();
    const isDisabled = pending || disabled;
    return (
        <button
            type="submit"
            disabled={isDisabled}
            className={`px-5 py-2 rounded-xl text-white text-sm font-semibold transition-colors cursor-pointer ${
                isDisabled
                    ? 'bg-blue-400 cursor-not-allowed'
                    : 'bg-blue-600 hover:bg-blue-700 shadow-xs'
            }`}
        >
            {pending ? pendingStr : defaultStr}
        </button>
    );
}

export default function EnterprisesClient({
    initialData,
    managers,
    totalCount,
    currentPage,
    searchTerm,
    selectedTown = '全部',
    selectedIndustry = '全部',
    townCounts = {},
    industryCounts = {},
    createAction,
}: {
    initialData: any[];
    managers: any[];
    totalCount: number;
    currentPage: number;
    searchTerm: string;
    selectedTown?: string;
    selectedIndustry?: string;
    townCounts?: Record<string, number>;
    industryCounts?: Record<string, number>;
    createAction: any;
}) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const [isPending, startTransition] = useTransition();

    const [searchInput, setSearchInput] = useState(searchTerm);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [newTown, setNewTown] = useState('');
    const [newIndustry, setNewIndustry] = useState('');
    const [addError, setAddError] = useState('');
    const [statusBanner, setStatusBanner] = useState<string | null>(null);

    const pageSize = 15;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const startIdx = totalCount > 0 ? (currentPage - 1) * pageSize + 1 : 0;
    const endIdx = Math.min(currentPage * pageSize, totalCount);

    // Edit Modal State
    const [editingCompany, setEditingCompany] = useState<any>(null);
    const [editPayload, setEditPayload] = useState<any>({});
    const [editError, setEditError] = useState('');
    const [isEditSaving, setIsEditSaving] = useState(false);

    useEffect(() => {
        if (!editingCompany && !isAddModalOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (editingCompany) setEditingCompany(null);
                if (isAddModalOpen) setIsAddModalOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [editingCompany, isAddModalOpen]);

    const buildQuery = useCallback(
        (updates: Record<string, string | null>) => {
            const params = new URLSearchParams(searchParams.toString());
            Object.entries(updates).forEach(([k, v]) => {
                if (!v || v === '全部') {
                    params.delete(k);
                } else {
                    params.set(k, v);
                }
            });
            const qs = params.toString();
            return qs ? `${pathname}?${qs}` : pathname;
        },
        [pathname, searchParams]
    );

    const handleSearch = (e: React.FormEvent) => {
        e.preventDefault();
        startTransition(() => {
            router.push(buildQuery({ search: searchInput.trim() || null, page: '1' }));
        });
    };

    const handleFilterSelect = (key: 'town' | 'industry', val: string) => {
        startTransition(() => {
            router.push(buildQuery({ [key]: val === '全部' ? null : val, page: '1' }));
        });
    };

    const handleClearAllFilters = () => {
        setSearchInput('');
        startTransition(() => {
            router.push(pathname);
        });
    };

    const handlePageChange = (newPage: number) => {
        if (newPage >= 1 && newPage <= totalPages) {
            startTransition(() => {
                router.push(buildQuery({ page: String(newPage) }));
            });
        }
    };

    // Filter bar options (real DB counts)
    const filterTownOptions = useMemo<GovSelectOption[]>(() => {
        const allCount = Object.values(townCounts).reduce((s, n) => s + n, 0);
        const activeTowns = Object.keys(townCounts).sort(
            (a, b) => (townCounts[b] || 0) - (townCounts[a] || 0)
        );
        return [
            { value: '全部', label: '全部乡镇', count: allCount },
            ...activeTowns.map((t) => ({ value: t, label: t, count: townCounts[t] })),
        ];
    }, [townCounts]);

    const filterIndustryOptions = useMemo<GovSelectOption[]>(() => {
        const allCount = Object.values(industryCounts).reduce((s, n) => s + n, 0);
        const ordered = mergeStandardOptions(
            INDUSTRY_POLICY_ORDER,
            Object.keys(industryCounts)
        ).filter((ind) => (industryCounts[ind] || 0) > 0);
        return [
            { value: '全部', label: '全部行业', count: allCount },
            ...ordered.map((ind) => {
                const policy = getIndustryPolicyMeta(ind);
                return {
                    value: ind,
                    label: ind,
                    count: industryCounts[ind],
                    badge: policy?.tag,
                    badgeClass: policy?.badgeClass,
                };
            }),
        ];
    }, [industryCounts]);

    // Full standard + dynamic options for Add / Edit Modals
    const modalTownOptions = useMemo<GovSelectOption[]>(() => {
        const merged = mergeStandardOptions(TIANMEN_TOWNS, Object.keys(townCounts));
        return merged.map((t) => ({
            value: t,
            label: t,
            count: townCounts[t],
        }));
    }, [townCounts]);

    const modalIndustryOptions = useMemo<GovSelectOption[]>(() => {
        const merged = mergeStandardOptions(INDUSTRY_POLICY_ORDER, Object.keys(industryCounts));
        return merged.map((ind) => {
            const policy = getIndustryPolicyMeta(ind);
            return {
                value: ind,
                label: ind,
                badge: policy?.tag,
                badgeClass: policy?.badgeClass,
            };
        });
    }, [industryCounts]);

    const managerSelectOptions = useMemo<GovSelectOption[]>(() => {
        return [
            { value: '', label: '全局开放 / 未单独指派' },
            ...(managers || []).map((m: any) => ({ value: m.id, label: m.username })),
        ];
    }, [managers]);

    const handleEditSave = async () => {
        setEditError('');
        setIsEditSaving(true);
        try {
            await updateEnterpriseData(editingCompany.id, editPayload);
            setStatusBanner(`已成功更新「${editPayload.name}」的企业档案与账号信息`);
            setEditingCompany(null);
            router.refresh();
        } catch (err: any) {
            setEditError(err.message || '保存失败');
        } finally {
            setIsEditSaving(false);
        }
    };

    const hasActiveFilter =
        Boolean(searchTerm) || selectedTown !== '全部' || selectedIndustry !== '全部';

    return (
        <div className="space-y-5">
            {statusBanner && (
                <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium">
                    <span className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        {statusBanner}
                    </span>
                    <button
                        type="button"
                        aria-label="关闭提示"
                        onClick={() => setStatusBanner(null)}
                        className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            {/* Top Filter & Action Toolbar */}
            <div className="bg-white px-4 py-3.5 rounded-2xl border border-slate-100 shadow-xs flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                    <form
                        onSubmit={handleSearch}
                        className="relative flex items-center gap-2 min-w-[240px] flex-1 max-w-sm"
                    >
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4 pointer-events-none" />
                            <input
                                type="text"
                                placeholder="搜索企业名称或 HR 手机号…"
                                className="w-full pl-9 pr-4 py-2 min-h-[40px] text-sm bg-slate-50/90 hover:bg-white focus:bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all outline-none text-slate-900 placeholder:text-slate-400"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                            />
                        </div>
                        <button
                            type="submit"
                            className="px-3.5 py-2 min-h-[40px] bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-slate-700 rounded-xl border border-slate-200 transition-colors cursor-pointer shrink-0"
                        >
                            检索
                        </button>
                    </form>

                    <GovSelect
                        ariaLabel="按乡镇筛选企业"
                        value={selectedTown}
                        onChange={(val) => handleFilterSelect('town', val)}
                        options={filterTownOptions}
                        highlightActive
                        searchPlaceholder="搜索乡镇…"
                        minMenuWidth={200}
                        className="w-[155px]"
                    />

                    <GovSelect
                        ariaLabel="按行业筛选企业"
                        value={selectedIndustry}
                        onChange={(val) => handleFilterSelect('industry', val)}
                        options={filterIndustryOptions}
                        highlightActive
                        searchable={false}
                        minMenuWidth={225}
                        className="w-[175px]"
                    />

                    {hasActiveFilter && (
                        <button
                            type="button"
                            onClick={handleClearAllFilters}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold transition-colors cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                            清空筛选
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => {
                        setNewTown('');
                        setNewIndustry('');
                        setAddError('');
                        setIsAddModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors text-sm font-semibold shadow-xs cursor-pointer shrink-0 whitespace-nowrap"
                >
                    <Plus className="w-4 h-4" />
                    新增企业
                </button>
            </div>

            {/* Unified Enterprise Table */}
            <div className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[880px] text-sm border-collapse whitespace-nowrap">
                        <thead className="bg-slate-50 border-b border-slate-200">
                            <tr>
                                <th className="px-5 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    企业名称
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    所属乡镇
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    所属行业
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    联系人
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    HR 手机（账号）
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    责任专员
                                </th>
                                <th className="px-4 py-3.5 text-left text-xs md:text-sm font-semibold text-slate-700 bg-slate-50">
                                    账号状态
                                </th>
                                <th className="px-4 py-3.5 text-center text-xs md:text-sm font-semibold text-slate-700 bg-slate-50 w-28">
                                    操作
                                </th>
                            </tr>
                        </thead>
                        <tbody
                            className={`divide-y divide-slate-100 transition-opacity ${
                                isPending ? 'opacity-60 pointer-events-none' : 'opacity-100'
                            }`}
                        >
                            {initialData.map((comp) => (
                                <tr
                                    key={comp.id}
                                    className="hover:bg-blue-50/40 transition-colors"
                                >
                                    <td className="px-5 py-3.5 font-semibold text-slate-900">
                                        {comp.name}
                                    </td>
                                    <td className="px-4 py-3.5 text-slate-700">
                                        {comp.town || '—'}
                                    </td>
                                    <td className="px-4 py-3.5 text-slate-700">
                                        <div className="flex items-center gap-1.5">
                                            <span>{comp.industry || '—'}</span>
                                            <PolicyBadge industry={comp.industry} />
                                        </div>
                                    </td>
                                    <td className="px-4 py-3.5 text-slate-700">
                                        {comp.contact_person || '—'}
                                    </td>
                                    <td className="gov-num px-4 py-3.5 font-mono text-slate-700">
                                        {comp.contact_phone || (
                                            <span className="text-slate-400 font-sans">未设置</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3.5">
                                        <span className="inline-flex items-center px-2.5 py-0.5 bg-slate-100 text-slate-700 border border-slate-200/80 rounded-md text-xs font-medium">
                                            {comp.manager_username}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3.5">
                                        {comp.auth ? (
                                            comp.auth.is_active ? (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                    正常
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                                    停用
                                                </span>
                                            )
                                        ) : (
                                            <span className="text-slate-400 text-xs">无账号</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setEditError('');
                                                setEditingCompany(comp);
                                                setEditPayload({
                                                    name: comp.name,
                                                    town: comp.town || '',
                                                    industry: comp.industry || '',
                                                    contact_person: comp.contact_person || '',
                                                    contact_phone: comp.contact_phone || '',
                                                    manager_id: comp.manager_id || '',
                                                    is_active: comp.auth?.is_active ?? true,
                                                });
                                            }}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
                                            title="变更企业档案与联系人"
                                        >
                                            <Edit2 className="w-3.5 h-3.5 shrink-0" /> 变更
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {initialData.length === 0 && (
                                <tr>
                                    <td
                                        colSpan={8}
                                        className="px-6 py-14 text-center text-slate-400 text-sm"
                                    >
                                        当前筛选条件下暂无匹配的企业档案记录
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Unified Pagination Footer */}
                <div className="px-4 md:px-5 py-3 bg-slate-50/90 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs md:text-sm text-slate-600">
                    <div>
                        共匹配 <strong className="gov-num text-slate-900">{totalCount}</strong> 家企业
                        {totalCount > 0 && (
                            <span>
                                ，当前显示第{' '}
                                <strong className="gov-num text-slate-800">
                                    {startIdx}–{endIdx}
                                </strong>{' '}
                                家（每页 {pageSize} 家）
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => handlePageChange(currentPage - 1)}
                            disabled={currentPage <= 1 || isPending}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs font-medium transition-colors"
                        >
                            <ChevronLeft className="w-3.5 h-3.5" /> 上一页
                        </button>
                        <span className="gov-num px-2.5 text-xs font-semibold text-slate-700">
                            {currentPage} / {totalPages}
                        </span>
                        <button
                            type="button"
                            onClick={() => handlePageChange(currentPage + 1)}
                            disabled={currentPage >= totalPages || isPending}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer text-xs font-medium transition-colors"
                        >
                            下一页 <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>
            </div>

            {/* 编辑企业档案 Modal — 统一皇家蓝 + 琥珀金顶栏 */}
            {editingCompany && (
                <div
                    className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in"
                    onClick={() => setEditingCompany(null)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="编辑企业档案"
                        className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] zoom-in-95"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="bg-blue-900 text-white px-6 py-4 border-b-4 border-amber-500 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="p-2 rounded-lg bg-white/10 text-amber-400 shrink-0">
                                    <Edit2 className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-base md:text-lg font-bold">编辑企业档案</h3>
                                    <p className="text-xs text-blue-200 truncate">
                                        {editingCompany.name}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                aria-label="关闭弹窗"
                                onClick={() => setEditingCompany(null)}
                                className="p-1.5 rounded-full hover:bg-white/10 text-blue-200 hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 overflow-y-auto flex-1">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="md:col-span-2">
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        企业全称
                                    </label>
                                    <input
                                        type="text"
                                        value={editPayload.name}
                                        onChange={(e) =>
                                            setEditPayload({ ...editPayload, name: e.target.value })
                                        }
                                        className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        所属乡镇
                                    </label>
                                    <GovSelect
                                        ariaLabel="编辑所属乡镇"
                                        value={editPayload.town || ''}
                                        onChange={(val) =>
                                            setEditPayload({ ...editPayload, town: val })
                                        }
                                        options={modalTownOptions}
                                        placeholder="请选择所属乡镇"
                                        searchPlaceholder="搜索乡镇…"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        所属行业
                                    </label>
                                    <GovSelect
                                        ariaLabel="编辑所属行业"
                                        value={editPayload.industry || ''}
                                        onChange={(val) =>
                                            setEditPayload({ ...editPayload, industry: val })
                                        }
                                        options={modalIndustryOptions}
                                        placeholder="请选择所属行业"
                                        searchable={false}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        联系人姓名
                                    </label>
                                    <input
                                        type="text"
                                        value={editPayload.contact_person}
                                        onChange={(e) =>
                                            setEditPayload({
                                                ...editPayload,
                                                contact_person: e.target.value,
                                            })
                                        }
                                        className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        HR 手机号（登录账号）
                                    </label>
                                    <input
                                        type="tel"
                                        maxLength={11}
                                        value={editPayload.contact_phone}
                                        onChange={(e) =>
                                            setEditPayload({
                                                ...editPayload,
                                                contact_phone: e.target.value.replace(/\D/g, ''),
                                            })
                                        }
                                        className="gov-num w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm font-mono text-slate-900"
                                    />
                                    <p className="text-xs text-amber-700 mt-1">
                                        修改手机号将同步更新该企业的登录账号用户名
                                    </p>
                                </div>
                                <div className="md:col-span-2 pt-4 border-t border-slate-100 mt-2">
                                    <h4 className="text-sm font-bold text-slate-800 mb-3">
                                        系统授权管理
                                    </h4>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-100">
                                        <div>
                                            <label className="block text-sm font-medium text-slate-700 mb-1">
                                                指派填报管辖专员
                                            </label>
                                            <GovSelect
                                                ariaLabel="指派管辖专员"
                                                value={editPayload.manager_id || ''}
                                                onChange={(val) =>
                                                    setEditPayload({
                                                        ...editPayload,
                                                        manager_id: val || null,
                                                    })
                                                }
                                                options={managerSelectOptions}
                                                searchable={managerSelectOptions.length > 8}
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-sm font-medium text-slate-700 mb-1">
                                                企业账号状态
                                            </label>
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={Boolean(editPayload.is_active)}
                                                className="flex items-center mt-2.5 cursor-pointer gap-2.5"
                                                onClick={() =>
                                                    setEditPayload({
                                                        ...editPayload,
                                                        is_active: !editPayload.is_active,
                                                    })
                                                }
                                            >
                                                <div
                                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                                        editPayload.is_active
                                                            ? 'bg-emerald-500'
                                                            : 'bg-slate-300'
                                                    }`}
                                                >
                                                    <span
                                                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                                            editPayload.is_active
                                                                ? 'translate-x-6'
                                                                : 'translate-x-1'
                                                        }`}
                                                    />
                                                </div>
                                                <span
                                                    className={`text-sm font-medium ${
                                                        editPayload.is_active
                                                            ? 'text-emerald-700'
                                                            : 'text-slate-500'
                                                    }`}
                                                >
                                                    {editPayload.is_active
                                                        ? '启用（正常填报）'
                                                        : '停用（冻结禁登）'}
                                                </span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                {editError && (
                                    <div className="md:col-span-2 text-rose-700 bg-rose-50 p-3 rounded-xl text-sm border border-rose-200 font-medium">
                                        {editError}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="px-6 py-4 bg-slate-50 flex justify-end gap-3 border-t border-slate-100 shrink-0">
                            <button
                                type="button"
                                onClick={() => setEditingCompany(null)}
                                className="px-4 py-2 text-slate-600 hover:text-slate-900 text-sm font-medium transition-colors cursor-pointer"
                            >
                                取消
                            </button>
                            <button
                                type="button"
                                onClick={handleEditSave}
                                disabled={
                                    isEditSaving ||
                                    !editPayload.name ||
                                    !editPayload.town ||
                                    !editPayload.contact_phone ||
                                    editPayload.contact_phone.length !== 11
                                }
                                className="px-5 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-xs"
                            >
                                {isEditSaving ? '保存中…' : '确认保存变更'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 新增企业档案 Modal — 统一皇家蓝 + 琥珀金顶栏 */}
            {isAddModalOpen && (
                <div
                    className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in"
                    onClick={() => setIsAddModalOpen(false)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="新增企业档案"
                        className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] zoom-in-95"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="bg-blue-900 text-white px-6 py-4 border-b-4 border-amber-500 flex items-center justify-between shrink-0">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="p-2 rounded-lg bg-white/10 text-amber-400 shrink-0">
                                    <Building2 className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-base md:text-lg font-bold">新增企业档案</h3>
                                    <p className="text-xs text-blue-200 truncate">
                                        录入重点企业并自动生成直报登录账号
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                aria-label="关闭弹窗"
                                onClick={() => setIsAddModalOpen(false)}
                                className="p-1.5 rounded-full hover:bg-white/10 text-blue-200 hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form
                            className="flex flex-col flex-1 min-h-0"
                            action={async (formData) => {
                                setAddError('');
                                if (!newTown || !newIndustry) {
                                    setAddError('请选择企业所属乡镇与所属行业');
                                    return;
                                }
                                const result = await createAction(null, formData);
                                if (result?.error) {
                                    setAddError(result.error);
                                } else if (result?.success) {
                                    setStatusBanner(result.message || '新增企业档案成功');
                                    setIsAddModalOpen(false);
                                    router.refresh();
                                }
                            }}
                        >
                            <div className="p-6 space-y-4 overflow-y-auto flex-1">
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        企业全称 <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        name="name"
                                        required
                                        type="text"
                                        className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                        placeholder="例如：湖北某某服饰有限公司"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        所属乡镇 <span className="text-rose-500">*</span>
                                    </label>
                                    <GovSelect
                                        name="town"
                                        required
                                        ariaLabel="新增企业所属乡镇"
                                        value={newTown}
                                        onChange={setNewTown}
                                        options={modalTownOptions}
                                        placeholder="请选择所属乡镇"
                                        searchPlaceholder="搜索乡镇…"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        所属行业 <span className="text-rose-500">*</span>
                                    </label>
                                    <GovSelect
                                        name="industry"
                                        required
                                        ariaLabel="新增企业所属行业"
                                        value={newIndustry}
                                        onChange={setNewIndustry}
                                        options={modalIndustryOptions}
                                        placeholder="请选择所属行业"
                                        searchable={false}
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        联系人姓名 <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        name="contactPerson"
                                        required
                                        type="text"
                                        className="w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm text-slate-900"
                                        placeholder="例如：张经理"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 mb-1">
                                        HR 手机号（作为系统登录账号）{' '}
                                        <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        name="contactPhone"
                                        required
                                        type="tel"
                                        maxLength={11}
                                        pattern="\d{11}"
                                        title="请输入11位手机号码"
                                        className="gov-num w-full px-3.5 py-2 border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none text-sm font-mono text-slate-900"
                                        placeholder="11位手机号"
                                    />
                                </div>
                                {addError && (
                                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                                        {addError}
                                    </div>
                                )}
                                <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-100">
                                    <p className="text-xs text-blue-800 leading-relaxed">
                                        保存后系统将以该手机号自动创建登录账号，初始密码为{' '}
                                        <strong className="font-mono">123456</strong>
                                        ，请提醒企业 HR 及时修改密码。
                                    </p>
                                </div>
                            </div>
                            <div className="px-6 py-4 bg-slate-50 flex justify-end gap-3 border-t border-slate-100 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setIsAddModalOpen(false)}
                                    className="px-4 py-2 text-slate-600 text-sm font-medium hover:text-slate-900 cursor-pointer"
                                >
                                    取消
                                </button>
                                <SubmitButton disabled={!newTown || !newIndustry} />
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

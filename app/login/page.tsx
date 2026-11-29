'use client';

import { useActionState } from 'react';
import { authenticateForm } from './actions';
import { Landmark, KeyRound, Loader2, ArrowLeft, UserCheck } from 'lucide-react';
import Link from 'next/link';

const initialState = {
    error: '',
};

export default function LoginPage() {
    const [state, formAction, isPending] = useActionState(authenticateForm, initialState);

    return (
        <div className="min-h-screen flex flex-col justify-center items-center bg-[#F8FAFC] p-4">
            <div className="w-full max-w-md mb-4">
                <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 text-xs md:text-sm font-medium text-slate-500 hover:text-blue-600 transition-colors"
                >
                    <ArrowLeft className="w-4 h-4" />
                    返回全市监测大盘
                </Link>
            </div>

            <div className="max-w-md w-full bg-white rounded-2xl shadow-lg overflow-hidden border border-slate-100">
                <div className="bg-blue-900 px-6 py-8 text-center text-white border-b-4 border-amber-500">
                    <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center mx-auto mb-4 text-blue-950 shadow-sm">
                        <Landmark className="w-6 h-6 stroke-[2.2]" />
                    </div>
                    <p className="text-xs font-semibold tracking-wider text-amber-300 mb-1">
                        天门市劳动就业管理局
                    </p>
                    <h1 className="text-xl md:text-2xl font-bold tracking-tight">
                        企业用工监测直报与管理端
                    </h1>
                    <p className="text-blue-100/90 text-xs mt-1.5">
                        支持重点企业联络员月度直报及市、乡镇管理员审核调度
                    </p>
                </div>

                <div className="p-6 md:p-8">
                    <form action={formAction} className="space-y-5">
                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-2">
                                登录账号
                            </label>
                            <div className="relative">
                                <input
                                    type="text"
                                    name="username"
                                    required
                                    autoComplete="username"
                                    className="w-full min-h-[46px] pl-4 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-colors text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal"
                                    placeholder="请输入手机号或管理员账号"
                                    disabled={isPending}
                                />
                                <UserCheck className="absolute right-3.5 top-3.5 w-4 h-4 text-slate-400" />
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm font-medium text-slate-700 mb-2">
                                登录密码
                            </label>
                            <div className="relative">
                                <input
                                    type="password"
                                    name="password"
                                    required
                                    autoComplete="current-password"
                                    className="w-full min-h-[46px] pl-4 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-colors text-slate-900 font-semibold placeholder:text-slate-400 placeholder:font-normal"
                                    placeholder="请输入密码"
                                    disabled={isPending}
                                />
                                <KeyRound className="absolute right-3.5 top-3.5 w-4 h-4 text-slate-400" />
                            </div>
                        </div>

                        {state?.error && (
                            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-100 text-rose-600 text-sm font-medium">
                                {state.error}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isPending}
                            className="w-full min-h-[46px] bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-4 rounded-xl transition-colors flex justify-center items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed shadow-xs cursor-pointer"
                        >
                            {isPending ? (
                                <>
                                    <Loader2 className="w-5 h-5 animate-spin" />
                                    正在核验身份…
                                </>
                            ) : (
                                '登录系统'
                            )}
                        </button>
                    </form>

                    <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-400 leading-relaxed">
                        如遗忘直报账号密码或需变更企业联络员，请联系辖区就业服务机构或管理员重置。
                    </div>
                </div>
            </div>
        </div>
    );
}

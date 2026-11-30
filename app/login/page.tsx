'use client';

import { Suspense, useActionState } from 'react';
import { useSearchParams } from 'next/navigation';
import { authenticateForm } from './actions';
import { KeyRound, Loader2, UserCheck, ShieldCheck } from 'lucide-react';

const initialState = {
    error: '',
};

function LoginFormBody() {
    const searchParams = useSearchParams();
    const redirectParam = searchParams.get('redirect') || '';
    const [state, formAction, isPending] = useActionState(authenticateForm, initialState);

    return (
        <form action={formAction} className="space-y-5">
            <input type="hidden" name="redirect" value={redirectParam} />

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

            <div className="flex items-start gap-2.5 bg-blue-50/70 border border-blue-100 rounded-xl px-3.5 py-2.5">
                <input
                    id="rememberMe"
                    name="rememberMe"
                    type="checkbox"
                    defaultChecked
                    className="mt-0.5 h-4 w-4 rounded border-blue-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                />
                <label htmlFor="rememberMe" className="text-xs text-slate-600 leading-relaxed cursor-pointer select-none">
                    <span className="font-semibold text-blue-900 block">本设备 30 天内保持登录</span>
                    <span className="text-slate-500">政务决策及管理账号可生效 30 天，企业直报端默认保持 12 小时安全会话</span>
                </label>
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
                    '安全登录系统'
                )}
            </button>
        </form>
    );
}

export default function LoginPage() {
    return (
        <div className="min-h-screen flex flex-col justify-center items-center bg-[#F8FAFC] p-4">
            <div className="w-full max-w-md mb-4 flex items-center justify-between text-xs text-slate-500 px-1">
                <span className="inline-flex items-center gap-1.5 font-medium text-blue-900">
                    <ShieldCheck className="w-4 h-4 text-amber-500" />
                    政务监测与企业直报统一认证入口
                </span>
                <span>天门市就业局</span>
            </div>

            <div className="max-w-md w-full bg-white rounded-2xl shadow-lg overflow-hidden border border-slate-100">
                <div className="bg-blue-900 px-6 py-8 text-center text-white border-b-4 border-amber-500">
                    <div className="w-14 h-14 rounded-xl bg-white p-2 flex items-center justify-center mx-auto mb-4 shadow-md ring-2 ring-amber-400/50">
                        <img
                            src="/logo-employment.png"
                            alt="天门市劳动就业管理局标志"
                            className="w-full h-full object-contain"
                        />
                    </div>
                    <p className="text-xs font-semibold tracking-wider text-amber-300 mb-1">
                        天门市劳动就业管理局
                    </p>
                    <h1 className="text-xl md:text-2xl font-bold tracking-tight">
                        天门市企业用工时序监测平台
                    </h1>
                    <p className="text-blue-100/90 text-xs mt-1.5">
                        请登录查看全景监测大盘、政策分析或填报企业月度用工报表
                    </p>
                </div>

                <div className="p-6 md:p-8">
                    <Suspense
                        fallback={
                            <div className="py-10 text-center text-sm text-slate-400">
                                正在加载登录表单…
                            </div>
                        }
                    >
                        <LoginFormBody />
                    </Suspense>

                    <div className="mt-6 pt-5 border-t border-slate-100 text-center text-xs text-slate-500 leading-relaxed">
                        如遗忘密码或需变更企业联络员，请联系辖区就业服务机构或系统管理员重置。
                    </div>
                </div>
            </div>
        </div>
    );
}

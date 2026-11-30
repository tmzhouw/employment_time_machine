'use client';

import { Suspense, useActionState, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { authenticateForm } from './actions';
import { KeyRound, Loader2, User, ShieldCheck, Eye, EyeOff } from 'lucide-react';

const initialState = {
    error: '',
};

function LoginFormBody() {
    const searchParams = useSearchParams();
    const redirectParam = searchParams.get('redirect') || '';
    const [state, formAction, isPending] = useActionState(authenticateForm, initialState);
    const [showPassword, setShowPassword] = useState(false);

    return (
        <form action={formAction} className="space-y-4">
            <input type="hidden" name="redirect" value={redirectParam} />

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    登录账号
                </label>
                <div className="relative group">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#1e3a5f] transition-colors pointer-events-none" />
                    <input
                        type="text"
                        name="username"
                        required
                        autoComplete="username"
                        className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/75 hover:bg-slate-50 focus:bg-white focus:ring-2 focus:ring-[#1e3a5f]/15 focus:border-[#2c5282] outline-none transition-all text-sm text-slate-800 font-medium placeholder:text-slate-400 placeholder:font-normal"
                        placeholder="请输入手机号或管理员账号"
                        disabled={isPending}
                    />
                </div>
            </div>

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    登录密码
                </label>
                <div className="relative group">
                    <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-[#1e3a5f] transition-colors pointer-events-none" />
                    <input
                        type={showPassword ? 'text' : 'password'}
                        name="password"
                        required
                        autoComplete="current-password"
                        className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/75 hover:bg-slate-50 focus:bg-white focus:ring-2 focus:ring-[#1e3a5f]/15 focus:border-[#2c5282] outline-none transition-all text-sm text-slate-800 font-medium placeholder:text-slate-400 placeholder:font-normal"
                        placeholder="请输入登录密码"
                        disabled={isPending}
                    />
                    <button
                        type="button"
                        tabIndex={-1}
                        aria-label={showPassword ? '隐藏密码' : '显示密码'}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                    >
                        {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                        ) : (
                            <Eye className="w-4 h-4" />
                        )}
                    </button>
                </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
                <label
                    htmlFor="rememberMe"
                    className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer select-none"
                >
                    <input
                        id="rememberMe"
                        name="rememberMe"
                        type="checkbox"
                        defaultChecked
                        className="h-4 w-4 rounded border-slate-300 accent-[#1e3a5f] cursor-pointer"
                    />
                    <span>本设备保持登录</span>
                </label>
                <span className="text-[11px] text-slate-400">
                    政务端 30 天 · 企业端 12 小时
                </span>
            </div>

            {state?.error && (
                <div className="p-3 rounded-xl bg-rose-50/90 border border-rose-200/80 text-rose-600 text-xs sm:text-sm font-medium">
                    {state.error}
                </div>
            )}

            <div className="pt-1.5">
                <button
                    type="submit"
                    disabled={isPending}
                    className="w-full min-h-[46px] bg-gradient-to-r from-[#1e3a5f] to-[#2c5282] hover:from-[#18304f] hover:to-[#23436b] text-white text-sm font-semibold py-2.5 px-4 rounded-xl transition-all flex justify-center items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed shadow-[0_6px_16px_-4px_rgba(30,58,95,0.28)] cursor-pointer"
                >
                    {isPending ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            正在核验身份…
                        </>
                    ) : (
                        '安全登录系统'
                    )}
                </button>
            </div>
        </form>
    );
}

export default function LoginPage() {
    return (
        <div
            className="min-h-screen relative flex flex-col justify-center items-center p-4 overflow-hidden"
            style={{
                background:
                    'radial-gradient(ellipse at 50% 18%, rgba(44, 82, 130, 0.08) 0%, rgba(59, 130, 246, 0.03) 42%, transparent 72%), linear-gradient(180deg, #eef4fc 0%, #f4f7fc 55%, #f8fafc 100%)',
            }}
        >
            <div className="max-w-[420px] w-full bg-white/95 backdrop-blur-sm rounded-2xl shadow-[0_14px_40px_-12px_rgba(30,58,95,0.12)] border border-slate-200/80 overflow-hidden">
                {/* 通透纯白品牌头 */}
                <div className="pt-9 pb-6 px-7 sm:px-9 text-center">
                    <div className="w-[60px] h-[60px] rounded-2xl bg-white p-2.5 flex items-center justify-center mx-auto mb-4 shadow-[0_4px_14px_rgba(30,58,95,0.08)] border border-slate-100">
                        <img
                            src="/logo-employment.png"
                            alt="天门市劳动就业管理局标志"
                            className="w-full h-full object-contain"
                        />
                    </div>
                    <p className="text-xs font-medium tracking-widest text-slate-500 mb-1.5">
                        天门市劳动就业管理局
                    </p>
                    <h1 className="text-xl sm:text-[22px] font-bold tracking-tight text-[#1e3a5f]">
                        天门市企业用工时序监测平台
                    </h1>
                    <p className="text-slate-400 text-xs mt-1.5">
                        全景用工监测 · 产业政策研判 · 企业月度直报
                    </p>
                    <div className="mt-6 h-px bg-gradient-to-r from-transparent via-slate-200/90 to-transparent" />
                </div>

                {/* 登录表单主体 */}
                <div className="px-7 sm:px-9 pb-8">
                    <Suspense
                        fallback={
                            <div className="py-10 text-center text-sm text-slate-400">
                                正在加载登录表单…
                            </div>
                        }
                    >
                        <LoginFormBody />
                    </Suspense>

                    <div className="mt-6 pt-4 border-t border-slate-100 text-center text-xs text-slate-400 leading-relaxed">
                        如遗忘密码或需变更企业联络员，请联系辖区就业服务机构或管理员重置。
                    </div>
                </div>
            </div>

            <div className="mt-5 inline-flex items-center gap-1.5 text-xs text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-[#2c5282]/75" />
                <span>政务监测与企业直报统一认证入口</span>
            </div>
        </div>
    );
}

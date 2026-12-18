'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import type { GraduateAnalytics, GraduateRecord } from '@/lib/graduate-schema';
import type { GraduateStorageMode } from '@/lib/graduate-db';
import { GraduateDashboardClient } from '@/components/Graduate/GraduateDashboardClient';

interface GraduateShareClientProps {
  initialAuthenticated: boolean;
  initialAnalytics?: GraduateAnalytics;
  initialRecords?: GraduateRecord[];
  initialStorageMode?: GraduateStorageMode;
  initialHasTemplate?: boolean;
}

export function GraduateShareClient({
  initialAuthenticated,
  initialAnalytics,
  initialRecords,
  initialStorageMode = 'local-json',
  initialHasTemplate = false,
}: GraduateShareClientProps) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [analytics, setAnalytics] = useState<GraduateAnalytics | null>(initialAnalytics ?? null);
  const [records, setRecords] = useState<GraduateRecord[]>(initialRecords ?? []);
  const [storageMode, setStorageMode] = useState<GraduateStorageMode>(initialStorageMode);
  const [hasTemplate, setHasTemplate] = useState<boolean>(initialHasTemplate);

  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!passwordInput.trim()) {
      setErrorMsg('请输入访问密码');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/graduate/view/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || '访问密码不正确，请重试');
      }

      setPasswordInput('');
      setLoadingData(true);
      const dataRes = await fetch('/api/graduate/view/data', { cache: 'no-store' });
      const payload = await dataRes.json().catch(() => ({}));
      if (!dataRes.ok) {
        throw new Error(payload?.error || '加载毕业生回访数据失败');
      }

      setAnalytics(payload.analytics);
      setRecords(payload.records ?? []);
      if (payload.storageMode) setStorageMode(payload.storageMode);
      if (typeof payload.hasTemplate === 'boolean') setHasTemplate(payload.hasTemplate);
      setAuthenticated(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '验证失败，请稍后重试');
    } finally {
      setSubmitting(false);
      setLoadingData(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/graduate/view/logout', { method: 'POST' });
    } finally {
      setAuthenticated(false);
      setAnalytics(null);
      setRecords([]);
    }
  };

  if (!authenticated || !analytics) {
    return (
      <div className="min-h-screen bg-[#F3F6FA] flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-3xl bg-white border border-[#D8E2EE] shadow-[0_14px_40px_-14px_rgba(27,90,166,0.16)] p-7 sm:p-9">
          <div className="w-12 h-12 rounded-2xl bg-[#EAF2FC] border border-[#C5DAF2] flex items-center justify-center mb-5">
            <Lock className="w-6 h-6 text-[#1B5AA6]" />
          </div>

          <p className="text-xs font-semibold tracking-[0.16em] text-[#2E74C9] mb-1.5">
            天门市人力资源和社会保障局 · 就业局实时看板
          </p>
          <h1 className="font-editorial text-2xl font-bold text-[#16253A] mb-2">
            2026届高校毕业生回访数据查阅
          </h1>
          <p className="text-xs text-[#64788F] leading-relaxed mb-6">
            请输入访问密码查看全市 2026 届高校毕业生电话回访实时进度、就业去向分布、困难毕业生帮扶进展，以及一键下载「黄色列已无损回填」的就业局原版 Excel。
          </p>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="graduate-view-password"
                className="block text-xs font-medium text-[#3F536A] mb-1.5"
              >
                访问密码
              </label>
              <div className="relative">
                <input
                  id="graduate-view-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="请输入访问密码"
                  className="w-full rounded-xl border border-[#C6D5E6] bg-[#F8FAFC] px-4 py-3 pr-11 text-[15px] text-[#16253A] focus:border-[#1B5AA6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B5AA6]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6A7E94] hover:text-[#1B5AA6] p-1 cursor-pointer"
                  aria-label="切换密码显示"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errorMsg && (
                <p className="mt-2 text-xs text-[#c43d3b] font-medium">{errorMsg}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || loadingData}
              className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#1B5AA6] text-white text-sm font-semibold hover:bg-[#144684] disabled:opacity-60 transition-colors shadow-sm cursor-pointer"
            >
              {submitting || loadingData ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{loadingData ? '正在加载实时回访数据...' : '正在验证...'}</span>
                </>
              ) : (
                <span>进入实时看板</span>
              )}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#E5EDF6] flex items-center justify-between text-xs text-[#6E8197]">
            <Link
              href="/graduate-call"
              className="inline-flex items-center gap-1 text-[#1B5AA6] hover:underline font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>前往坐席回访入口</span>
            </Link>
            <span>实时汇总 · 无损回填原表</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen print:min-h-0 bg-[#F3F6FA] print:bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 print:max-w-none print:p-0">
        <GraduateDashboardClient
          mode="share"
          initialAnalytics={analytics}
          initialRecords={records}
          initialStorageMode={storageMode}
          initialHasTemplate={hasTemplate}
          onShareLogout={handleLogout}
        />
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import {
  SURVEY_TITLE,
  type StoredResponseRecord,
  type SurveyAnalytics,
} from '@/lib/survey-schema';
import type { SurveySyncStatus } from '@/lib/survey-sync';
import { SurveyAdminClient } from '@/app/admin/survey/SurveyAdminClient';

interface SurveyShareClientProps {
  initialAuthenticated: boolean;
  initialAnalytics?: SurveyAnalytics;
  initialResponses?: StoredResponseRecord[];
  initialStorageMode?: 'postgres' | 'supabase' | 'local-json';
  initialSyncStatus?: SurveySyncStatus;
}

export function SurveyShareClient({
  initialAuthenticated,
  initialAnalytics,
  initialResponses,
  initialStorageMode = 'local-json',
  initialSyncStatus,
}: SurveyShareClientProps) {
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [analytics, setAnalytics] = useState<SurveyAnalytics | null>(initialAnalytics ?? null);
  const [responses, setResponses] = useState<StoredResponseRecord[]>(initialResponses ?? []);
  const [storageMode, setStorageMode] = useState(initialStorageMode);
  const [syncStatus, setSyncStatus] = useState<SurveySyncStatus | undefined>(initialSyncStatus);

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
      const res = await fetch('/api/survey/share/login', {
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
      const dataRes = await fetch('/api/survey/share/data', { cache: 'no-store' });
      const payload = await dataRes.json().catch(() => ({}));
      if (!dataRes.ok) {
        throw new Error(payload?.error || '加载调研数据失败');
      }

      setAnalytics(payload.analytics);
      setResponses(payload.responses ?? []);
      if (payload.storageMode) setStorageMode(payload.storageMode);
      if (payload.syncStatus) setSyncStatus(payload.syncStatus);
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
      await fetch('/api/survey/share/logout', { method: 'POST' });
    } finally {
      setAuthenticated(false);
      setAnalytics(null);
      setResponses([]);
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
            天门市人力资源和社会保障局 · 调研统计看板
          </p>
          <h1 className="font-editorial text-2xl font-bold text-[#16253A] mb-2">
            调研统计数据查阅
          </h1>
          <p className="text-xs text-[#64788F] leading-relaxed mb-6">
            {SURVEY_TITLE}。请输入访问密码查看实时统计图表、AI 意见研判要点、导出 Excel/CSV/PDF 报告及下载官方扫码海报。
          </p>

          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="share-password"
                className="block text-xs font-medium text-[#3F536A] mb-1.5"
              >
                访问密码
              </label>
              <div className="relative">
                <input
                  id="share-password"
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
                  <span>{loadingData ? '正在加载调研数据...' : '正在验证...'}</span>
                </>
              ) : (
                <span>进入统计看板</span>
              )}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#E5EDF6] flex items-center justify-between text-xs text-[#6E8197]">
            <Link
              href="/survey"
              className="inline-flex items-center gap-1 text-[#1B5AA6] hover:underline font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回问卷填报页</span>
            </Link>
            <span>实时统计 · 仅供内部查阅</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen print:min-h-0 bg-[#F3F6FA] print:bg-white">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 print:max-w-none print:p-0">
        <SurveyAdminClient
          mode="share"
          initialAnalytics={analytics}
          initialResponses={responses}
          initialStorageMode={storageMode}
          initialSyncStatus={syncStatus}
          onShareLogout={handleLogout}
        />
      </div>
    </div>
  );
}

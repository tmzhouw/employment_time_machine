'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  Send,
} from 'lucide-react';
import {
  SURVEY_INTRO_BODY,
  SURVEY_INTRO_SALUTATION,
  SURVEY_OUTRO,
  SURVEY_QUESTIONS,
  SURVEY_SECTIONS,
  getVisibleDisplayNumberMap,
  getVisibleQuestions,
  isQuestionAnswered,
  isQuestionVisible,
  isSectionVisible,
  validateAndSanitizeSubmission,
  type SurveyAnswers,
  type SurveyOtherTexts,
} from '@/lib/survey-schema';
import { QuestionCard } from '@/components/Survey/QuestionCard';

const BANNER_URL = '/images/tianmen-city.jpg';
const DRAFT_STORAGE_KEY = 'tm_survey_2026_draft_v1';

interface SubmittedReceipt {
  receiptCode: string;
  submittedAt: string;
  durationSeconds: number;
}

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, seconds)} 秒`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `${mins} 分 ${secs} 秒` : `${mins} 分钟`;
}

export function SurveyFormClient() {
  const [answers, setAnswers] = useState<SurveyAnswers>({});
  const [otherTexts, setOtherTexts] = useState<SurveyOtherTexts>({});
  const [missingIds, setMissingIds] = useState<Set<string>>(new Set());
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toastState, setToastState] = useState<ToastState | null>(null);

  const draftRestoredRef = useRef(false);
  const startedAtRef = useRef<number>(Date.now());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToastState({ type, message });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastState(null), 3800);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Restore saved draft on client mount (avoids SSR hydration mismatch)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          answers?: SurveyAnswers;
          otherTexts?: SurveyOtherTexts;
        };
        if (parsed.answers && typeof parsed.answers === 'object') {
          setAnswers(parsed.answers);
        }
        if (parsed.otherTexts && typeof parsed.otherTexts === 'object') {
          setOtherTexts(parsed.otherTexts);
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      draftRestoredRef.current = true;
    }
  }, []);

  // Auto-save draft so switching out of WeChat won't lose progress
  useEffect(() => {
    if (!draftRestoredRef.current || receipt) return;
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ answers, otherTexts, updatedAt: Date.now() })
      );
    } catch {
      // ignore quota/private mode errors
    }
  }, [answers, otherTexts, receipt]);

  const visibleQuestions = useMemo(() => getVisibleQuestions(answers), [answers]);
  const displayNumberMap = useMemo(() => getVisibleDisplayNumberMap(answers), [answers]);

  const requiredVisibleQuestions = useMemo(
    () => visibleQuestions.filter((q) => q.required),
    [visibleQuestions]
  );

  const answeredRequiredCount = useMemo(
    () => requiredVisibleQuestions.filter((q) => isQuestionAnswered(q, answers)).length,
    [requiredVisibleQuestions, answers]
  );

  const progressPct =
    requiredVisibleQuestions.length > 0
      ? Math.round((answeredRequiredCount / requiredVisibleQuestions.length) * 100)
      : 0;

  const clearErrorFor = (questionId: string) => {
    setMissingIds((prev) => {
      if (!prev.has(questionId)) return prev;
      const next = new Set(prev);
      next.delete(questionId);
      return next;
    });
  };

  const handleSelectSingle = (questionId: string, code: string) => {
    setAnswers((prev) => {
      const next: SurveyAnswers = { ...prev, [questionId]: code };
      if (questionId === 'q11' && !['C', 'D', 'E'].includes(code)) {
        delete next.q13;
      }
      if (questionId === 'q12') {
        if (code !== 'A') {
          for (const id of ['q15', 'q16', 'q17', 'q18', 'q19']) delete next[id];
        }
        if (code !== 'B') {
          for (const id of ['q20', 'q21', 'q22', 'q23', 'q24']) delete next[id];
        }
      }
      return next;
    });

    if (questionId === 'q11' && !['C', 'D', 'E'].includes(code)) {
      setOtherTexts((prev) => {
        if (!prev.q13) return prev;
        const copy = { ...prev };
        delete copy.q13;
        return copy;
      });
    }
    clearErrorFor(questionId);
  };

  const handleToggleMultiple = (questionId: string, code: string) => {
    setAnswers((prev) => {
      const current = Array.isArray(prev[questionId]) ? (prev[questionId] as string[]) : [];
      const exists = current.includes(code);
      const updated = exists ? current.filter((c) => c !== code) : [...current, code];
      return { ...prev, [questionId]: updated };
    });
    clearErrorFor(questionId);
  };

  const handleChangeTextarea = (questionId: string, text: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: text }));
    clearErrorFor(questionId);
  };

  const handleChangeOtherText = (questionId: string, text: string) => {
    setOtherTexts((prev) => ({ ...prev, [questionId]: text }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validation = validateAndSanitizeSubmission(answers, otherTexts);
    if (!validation.valid) {
      setMissingIds(new Set(validation.missingQuestionIds));
      const firstMissingId = validation.missingQuestionIds[0];
      const firstDisplayNum = displayNumberMap[firstMissingId];
      showToast(
        'error',
        `您还有 ${validation.missingQuestionIds.length} 道必答题未完成，已为您定位至第 ${firstDisplayNum ?? ''} 题`
      );
      const el = document.getElementById(`question-${firstMissingId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    const durationSeconds = Math.max(
      1,
      Math.round((Date.now() - startedAtRef.current) / 1000)
    );

    setSubmitting(true);
    try {
      const res = await fetch('/api/survey/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: validation.sanitizedAnswers,
          otherTexts: validation.sanitizedOtherTexts,
          durationSeconds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || '提交失败，请检查网络后重试');
      }

      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
      setReceipt({
        receiptCode: data.receiptCode,
        submittedAt: data.submittedAt,
        durationSeconds: data.durationSeconds,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('success', '问卷提交成功，感谢您的积极参与！');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '提交失败，请检查网络后重试';
      showToast('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartNewResponse = () => {
    setAnswers({});
    setOtherTexts({});
    setMissingIds(new Set());
    setReceipt(null);
    startedAtRef.current = Date.now();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toastBanner = toastState ? (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md animate-in slide-in-from-top-2">
      <div
        className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm font-medium ${
          toastState.type === 'success'
            ? 'bg-[#EEF6FF] border-[#B6D4F4] text-[#144684]'
            : 'bg-[#FFF5F5] border-[#F4C2C2] text-[#B83232]'
        }`}
      >
        {toastState.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 shrink-0 text-[#1B5AA6]" />
        ) : (
          <AlertCircle className="w-4 h-4 shrink-0 text-[#C43D3B]" />
        )}
        <span className="leading-snug">{toastState.message}</span>
      </div>
    </div>
  ) : null;

  if (receipt) {
    const formattedTime = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(receipt.submittedAt));

    return (
      <div className="min-h-screen bg-[#F3F6FA] flex flex-col">
        {toastBanner}
        <div className="relative h-44 sm:h-52 w-full overflow-hidden bg-[#1B5AA6]">
          <img
            src={BANNER_URL}
            alt="湖北省天门市城市与茶经楼实景风光"
            className="w-full h-full object-cover object-center opacity-70"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#103A6E]/60 via-[#1B5AA6]/65 to-[#F3F6FA]" />
        </div>

        <main className="flex-1 w-full max-w-[640px] mx-auto px-4 -mt-20 pb-16 relative z-10">
          <div className="bg-white rounded-3xl border border-[#DCE5F0] shadow-[0_14px_40px_-14px_rgba(27,90,166,0.18)] p-7 sm:p-10 text-center animate-in slide-in-from-bottom-4">
            <div className="w-16 h-16 rounded-2xl bg-[#EAF2FC] border border-[#C5DAF2] flex items-center justify-center mx-auto mb-5">
              <CheckCircle2 className="w-9 h-9 text-[#1B5AA6]" />
            </div>

            <p className="text-xs font-semibold tracking-[0.18em] text-[#2E74C9] uppercase mb-2">
              调研答卷已安全归档
            </p>
            <h1 className="font-editorial text-2xl sm:text-[26px] font-bold text-[#16253A] mb-3">
              提交成功，感谢您的支持！
            </h1>
            <p className="text-[15px] text-[#4B5F77] leading-relaxed max-w-md mx-auto">
              {SURVEY_OUTRO}
            </p>

            <div className="mt-7 rounded-2xl bg-[#F5F8FC] border border-[#DFE8F2] p-5 text-left space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#687C92]">匿名回执编号</span>
                <span className="font-mono font-semibold text-[#1B5AA6] tracking-wide">
                  {receipt.receiptCode}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#687C92]">提交时间</span>
                <span className="text-[#213247] tabular-nums">{formattedTime}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#687C92]">本次用时</span>
                <span className="text-[#213247] tabular-nums">
                  {formatDuration(receipt.durationSeconds)}
                </span>
              </div>
            </div>

            <p className="mt-5 text-xs text-[#778A9F] leading-relaxed">
              您提交的信息仅用于天门市人力资源和社会保障局返乡就业创业统计分析与政策优化，无商业用途。
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartNewResponse}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#C2D4E8] bg-white text-sm font-medium text-[#1B5AA6] hover:bg-[#EEF4FC] transition-colors w-full sm:w-auto cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>为家人/同行再填一份</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F6FA] flex flex-col">
      {toastBanner}

      {/* Editorial Hero Banner */}
      <header className="relative overflow-hidden bg-[#1B5AA6] text-white">
        <img
          src={BANNER_URL}
          alt="天门市茶经楼与城区全景风光"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0D315E]/68 via-[#174E91]/72 to-[#0E3361]/88" />

        <div className="relative z-10 max-w-[740px] mx-auto px-4 sm:px-6 pt-9 pb-12 sm:pt-12 sm:pb-14">
          <div className="inline-flex items-center gap-2.5 mb-4">
            <span className="w-1 h-4 rounded-full bg-[#e7ca8b]" />
            <span className="text-xs sm:text-[13px] tracking-[0.16em] text-[#f2d89f] font-semibold">
              天门市人力资源和社会保障局
            </span>
          </div>

          <h1 className="font-editorial text-[23px] sm:text-[30px] font-bold leading-snug tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.28)]">
            2026年度天门市外出务工经商人员
            <br className="hidden sm:block" />
            返乡就业创业意愿情况调查问卷
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-white/90">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/20 border border-white/20 backdrop-blur-xs">
              <Clock className="w-3.5 h-3.5 text-[#f2d89f]" />
              填写约需 2–3 分钟
            </span>
          </div>
        </div>
      </header>

      {/* Sticky Progress Bar */}
      <div className="sticky top-0 z-30 bg-[#F3F6FA]/92 backdrop-blur-md border-b border-[#DCE5F0]">
        <div className="max-w-[740px] mx-auto px-4 sm:px-6 py-2.5">
          <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
            <span className="text-[#4A5E76] font-medium truncate">
              天门市人社局 · 填写进度
            </span>
            <span className="shrink-0 font-semibold text-[#1B5AA6] tabular-nums">
              已答 {answeredRequiredCount} / {requiredVisibleQuestions.length} 题（{progressPct}%）
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#DCE5F0] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#1B5AA6] via-[#2E74C9] to-[#c58b32] transition-all duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Editorial Questionnaire Form */}
      <main className="flex-1 w-full max-w-[740px] mx-auto px-4 sm:px-6 pt-5 pb-16">
        {/* Official Salutation & Intro Card */}
        <section className="rounded-2xl bg-white border border-[#DCE5F0] shadow-[0_2px_14px_-6px_rgba(27,90,166,0.08)] p-5 sm:p-7 mb-7 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#1B5AA6] via-[#2E74C9] to-[#c58b32]" />
          <p className="font-editorial text-[16px] font-semibold text-[#1B5AA6] mb-2.5">
            {SURVEY_INTRO_SALUTATION}
          </p>
          <p className="text-[14.5px] sm:text-[15px] text-[#3C4F66] leading-[1.85] indent-7">
            {SURVEY_INTRO_BODY}
          </p>
        </section>

        <form onSubmit={handleSubmit} noValidate className="space-y-8">
          {SURVEY_SECTIONS.map((section) => {
            if (!isSectionVisible(section.id, answers)) return null;
            const sectionQuestions = SURVEY_QUESTIONS.filter(
              (q) => q.sectionId === section.id && isQuestionVisible(q.id, answers)
            );
            if (sectionQuestions.length === 0) return null;

            const isBranchSection = section.id === 's4' || section.id === 's5';

            return (
              <section key={section.id} className="space-y-4 animate-in">
                {/* Section Title Ribbon */}
                <div className="flex items-end justify-between gap-3 pt-2 pb-1 border-b border-[#D4DFEC]">
                  <div className="flex items-center gap-3">
                    <span
                      className={
                        isBranchSection
                          ? 'w-1.5 h-7 rounded-full bg-[#c58b32]'
                          : 'w-1.5 h-7 rounded-full bg-[#1B5AA6]'
                      }
                    />
                    <div>
                      <h2 className="font-editorial text-[18px] sm:text-[20px] font-bold text-[#16253A] tracking-wide">
                        {section.roman}、{section.title}
                      </h2>
                      {section.subtitle && (
                        <p className="text-xs text-[#9c6b1c] mt-0.5 font-medium">
                          {section.subtitle}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="text-xs text-[#71849A] tabular-nums shrink-0 pb-0.5">
                    共 {sectionQuestions.length} 题
                  </span>
                </div>

                {/* Questions inside Section */}
                <div className="space-y-4">
                  {sectionQuestions.map((q) => (
                    <div key={q.id} className="animate-in">
                      <QuestionCard
                        question={q}
                        displayNumber={displayNumberMap[q.id] ?? q.number}
                        value={answers[q.id]}
                        otherText={otherTexts[q.id] ?? ''}
                        hasError={missingIds.has(q.id)}
                        onSelectSingle={(code) => handleSelectSingle(q.id, code)}
                        onToggleMultiple={(code) => handleToggleMultiple(q.id, code)}
                        onChangeTextarea={(text) => handleChangeTextarea(q.id, text)}
                        onChangeOtherText={(text) => handleChangeOtherText(q.id, text)}
                      />
                    </div>
                  ))}
                </div>
              </section>
            );
          })}

          {/* Outro & Submit Card */}
          <div className="rounded-2xl bg-white border border-[#D8E2EE] p-6 sm:p-7 text-center shadow-[0_4px_20px_-8px_rgba(27,90,166,0.12)]">
            <p className="text-[14.5px] text-[#455971] leading-relaxed mb-5">
              {SURVEY_OUTRO}
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto sm:min-w-[260px] inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl bg-[#1B5AA6] text-white text-[16px] font-semibold shadow-[0_8px_22px_-8px_rgba(27,90,166,0.55)] hover:bg-[#144684] active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>正在安全提交...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>确认提交问卷</span>
                </>
              )}
            </button>

            <p className="text-xs text-[#8093A8] mt-3.5">
              提交前系统将自动校验当前显示的必答题，您的作答将严格保密
            </p>
          </div>
        </form>
      </main>

      {/* Clean Official Civic Footer */}
      <footer className="border-t border-[#DCE5F0] bg-[#E9EFF6]/70 pt-6 pb-8 px-5">
        <div className="max-w-[740px] mx-auto text-center space-y-1">
          <p className="text-xs font-medium text-[#4A5E76]">
            天门市人力资源和社会保障局
          </p>
          <p className="text-[11px] text-[#71849A] leading-relaxed">
            2026年度外出务工经商人员返乡就业创业意愿情况调查
          </p>
        </div>
      </footer>
    </div>
  );
}

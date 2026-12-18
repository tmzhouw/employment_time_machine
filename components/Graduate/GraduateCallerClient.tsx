'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Headphones,
  History,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Phone,
  PhoneCall,
  PhoneForwarded,
  PhoneMissed,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {
  CALL_OUTCOME_LABELS,
  CALL_OUTCOME_OPTIONS,
  CHINA_PROVINCE_CITIES,
  CORE_SERVICE_OPTIONS,
  EMPLOYMENT_DESTINATIONS,
  EXTRA_SERVICE_OPTIONS,
  HUBEI_CITY_DISTRICTS,
  OFFICIAL_CALL_SCRIPTS,
  POLICY_INTEREST_OPTIONS,
  QUICK_EMPLOYMENT_LOCATIONS,
  QUICK_INTENTION_LOCATIONS,
  QUICK_SUCCESS_MONTHS,
  RECOMMENDATION_RESULT_OPTIONS,
  deriveEmploymentStatusFromDestination,
  getDestinationOption,
  getRecommendedDefaultServices,
  isDifficultyGraduate,
  maskIdCard,
  parseServiceContents,
  requiresJobSuccessDate,
  serializeServiceContents,
  type CallOutcome,
  type GraduateRecord,
  type ServiceContentOption,
  type WillingnessScope,
} from '@/lib/graduate-schema';

export interface CallerProgressSummary {
  totalRoster: number;
  pendingCount: number;
  retryCount: number;
  completedCount: number;
  unreachableCount: number;
  settledCount: number;
  completionRate: number;
  difficultyTotal: number;
  difficultyCompleted: number;
  difficultyRemaining: number;
  myTodayCount: number;
  myTotalHandled: number;
  myCompleted: number;
}

interface GraduateCallerClientProps {
  initialCallerName: string | null;
  initialSummary: CallerProgressSummary | null;
  initialIdCard?: string | null;
}

type BranchChoice = '' | 'EMPLOYED' | 'UNEMPLOYED';

interface FormState {
  callOutcome: CallOutcome;
  branchChoice: BranchChoice;
  employmentDestination: string;
  serviceContents: ServiceContentOption[];
  employmentProvince: string;
  employmentCity: string;
  jobSuccessDate: string;
  willingnessScope: WillingnessScope;
  jobIntentionCity: string;
  jobIntentionDistrict: string;
  jobIntention: string;
  expectedSalary: string;
  recommendationCount: string;
  recommendationResult: string;
  recommendedJobsText: string;
  jobServiceDelivered: boolean;
  trainingRecommended: boolean;
  trainingIntention: string;
  policyExplained: boolean;
  policyInterests: string[];
  contactInfo: string;
  wechatAdded: boolean;
  remarks: string;
}

function createFormFromRecord(record: GraduateRecord): FormState {
  const meta = record.followupMeta || {};
  const isDiff = isDifficultyGraduate(record.difficultyType);
  const existingOutcome: CallOutcome =
    record.callStatus === 'COMPLETED' && record.lastCallOutcome
      ? record.lastCallOutcome
      : '';
  const cleanDest =
    record.employmentDestination === '099-联系不上' ? '' : record.employmentDestination || '';
  const destOpt = cleanDest ? getDestinationOption(cleanDest) : undefined;
  const branchChoice: BranchChoice = destOpt
    ? destOpt.countsAsEmployed
      ? 'EMPLOYED'
      : destOpt.group === 'UNEMPLOYED'
        ? 'UNEMPLOYED'
        : ''
    : '';

  const existingServices = parseServiceContents(record.serviceContent, meta.serviceContents);
  const initialServices =
    existingServices.length > 0
      ? existingServices
      : cleanDest
        ? getRecommendedDefaultServices(cleanDest, isDiff)
        : [];

  return {
    callOutcome: existingOutcome,
    branchChoice,
    employmentDestination: cleanDest,
    serviceContents: initialServices,
    employmentProvince: record.employmentProvince || '',
    employmentCity: record.employmentCity || '',
    jobSuccessDate: record.jobSuccessDate || '',
    willingnessScope: meta.willingnessScope || '',
    jobIntentionCity: record.jobIntentionCity || '',
    jobIntentionDistrict: record.jobIntentionDistrict || '',
    jobIntention: record.jobIntention || '',
    expectedSalary: record.expectedSalary || '',
    recommendationCount:
      record.recommendationCount !== null && record.recommendationCount !== undefined
        ? String(record.recommendationCount)
        : '',
    recommendationResult: record.recommendationResult || '',
    recommendedJobsText: meta.recommendedJobsText || '',
    jobServiceDelivered:
      initialServices.includes('职业介绍') ||
      Boolean(meta.jobRecommended) ||
      (record.recommendationCount ?? 0) > 0,
    trainingRecommended:
      initialServices.includes('职业培训') || Boolean(meta.trainingRecommended),
    trainingIntention: meta.trainingIntention || '',
    policyExplained:
      initialServices.includes('政策宣介') || meta.policyExplained !== false,
    policyInterests: Array.isArray(meta.policyInterests) ? meta.policyInterests : [],
    contactInfo: record.contactInfo || '',
    wechatAdded: Boolean(meta.wechatAdded),
    remarks: record.remarks || '',
  };
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待首拨', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  RETRY: { label: '待二次回拨', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  COMPLETED: { label: '已回访登记', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  UNREACHABLE: { label: '联系不上', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export function GraduateCallerClient({
  initialCallerName,
  initialSummary,
  initialIdCard,
}: GraduateCallerClientProps) {
  // Login state
  const [callerName, setCallerName] = useState<string | null>(initialCallerName);
  const [loginName, setLoginName] = useState(initialCallerName || '');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Workspace state
  const [summary, setSummary] = useState<CallerProgressSummary | null>(initialSummary);
  const [currentRecord, setCurrentRecord] = useState<GraduateRecord | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [preferDifficulty, setPreferDifficulty] = useState(false);
  const [retryOnly, setRetryOnly] = useState(false);
  const [showFullIdCard, setShowFullIdCard] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showMoreWorkDests, setShowMoreWorkDests] = useState(false);
  const [showEmployedExtraServices, setShowEmployedExtraServices] = useState(false);
  const [showOptionalJobTrainingForNonSeeker, setShowOptionalJobTrainingForNonSeeker] =
    useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<GraduateRecord[]>([]);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const loadRecordIntoForm = useCallback((rec: GraduateRecord | null) => {
    setCurrentRecord(rec);
    setForm(rec ? createFormFromRecord(rec) : null);
    setShowFullIdCard(false);
    setShowHistory(false);
    setShowMoreWorkDests(false);
    setShowEmployedExtraServices(false);
    setShowOptionalJobTrainingForNonSeeker(
      Boolean(
        rec &&
          (rec.jobIntentionCity ||
            rec.jobIntention ||
            rec.followupMeta?.recommendedJobsText ||
            rec.followupMeta?.trainingIntention)
      )
    );
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleClaimNext = useCallback(
    async (opts?: { excludeIdCard?: string; silentEmpty?: boolean }) => {
      setClaiming(true);
      try {
        const res = await fetch('/api/graduate/caller/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            preferDifficulty,
            poolMode: retryOnly ? 'retry_only' : 'pending_first',
            excludeIdCard: opts?.excludeIdCard,
          }),
        });
        const data = await res.json();
        if (res.status === 401) {
          setCallerName(null);
          return;
        }
        if (!res.ok) {
          throw new Error(data.error || '领号失败');
        }
        if (data.summary) setSummary(data.summary);
        if (data.record) {
          loadRecordIntoForm(data.record);
        } else {
          loadRecordIntoForm(null);
          if (!opts?.silentEmpty) {
            showToast(
              'success',
              retryOnly
                ? '「待二次回拨」池当前已全部处理完毕！可关闭仅回拨开关继续拨打新名单。'
                : '太棒了！当前所有待回访毕业生都已处理或正由同事拨打中。'
            );
          }
        }
      } catch (err) {
        showToast('error', (err as Error).message || '领取下一位失败');
      } finally {
        setClaiming(false);
      }
    },
    [preferDifficulty, retryOnly, loadRecordIntoForm, showToast]
  );

  const handleSelectSpecific = useCallback(
    async (idCard: string) => {
      setClaiming(true);
      setSearchOpen(false);
      try {
        const res = await fetch('/api/graduate/caller/select', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idCard }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '调取档案失败');
        if (data.record) {
          loadRecordIntoForm(data.record);
          showToast('success', `已调取 ${data.record.name} 同学的回访档案`);
        }
      } catch (err) {
        showToast('error', (err as Error).message || '调取档案失败');
      } finally {
        setClaiming(false);
      }
    },
    [loadRecordIntoForm, showToast]
  );

  const initialLoadedRef = useRef(false);
  useEffect(() => {
    if (callerName && initialIdCard && !initialLoadedRef.current) {
      initialLoadedRef.current = true;
      void handleSelectSpecific(initialIdCard);
    }
  }, [callerName, initialIdCard, handleSelectSpecific]);

  useEffect(() => {
    if (!callerName || !searchOpen) return;
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const res = await fetch(
          `/api/graduate/caller/search?q=${encodeURIComponent(searchQuery.trim())}&limit=25`
        );
        const data = await res.json();
        if (res.ok && Array.isArray(data.items)) {
          setSearchResults(data.items);
        }
      } catch {
        // ignore transient search errors
      } finally {
        setSearchLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [callerName, searchQuery, searchOpen]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const res = await fetch('/api/graduate/caller/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callerName: loginName.trim(),
          password: loginPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || '登录失败');
        return;
      }
      setCallerName(data.callerName);
      setLoginPassword('');
      if (!initialIdCard) {
        setTimeout(() => {
          void handleClaimNext({ silentEmpty: true });
        }, 80);
      }
    } catch {
      setLoginError('网络异常，请稍后重试');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/graduate/caller/logout', { method: 'POST' });
    setCallerName(null);
    setCurrentRecord(null);
    setForm(null);
  };

  // Derived branch & destination flags
  const destOption = useMemo(
    () => (form?.employmentDestination ? getDestinationOption(form.employmentDestination) : undefined),
    [form?.employmentDestination]
  );

  const isConnectedOutcome =
    form?.callOutcome === 'CONNECTED_SELF' || form?.callOutcome === 'CONNECTED_FAMILY';
  const isRetryOutcome =
    form?.callOutcome === 'NO_ANSWER' ||
    form?.callOutcome === 'BUSY' ||
    form?.callOutcome === 'POWER_OFF';
  const isUnreachableOutcome =
    form?.callOutcome === 'WRONG_NUMBER' || form?.callOutcome === 'REFUSED';

  const hasChosenDestination = Boolean(destOption && destOption.group !== 'UNREACHABLE');
  const isEmployed = Boolean(destOption?.countsAsEmployed);
  const isEmployedSpecial = destOption?.group === 'EMPLOYED_SPECIAL';
  const isUnemployed = destOption?.group === 'UNEMPLOYED';
  const isActivelySeeking = form?.employmentDestination === '043-正在求职';
  const needsSuccessDate = Boolean(form && requiresJobSuccessDate(form.employmentDestination));

  const isOutOfProvince = useMemo(() => {
    if (!form) return false;
    if (isEmployed) {
      return Boolean(form.employmentProvince && !form.employmentProvince.includes('湖北'));
    }
    return form.willingnessScope === 'OUTSIDE_HUBEI';
  }, [form, isEmployed]);

  const isLocalTianmenIntention = useMemo(() => {
    if (!form) return true;
    if (!form.willingnessScope && !form.jobIntentionCity) return true;
    return (
      form.willingnessScope === 'TIANMEN' ||
      form.willingnessScope === 'FLEXIBLE' ||
      form.jobIntentionCity.includes('天门')
    );
  }, [form]);

  const updateForm = useCallback(<K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }, []);

  // Switch top-level branch (Employed vs Unemployed)
  const handleSelectBranch = (branch: BranchChoice) => {
    setForm((prev) => {
      if (!prev) return prev;
      if (prev.branchChoice === branch) return prev;
      const curOpt = prev.employmentDestination
        ? getDestinationOption(prev.employmentDestination)
        : undefined;
      const stillMatches =
        (branch === 'EMPLOYED' && curOpt?.countsAsEmployed) ||
        (branch === 'UNEMPLOYED' && curOpt?.group === 'UNEMPLOYED');
      return {
        ...prev,
        branchChoice: branch,
        employmentDestination: stillMatches ? prev.employmentDestination : '',
        serviceContents: stillMatches ? prev.serviceContents : [],
      };
    });
  };

  // Select specific destination & auto-configure branch-appropriate services
  const handleSelectDestination = (code: string) => {
    if (!currentRecord) return;
    const isDiff = isDifficultyGraduate(currentRecord.difficultyType);
    const opt = getDestinationOption(code);
    const recommendedServices = getRecommendedDefaultServices(code, isDiff);

    setForm((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        branchChoice: opt?.countsAsEmployed ? 'EMPLOYED' : 'UNEMPLOYED',
        employmentDestination: code,
        serviceContents: recommendedServices,
        policyExplained: recommendedServices.includes('政策宣介'),
        jobServiceDelivered: recommendedServices.includes('职业介绍'),
        trainingRecommended: recommendedServices.includes('职业培训'),
      };
    });
  };

  // Two-way sync toggle for any service item in F column
  const handleToggleServiceItem = (svc: ServiceContentOption, forceValue?: boolean) => {
    setForm((prev) => {
      if (!prev) return prev;
      const exists = prev.serviceContents.includes(svc);
      const nextChecked = forceValue !== undefined ? forceValue : !exists;
      const nextRaw = nextChecked
        ? [...prev.serviceContents, svc]
        : prev.serviceContents.filter((x) => x !== svc);
      const nextOrdered = parseServiceContents(null, nextRaw);

      return {
        ...prev,
        serviceContents: nextOrdered,
        policyExplained: svc === '政策宣介' ? nextChecked : prev.policyExplained,
        jobServiceDelivered: svc === '职业介绍' ? nextChecked : prev.jobServiceDelivered,
        trainingRecommended: svc === '职业培训' ? nextChecked : prev.trainingRecommended,
      };
    });
  };

  const handleTogglePolicyInterest = (item: string) => {
    setForm((prev) => {
      if (!prev) return prev;
      const exists = prev.policyInterests.includes(item);
      return {
        ...prev,
        policyInterests: exists
          ? prev.policyInterests.filter((x) => x !== item)
          : [...prev.policyInterests, item],
      };
    });
  };

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      showToast('success', `已复制号码：${phone}`);
    } catch {
      showToast('error', '复制失败，请长按号码手动复制');
    }
  };

  const handleSubmit = async (autoNext: boolean) => {
    if (!currentRecord || !form) return;
    if (!form.callOutcome) {
      showToast('error', '请先选择本次电话接通结果');
      return;
    }

    if (isConnectedOutcome) {
      if (!form.employmentDestination) {
        showToast('error', '请先选择「已就业 / 未就业」及具体就业去向（E列必填）');
        return;
      }
      if (destOption?.group === 'EMPLOYED_WORK' && (!form.employmentProvince || !form.employmentCity)) {
        showToast('error', '请填写学生已就业的省份和城市（J/K列）');
        return;
      }
      if (needsSuccessDate && !/^\d{4}-\d{2}-\d{2}$/.test(form.jobSuccessDate)) {
        showToast('error', '请点击入职月份或选择求职成功日期（Q列必填，记不清可点默认按钮）');
        return;
      }
      if (isActivelySeeking && !form.jobIntentionCity) {
        showToast('error', '正在求职的学生请填写求职意向地区（H列市）');
        return;
      }
      if (form.serviceContents.length === 0) {
        showToast('error', '请至少勾选 1 项本次提供的服务类别（F列必填）');
        return;
      }
    }

    setSubmitting(true);
    try {
      const recCountNum =
        form.recommendationCount.trim() !== '' && /^\d+$/.test(form.recommendationCount.trim())
          ? Number(form.recommendationCount.trim())
          : null;

      const keepUnemployedDetails =
        isUnemployed && (isActivelySeeking || showOptionalJobTrainingForNonSeeker);

      const payload = {
        idCard: currentRecord.idCard,
        callOutcome: form.callOutcome,
        employmentDestination: isConnectedOutcome ? form.employmentDestination : undefined,
        serviceContents: isConnectedOutcome ? form.serviceContents : undefined,
        serviceContent: isConnectedOutcome
          ? serializeServiceContents(form.serviceContents)
          : undefined,
        employmentProvince: isEmployed ? form.employmentProvince : '',
        employmentCity: isEmployed ? form.employmentCity : '',
        jobSuccessDate: needsSuccessDate ? form.jobSuccessDate : '',
        jobIntentionCity: keepUnemployedDetails ? form.jobIntentionCity : '',
        jobIntentionDistrict: keepUnemployedDetails ? form.jobIntentionDistrict : '',
        jobIntention: keepUnemployedDetails ? form.jobIntention : '',
        expectedSalary: keepUnemployedDetails ? form.expectedSalary : '',
        recommendationCount: keepUnemployedDetails ? recCountNum : null,
        recommendationResult: keepUnemployedDetails ? form.recommendationResult : '',
        contactInfo: form.contactInfo,
        remarks: form.remarks,
        followupMeta: isConnectedOutcome
          ? {
              serviceContents: form.serviceContents,
              policyExplained: form.serviceContents.includes('政策宣介') || form.policyExplained,
              policyInterests: form.policyInterests,
              willingnessScope: keepUnemployedDetails ? form.willingnessScope : '',
              jobRecommended: Boolean(
                isUnemployed &&
                  (form.serviceContents.includes('职业介绍') ||
                    form.jobServiceDelivered ||
                    form.recommendedJobsText.trim() ||
                    (recCountNum ?? 0) > 0)
              ),
              recommendedJobsText: keepUnemployedDetails ? form.recommendedJobsText.trim() : '',
              trainingRecommended: Boolean(
                isUnemployed &&
                  (form.serviceContents.includes('职业培训') || form.trainingRecommended)
              ),
              trainingIntention: keepUnemployedDetails ? form.trainingIntention.trim() : '',
              wechatAdded: form.wechatAdded,
            }
          : undefined,
      };

      const res = await fetch('/api/graduate/caller/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.status === 401) {
        setCallerName(null);
        return;
      }
      if (!res.ok) {
        throw new Error(data.error || '提交保存失败');
      }

      if (data.summary) setSummary(data.summary);

      const savedMsg = isRetryOutcome
        ? `${currentRecord.name} 已转入「待二次回拨」池`
        : isUnreachableOutcome
          ? `${currentRecord.name} 已标记为「099-联系不上」`
          : `${currentRecord.name}（${deriveEmploymentStatusFromDestination(form.employmentDestination)} · 服务:${serializeServiceContents(form.serviceContents)}）已保存`;
      showToast('success', savedMsg);

      if (autoNext) {
        await handleClaimNext({ excludeIdCard: currentRecord.idCard });
      } else if (data.record) {
        loadRecordIntoForm(data.record);
      }
    } catch (err) {
      showToast('error', (err as Error).message || '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  // ==================== LOGIN SCREEN ====================
  if (!callerName) {
    return (
      <div className="min-h-screen bg-[#F3F6FA] flex flex-col justify-center py-10 px-4">
        <div className="max-w-md w-full mx-auto">
          <div className="bg-white rounded-2xl shadow-lg border border-slate-200/80 overflow-hidden">
            <div className="bg-gradient-to-br from-[#164A8A] via-[#1B5AA6] to-[#2E74C9] px-7 py-7 text-white relative">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wider uppercase bg-white/15 px-2.5 py-1 rounded-full mb-3">
                <Headphones className="w-3.5 h-3.5" />
                天门市人社局 · 2026届高校毕业生回访专班
              </div>
              <h1 className="font-editorial text-2xl font-bold tracking-tight">
                电话回访与去向登记工作台
              </h1>
              <p className="text-blue-100/90 text-xs mt-2 leading-relaxed">
                已就业/未就业智能动态分流 · 顺着读两页标准话术 · 15分钟防撞车锁单 · 实时同步后台
              </p>
            </div>

            <form onSubmit={handleLogin} className="p-7 space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  您的姓名 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={loginName}
                  onChange={(e) => setLoginName(e.target.value)}
                  placeholder="例如：张敏（将自动填入开场话术）"
                  required
                  maxLength={20}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1B5AA6]/25 focus:border-[#1B5AA6] text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                  内部回访口令 <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="请输入管理员分发的工作口令"
                    required
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1B5AA6]/25 focus:border-[#1B5AA6] text-sm"
                  />
                </div>
              </div>

              {loginError && (
                <div className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3 rounded-xl bg-[#1B5AA6] hover:bg-[#164A8A] text-white font-semibold text-sm shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-60 cursor-pointer"
              >
                {loginLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    正在验证并进入工作台…
                  </>
                ) : (
                  <>
                    进入坐席工作台
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                系统自动记住您的姓名和登录态 7 天，支持手机或电脑随时接力拨打。
              </p>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // ==================== MAIN WORKSPACE ====================
  const commonWorkDests = EMPLOYMENT_DESTINATIONS.filter(
    (d) => d.group === 'EMPLOYED_WORK' && d.common
  );
  const extraWorkDests = EMPLOYMENT_DESTINATIONS.filter(
    (d) => d.group === 'EMPLOYED_WORK' && !d.common
  );
  const specialDests = EMPLOYMENT_DESTINATIONS.filter((d) => d.group === 'EMPLOYED_SPECIAL');
  const unemployedDests = EMPLOYMENT_DESTINATIONS.filter((d) => d.group === 'UNEMPLOYED');

  const isDiffStudent = currentRecord ? isDifficultyGraduate(currentRecord.difficultyType) : false;
  const isSuspiciousPhone =
    currentRecord &&
    (!currentRecord.phone ||
      /^130{8,}$/.test(currentRecord.phone) ||
      currentRecord.phone.length < 7);

  const provinceList = Object.keys(CHINA_PROVINCE_CITIES);
  const availableCitiesForProvince = form?.employmentProvince
    ? CHINA_PROVINCE_CITIES[form.employmentProvince] || []
    : [];
  const hubeiCities = Object.keys(HUBEI_CITY_DISTRICTS);
  const availableDistrictsForIntention = form?.jobIntentionCity
    ? HUBEI_CITY_DISTRICTS[form.jobIntentionCity] || []
    : [];

  const coreCheckedCount = form
    ? CORE_SERVICE_OPTIONS.filter((c) => form.serviceContents.includes(c.code)).length
    : 0;

  const closingScriptText = isEmployedSpecial
    ? OFFICIAL_CALL_SCRIPTS.closingSpecial
    : isEmployed
      ? OFFICIAL_CALL_SCRIPTS.closingEmployed
      : OFFICIAL_CALL_SCRIPTS.closingUnemployed;

  return (
    <div className="min-h-screen bg-[#F3F6FA] pb-28">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md animate-in fade-in slide-in-from-top-2 duration-200">
          <div
            className={`rounded-xl px-4 py-3 shadow-lg border flex items-center gap-2.5 text-sm font-medium ${
              toast.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-rose-600 text-white border-rose-500'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="flex-1">{toast.text}</span>
          </div>
        </div>
      )}

      {/* Top Official Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/80 shadow-xs">
        <div className="max-w-4xl mx-auto px-3 sm:px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#164A8A] to-[#2E74C9] text-white flex items-center justify-center shadow-xs shrink-0">
                <PhoneCall className="w-4 h-4" />
              </div>
              <div>
                <h1 className="font-editorial text-base sm:text-lg font-bold text-slate-900 leading-tight">
                  2026届高校毕业生电话回访工作台
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                  <span>
                    坐席：<strong className="text-slate-800">{callerName}</strong>
                  </span>
                  {summary && (
                    <>
                      <span>
                        今日我已拨：<strong className="text-[#1B5AA6]">{summary.myTodayCount}</strong> 人
                      </span>
                      <span>
                        总进度：
                        <strong className="text-emerald-700">
                          {summary.settledCount}/{summary.totalRoster}
                        </strong>{' '}
                        ({summary.completionRate}%)
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleClaimNext({ excludeIdCard: currentRecord?.idCard })}
                disabled={claiming}
                className="px-3.5 py-2 rounded-xl bg-[#1B5AA6] hover:bg-[#164A8A] text-white text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
              >
                {claiming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <PhoneForwarded className="w-4 h-4" />
                )}
                {currentRecord ? '换下一位' : '领取下一位'}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                title="切换坐席 / 退出"
                className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Control Bar */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-amber-50/80 border border-amber-200/80 text-amber-900 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preferDifficulty}
                  onChange={(e) => setPreferDifficulty(e.target.checked)}
                  className="rounded border-amber-400 text-[#C58B32] focus:ring-[#C58B32]"
                />
                <span>优先困难生</span>
                {summary && (
                  <span className="text-[11px] font-semibold text-amber-700">
                    (余{summary.difficultyRemaining})
                  </span>
                )}
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={retryOnly}
                  onChange={(e) => setRetryOnly(e.target.checked)}
                  className="rounded border-slate-300 text-[#1B5AA6] focus:ring-[#1B5AA6]"
                />
                <span>仅拨待回拨池</span>
                {summary && (
                  <span className="text-[11px] font-semibold text-slate-600">
                    ({summary.retryCount})
                  </span>
                )}
              </label>
            </div>

            {/* Instant Search */}
            <div ref={searchBoxRef} className="relative flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="学生回电？输姓名或手机尾号秒查…"
                className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#1B5AA6] focus:outline-none text-slate-800"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {searchOpen && (
                <div className="absolute right-0 left-0 mt-1.5 bg-white rounded-xl shadow-xl border border-slate-200 max-h-80 overflow-y-auto z-40">
                  <div className="px-3 py-2 text-[11px] text-slate-500 border-b border-slate-100 flex items-center justify-between">
                    <span>点击姓名立即调取并登记/修改</span>
                    {searchLoading && <Loader2 className="w-3 h-3 animate-spin text-[#1B5AA6]" />}
                  </div>
                  {searchResults.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-400">
                      {searchLoading ? '正在检索 2,924 名毕业生…' : '未找到匹配的同学'}
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {searchResults.map((item) => {
                        const badge = STATUS_BADGE[item.callStatus] || STATUS_BADGE.PENDING;
                        return (
                          <li key={item.idCard}>
                            <button
                              type="button"
                              onClick={() => handleSelectSpecific(item.idCard)}
                              className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50/60 transition flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-sm text-slate-900">
                                    {item.name}
                                  </span>
                                  {isDifficultyGraduate(item.difficultyType) && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-medium">
                                      困难生
                                    </span>
                                  )}
                                  <span className="text-xs text-slate-500 font-mono">
                                    {item.phone}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                  第{item.rowIndex}行 · {item.employmentDestination || '暂未登记去向'}
                                </div>
                              </div>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-full border shrink-0 ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-3 sm:px-5 pt-5 space-y-4">
        {!currentRecord || !form ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-8 sm:p-10 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 text-[#1B5AA6] mx-auto flex items-center justify-center">
              <PhoneCall className="w-8 h-8" />
            </div>
            <div>
              <h2 className="font-editorial text-xl font-bold text-slate-900">
                准备就绪，点击开始领取毕业生名单
              </h2>
              <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
                系统将自动为您分配 1 位尚未拨打的毕业生并锁定 15 分钟，避免多名同事重复拨打同一人。
              </p>
            </div>

            {summary && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto pt-2">
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <div className="text-[11px] text-slate-500">待首拨</div>
                  <div className="text-xl font-bold text-slate-900 mt-0.5">{summary.pendingCount}</div>
                </div>
                <div className="bg-amber-50/70 rounded-xl p-3 border border-amber-100">
                  <div className="text-[11px] text-amber-800">待二次回拨</div>
                  <div className="text-xl font-bold text-amber-700 mt-0.5">{summary.retryCount}</div>
                </div>
                <div className="bg-emerald-50/70 rounded-xl p-3 border border-emerald-100">
                  <div className="text-[11px] text-emerald-800">已接通登记</div>
                  <div className="text-xl font-bold text-emerald-700 mt-0.5">{summary.completedCount}</div>
                </div>
                <div className="bg-blue-50/70 rounded-xl p-3 border border-blue-100">
                  <div className="text-[11px] text-[#1B5AA6]">我今日已拨</div>
                  <div className="text-xl font-bold text-[#1B5AA6] mt-0.5">{summary.myTodayCount}</div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleClaimNext()}
              disabled={claiming}
              className="px-7 py-3.5 rounded-xl bg-[#1B5AA6] hover:bg-[#164A8A] text-white font-semibold text-sm shadow-sm inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              {claiming ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PhoneForwarded className="w-4 h-4" />
              )}
              一键领取下一位毕业生
            </button>
          </div>
        ) : (
          <>
            {/* ========== Student Profile Card ========== */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              {isDiffStudent && (
                <div className="bg-gradient-to-r from-rose-600 to-amber-600 px-4 sm:px-6 py-2 text-white text-xs font-semibold flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    重点帮扶困难毕业生：{currentRecord.difficultyType} — 系统将自动为您附勾「重点帮扶」服务标签！
                  </span>
                </div>
              )}

              <div className="p-4 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-editorial text-2xl font-bold text-slate-900">
                        {currentRecord.name}
                      </h2>
                      {currentRecord.gender && (
                        <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                          {currentRecord.gender}
                          {currentRecord.birthYear ? ` · ${currentRecord.birthYear}年生` : ''}
                        </span>
                      )}
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full border font-medium ${
                          (STATUS_BADGE[currentRecord.callStatus] || STATUS_BADGE.PENDING).cls
                        }`}
                      >
                        {(STATUS_BADGE[currentRecord.callStatus] || STATUS_BADGE.PENDING).label}
                      </span>
                      {currentRecord.callAttempts > 0 && (
                        <span className="text-xs text-slate-500">
                          已拨打 {currentRecord.callAttempts} 次
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        身份证：
                        <span className="font-mono text-slate-700">
                          {showFullIdCard ? currentRecord.idCard : maskIdCard(currentRecord.idCard)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowFullIdCard((v) => !v)}
                          className="text-slate-400 hover:text-[#1B5AA6] ml-0.5 cursor-pointer"
                          title={showFullIdCard ? '隐藏身份证' : '显示完整身份证'}
                        >
                          {showFullIdCard ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </span>
                      <span>登记来源：{currentRecord.registrationSource || '—'}</span>
                      <span>原表第 {currentRecord.rowIndex} 行</span>
                    </div>
                  </div>

                  {/* Click-to-Dial Block */}
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={currentRecord.phone ? `tel:${currentRecord.phone}` : undefined}
                      className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm sm:text-base font-mono shadow-xs inline-flex items-center justify-center gap-2 transition"
                    >
                      <Phone className="w-4 h-4" />
                      {currentRecord.phone || '无号码'}
                    </a>
                    {currentRecord.phone && (
                      <button
                        type="button"
                        onClick={() => handleCopyPhone(currentRecord.phone)}
                        className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition cursor-pointer"
                        title="复制手机号"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {currentRecord.followupMeta?.phoneUpdatedFromTownship && (
                  <div className="mt-3 text-xs text-[#164A8A] bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2 flex items-center gap-2">
                    <PhoneCall className="w-4 h-4 shrink-0 text-[#1B5AA6]" />
                    <span>
                      <strong>乡镇核查已更新号码</strong>
                      {currentRecord.followupMeta.previousPhone
                        ? `（原号：${currentRecord.followupMeta.previousPhone}）`
                        : ''}
                      {currentRecord.followupMeta.townshipName
                        ? ` · 核查单位：${currentRecord.followupMeta.townshipName}`
                        : ''}
                      {currentRecord.followupMeta.townshipNote
                        ? ` · 说明：${currentRecord.followupMeta.townshipNote}`
                        : ''}
                    </span>
                  </div>
                )}

                {isSuspiciousPhone && (
                  <div className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>
                      提示：该同学原表手机号疑似占位号码，若确认无法拨通可直接选「空号/错号」。
                    </span>
                  </div>
                )}

                {/* Previous Call History */}
                {Array.isArray(currentRecord.followupMeta?.callHistory) &&
                  currentRecord.followupMeta.callHistory.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setShowHistory((v) => !v)}
                        className="text-xs text-[#1B5AA6] font-medium inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        查看历史拨打记录（{currentRecord.followupMeta.callHistory.length}条）
                        {showHistory ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {showHistory && (
                        <div className="mt-2 space-y-1.5">
                          {currentRecord.followupMeta.callHistory.map((h, i) => (
                            <div
                              key={i}
                              className="text-xs bg-slate-50 rounded-lg px-3 py-2 border border-slate-100 flex flex-wrap items-center justify-between gap-2"
                            >
                              <span className="text-slate-700">
                                <strong>{h.callerName}</strong> ·{' '}
                                {CALL_OUTCOME_LABELS[h.outcome] || h.outcome} — {h.summary}
                              </span>
                              <span className="text-slate-400 font-mono text-[11px]">
                                {formatDateTime(h.at)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
              </div>
            </section>

            {/* ========== Step 0: Call Outcome Selector ========== */}
            <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-[#1B5AA6] text-white text-xs font-bold inline-flex items-center justify-center">
                    0
                  </span>
                  拨打与接通结果
                </h3>
                <span className="text-xs text-slate-400">未接通可 1 秒跳过，接通后动态展开问卷</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {CALL_OUTCOME_OPTIONS.map((opt) => {
                  const active = form.callOutcome === opt.code;
                  const tone =
                    opt.targetStatus === 'COMPLETED'
                      ? active
                        ? 'bg-[#1B5AA6] text-white border-[#1B5AA6] shadow-xs'
                        : 'bg-blue-50/40 text-slate-800 border-blue-200/70 hover:border-[#1B5AA6]'
                      : opt.targetStatus === 'RETRY'
                        ? active
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-amber-50/40 text-amber-900 border-amber-200/70 hover:border-amber-500'
                        : active
                          ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          : 'bg-rose-50/40 text-rose-900 border-rose-200/70 hover:border-rose-500';
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => updateForm('callOutcome', opt.code)}
                      className={`px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${tone}`}
                    >
                      <div className="text-xs sm:text-sm font-semibold flex items-center justify-between gap-1">
                        <span>{opt.shortLabel}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 leading-snug ${
                          active ? 'text-white/85' : 'text-slate-500'
                        }`}
                      >
                        {opt.targetStatus === 'COMPLETED'
                          ? '展开动态话术问卷'
                          : opt.targetStatus === 'RETRY'
                            ? '转入待回拨池'
                            : '填099-联系不上'}
                      </div>
                    </button>
                  );
                })}
              </div>

              {(isRetryOutcome || isUnreachableOutcome) && (
                <div
                  className={`mt-4 p-4 rounded-xl border ${
                    isRetryOutcome
                      ? 'bg-amber-50/70 border-amber-200'
                      : 'bg-rose-50/70 border-rose-200'
                  }`}
                >
                  <div className="flex items-start gap-2.5 text-xs sm:text-sm font-medium text-slate-800 mb-3">
                    <PhoneMissed
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        isRetryOutcome ? 'text-amber-600' : 'text-rose-600'
                      }`}
                    />
                    <span>
                      {isRetryOutcome
                        ? '保存后该同学将进入「待二次回拨」池（不填报失联），方便换个时段再拨。'
                        : '保存后系统将在原表 E 列自动回填「099-联系不上」，本轮不再重复分配。'}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={form.remarks}
                      onChange={(e) => updateForm('remarks', e.target.value)}
                      maxLength={50}
                      placeholder="选填备注（如：下午再打 / 家长说已换号，50字内）"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#1B5AA6]"
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSubmit(true)}
                      className={`px-5 py-2.5 rounded-xl text-white font-semibold text-xs sm:text-sm shadow-xs inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 ${
                        isRetryOutcome
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-rose-600 hover:bg-rose-700'
                      }`}
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowRight className="w-4 h-4" />
                      )}
                      {isRetryOutcome ? '存为待回拨并呼下一位' : '标为联系不上并呼下一位'}
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* ========== Step 1: Progressive Two-Stage Triage ========== */}
            {isConnectedOutcome && (
              <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#1B5AA6] text-white text-xs font-bold inline-flex items-center justify-center">
                      1
                    </span>
                    开场核实与就业状态分流
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-yellow-100 text-yellow-900 border border-yellow-300">
                      回填 D/E 黄色列
                    </span>
                  </h3>
                  <span className="text-xs text-slate-400">选择后下方自动展开对应专属问题</span>
                </div>

                {/* Official Opening Teleprompter */}
                <div className="rounded-xl bg-amber-50/80 border-l-4 border-[#C58B32] px-4 py-3 space-y-2 text-sm text-slate-800 leading-relaxed">
                  <div className="text-[11px] font-bold text-[#9A681A] uppercase tracking-wider flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    标准开场话术（直接照读）
                  </div>
                  <p className="font-medium">
                    “{OFFICIAL_CALL_SCRIPTS.opening(currentRecord.name, callerName)}”
                  </p>
                  <p className="text-slate-700">“{OFFICIAL_CALL_SCRIPTS.verifyStatus}”</p>
                </div>

                {/* Stage 1A: 2 Big Primary Branch Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleSelectBranch('EMPLOYED')}
                    className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer flex items-start gap-3 ${
                      form.branchChoice === 'EMPLOYED'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-emerald-50/40 text-slate-900 border-emerald-200 hover:border-emerald-500'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        form.branchChoice === 'EMPLOYED'
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      <Briefcase className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm sm:text-base flex items-center justify-between">
                        <span>已就业</span>
                        {form.branchChoice === 'EMPLOYED' && <Check className="w-4 h-4" />}
                      </div>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${
                          form.branchChoice === 'EMPLOYED' ? 'text-emerald-50' : 'text-slate-500'
                        }`}
                      >
                        企业上班、创业、灵活就业，或<strong>升学、入伍、出国</strong>（仅需核实去向 + 政策宣传）
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectBranch('UNEMPLOYED')}
                    className={`p-4 rounded-2xl border-2 text-left transition cursor-pointer flex items-start gap-3 ${
                      form.branchChoice === 'UNEMPLOYED'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                        : 'bg-amber-50/40 text-slate-900 border-amber-200 hover:border-amber-500'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        form.branchChoice === 'UNEMPLOYED'
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      <GraduationCap className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm sm:text-base flex items-center justify-between">
                        <span>未就业</span>
                        {form.branchChoice === 'UNEMPLOYED' && <Check className="w-4 h-4" />}
                      </div>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${
                          form.branchChoice === 'UNEMPLOYED' ? 'text-amber-50' : 'text-slate-500'
                        }`}
                      >
                        正在找工作、准备考研考公、参加培训或见习（展开政策咨询 + 岗位推荐 + 职业培训服务）
                      </p>
                    </div>
                  </button>
                </div>

                {/* Stage 1B: Sub-options ONLY for the chosen branch */}
                {form.branchChoice === 'EMPLOYED' && (
                  <div className="pt-3 border-t border-slate-100 space-y-3 animate-in fade-in duration-150">
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        请选择具体已就业类型（常规上班/创业需填几月入职）：
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {commonWorkDests.map((d) => {
                          const active = form.employmentDestination === d.code;
                          return (
                            <button
                              key={d.code}
                              type="button"
                              onClick={() => handleSelectDestination(d.code)}
                              className={`px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                                active
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                  : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40'
                              }`}
                            >
                              <div className="text-xs sm:text-sm font-semibold">{d.shortLabel}</div>
                              <div
                                className={`text-[10px] mt-0.5 ${
                                  active ? 'text-emerald-100' : 'text-slate-400'
                                }`}
                              >
                                {d.code}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowMoreWorkDests((v) => !v)}
                        className="text-xs text-slate-500 hover:text-[#1B5AA6] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {showMoreWorkDests ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        {showMoreWorkDests
                          ? '收起其他就业形式'
                          : '展开更多就业形式（基层项目 / 社区岗位 / 科研助理 / 公益性岗位等）'}
                      </button>

                      {showMoreWorkDests && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                          {extraWorkDests.map((d) => {
                            const active = form.employmentDestination === d.code;
                            return (
                              <button
                                key={d.code}
                                type="button"
                                onClick={() => handleSelectDestination(d.code)}
                                className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                                  active
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                    : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:border-emerald-400'
                                }`}
                              >
                                <div className="text-xs font-semibold">{d.shortLabel}</div>
                                <div
                                  className={`text-[10px] mt-0.5 ${
                                    active ? 'text-emerald-100' : 'text-slate-400'
                                  }`}
                                >
                                  {d.code}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="text-xs font-bold text-[#1B5AA6] flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#1B5AA6]" />
                        或选择升学 / 入伍 / 出国（计入「已就业」，免填 Q 列日期）：
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {specialDests.map((d) => {
                          const active = form.employmentDestination === d.code;
                          return (
                            <button
                              key={d.code}
                              type="button"
                              onClick={() => handleSelectDestination(d.code)}
                              className={`px-3 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                                active
                                  ? 'bg-[#1B5AA6] text-white border-[#1B5AA6] shadow-xs'
                                  : 'bg-blue-50/40 text-slate-800 border-blue-200/70 hover:border-[#1B5AA6]'
                              }`}
                            >
                              <div className="text-xs sm:text-sm font-semibold">{d.shortLabel}</div>
                              <div
                                className={`text-[10px] mt-0.5 ${
                                  active ? 'text-blue-100' : 'text-slate-500'
                                }`}
                              >
                                {d.code} · 免填日期
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {form.branchChoice === 'UNEMPLOYED' && (
                  <div className="pt-3 border-t border-slate-100 space-y-2 animate-in fade-in duration-150">
                    <div className="text-xs font-bold text-amber-800 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      请选择具体未就业状态：
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {unemployedDests.map((d) => {
                        const active = form.employmentDestination === d.code;
                        return (
                          <button
                            key={d.code}
                            type="button"
                            onClick={() => handleSelectDestination(d.code)}
                            className={`px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                              active
                                ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                                : 'bg-amber-50/30 text-slate-800 border-amber-200/80 hover:border-amber-500'
                            }`}
                          >
                            <div className="text-xs sm:text-sm font-semibold">{d.shortLabel}</div>
                            <div
                              className={`text-[10px] mt-0.5 ${
                                active ? 'text-amber-100' : 'text-slate-500'
                              }`}
                            >
                              {d.code}
                              {d.code === '043-正在求职' ? ' · 展开三项必达服务' : ' · 轻量关怀路径'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* ========================================================================
                PATH A: EMPLOYED DYNAMIC FLOW (仅问就业地/日期 + 只做政策宣传)
               ======================================================================== */}
            {isConnectedOutcome && hasChosenDestination && isEmployed && (
              <>
                {/* Path A - Card 2: Location & Date */}
                <section className="bg-white rounded-2xl border border-emerald-200/80 shadow-sm p-4 sm:p-6 space-y-4 animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center">
                        2
                      </span>
                      {isEmployedSpecial ? '升学 / 入伍 / 出国所在地（选填）' : '核实就业城市与入职月份'}
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-yellow-100 text-yellow-900 border border-yellow-300">
                        {needsSuccessDate ? '回填 J/K/Q 黄色列' : '选填 J/K 列 · 免填 Q 列'}
                      </span>
                    </h3>
                  </div>

                  {!isEmployedSpecial && (
                    <div className="rounded-xl bg-amber-50/80 border-l-4 border-[#C58B32] px-4 py-3 text-sm text-slate-800 leading-relaxed">
                      <div className="text-[11px] font-bold text-[#9A681A] mb-1">追问话术</div>
                      “{OFFICIAL_CALL_SCRIPTS.verifyEmployed}”
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      {isEmployedSpecial ? '院校 / 部队 / 出境所在省市' : '就业城市（J列省 / K列市）'}
                      {!isEmployedSpecial && <span className="text-rose-500"> *</span>}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_EMPLOYMENT_LOCATIONS.map((loc) => {
                        const active =
                          form.employmentProvince === loc.province &&
                          form.employmentCity === loc.city;
                        return (
                          <button
                            key={loc.label}
                            type="button"
                            onClick={() => {
                              updateForm('employmentProvince', loc.province);
                              updateForm('employmentCity', loc.city);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                              active
                                ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#1B5AA6]'
                            }`}
                          >
                            {loc.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">省份（J列）</label>
                        <select
                          value={form.employmentProvince}
                          onChange={(e) => {
                            const nextProv = e.target.value;
                            const cities = CHINA_PROVINCE_CITIES[nextProv] || [];
                            setForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    employmentProvince: nextProv,
                                    employmentCity: cities.length === 1 ? cities[0] : '',
                                  }
                                : prev
                            );
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                        >
                          <option value="">请选择省份…</option>
                          {provinceList.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          城市（K列，可下拉或直接输入）
                        </label>
                        <input
                          list="graduate-emp-cities"
                          type="text"
                          value={form.employmentCity}
                          onChange={(e) => updateForm('employmentCity', e.target.value)}
                          placeholder="例如：天门市、武汉市、深圳市"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                        />
                        <datalist id="graduate-emp-cities">
                          {availableCitiesForProvince.map((c) => (
                            <option key={c} value={c} />
                          ))}
                        </datalist>
                      </div>
                    </div>
                  </div>

                  {needsSuccessDate ? (
                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-slate-700">
                          求职成功 / 入职日期（Q列必填）
                          <span className="text-rose-500"> *</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => updateForm('jobSuccessDate', '2026-09-01')}
                          className="text-xs px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium cursor-pointer"
                        >
                          记不清/未透露 → 填默认 2026-09-01
                        </button>
                      </div>

                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                        {QUICK_SUCCESS_MONTHS.map((m) => {
                          const active = form.jobSuccessDate === m.value;
                          return (
                            <button
                              key={m.value}
                              type="button"
                              onClick={() => updateForm('jobSuccessDate', m.value)}
                              className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition cursor-pointer ${
                                active
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-400'
                              }`}
                            >
                              {m.label.replace('2026年', '')}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-3">
                        <input
                          type="date"
                          value={form.jobSuccessDate}
                          onChange={(e) => updateForm('jobSuccessDate', e.target.value)}
                          className="px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                        />
                        <span className="text-xs text-slate-500">
                          点月份自动填该月1日，也可微调到具体某天
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
                      <UserCheck className="w-4 h-4 shrink-0" />
                      <span>
                        「{form.employmentDestination}」已按口径归入<strong>已就业</strong>，自动隐藏并免填 Q 列入职日期。
                      </span>
                    </div>
                  )}
                </section>

                {/* Path A - Card 3: Policy Only (for Employed) */}
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-3.5 animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-[#C58B32] text-white text-xs font-bold inline-flex items-center justify-center">
                        3
                      </span>
                      政策宣传（已就业同学仅需推荐政策）
                    </h3>
                    <span className="text-xs text-emerald-700 font-medium">
                      无需推介岗位与职业培训
                    </span>
                  </div>

                  <div className="rounded-xl bg-amber-50/80 border-l-4 border-[#C58B32] px-4 py-3 text-sm text-slate-800 leading-relaxed space-y-2">
                    <p>{OFFICIAL_CALL_SCRIPTS.policyCore}</p>
                    <p
                      className={`text-xs sm:text-sm rounded-lg px-2.5 py-1.5 ${
                        isOutOfProvince
                          ? 'bg-amber-200/70 text-amber-950 font-semibold'
                          : 'text-slate-600'
                      }`}
                    >
                      {OFFICIAL_CALL_SCRIPTS.policyOutProvinceTip}
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 text-xs sm:text-sm font-semibold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.serviceContents.includes('政策宣介')}
                      onChange={(e) => handleToggleServiceItem('政策宣介', e.target.checked)}
                      className="w-4 h-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>已向该同学宣传上述就业创业补贴政策（自动计入「政策宣介」服务）</span>
                  </label>

                  <div>
                    <div className="text-[11px] text-slate-500 mb-1.5">
                      学生感兴趣的补贴政策（选填，可多选）：
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {POLICY_INTEREST_OPTIONS.map((p) => {
                        const active = form.policyInterests.includes(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => handleTogglePolicyInterest(p)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs border transition cursor-pointer ${
                              active
                                ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#1B5AA6]'
                            }`}
                          >
                            {active ? '✓ ' : ''}
                            {p}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>
              </>
            )}

            {/* ========================================================================
                PATH B1: UNEMPLOYED · ACTIVELY SEEKING (043-正在求职)
                严格按官方话术顺序：求职意愿 -> ①政策咨询 -> ②岗位推荐 -> ③职业培训
               ======================================================================== */}
            {isConnectedOutcome && hasChosenDestination && isActivelySeeking && (
              <>
                {/* Path B1 - Card 2: Willingness & H/I Region */}
                <section className="bg-white rounded-2xl border border-amber-200/80 shadow-sm p-4 sm:p-6 space-y-4 animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-amber-600 text-white text-xs font-bold inline-flex items-center justify-center">
                        2
                      </span>
                      核实求职意向地区（天门本地 / 外地）
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-yellow-100 text-yellow-900 border border-yellow-300">
                        回填 H/I 黄色列
                      </span>
                    </h3>
                  </div>

                  <div className="rounded-xl bg-amber-50/80 border-l-4 border-[#C58B32] px-4 py-3 text-sm text-slate-800">
                    <div className="text-[11px] font-bold text-[#9A681A] mb-1">询问意愿话术</div>
                    “{OFFICIAL_CALL_SCRIPTS.askWillingness}”
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      意向发展范围（点选后下方推岗与培训话术自动切换本地/外地版）
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { code: 'TIANMEN', label: '留在天门本地' },
                          { code: 'HUBEI_OTHER', label: '湖北省内其他市' },
                          { code: 'OUTSIDE_HUBEI', label: '省外发展' },
                          { code: 'FLEXIBLE', label: '本地外地均可' },
                        ] as Array<{ code: WillingnessScope; label: string }>
                      ).map((w) => {
                        const active = form.willingnessScope === w.code;
                        return (
                          <button
                            key={w.code}
                            type="button"
                            onClick={() => {
                              setForm((prev) => {
                                if (!prev) return prev;
                                const next = { ...prev, willingnessScope: w.code };
                                if (w.code === 'TIANMEN') {
                                  next.jobIntentionCity = '天门市';
                                  next.jobIntentionDistrict = '天门市';
                                }
                                return next;
                              });
                            }}
                            className={`px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                              active
                                ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#1B5AA6]'
                            }`}
                          >
                            {w.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      求职意向地区（H列市 / I列区） <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_INTENTION_LOCATIONS.map((loc) => {
                        const active = form.jobIntentionCity === loc.city;
                        return (
                          <button
                            key={loc.label}
                            type="button"
                            onClick={() => {
                              setForm((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      jobIntentionCity: loc.city,
                                      jobIntentionDistrict: loc.district,
                                      willingnessScope: prev.willingnessScope || loc.scope,
                                    }
                                  : prev
                              );
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                              active
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-amber-400'
                            }`}
                          >
                            {loc.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          意向市（H列必填）
                        </label>
                        <input
                          list="graduate-int-cities"
                          type="text"
                          value={form.jobIntentionCity}
                          onChange={(e) => {
                            const city = e.target.value;
                            const dists = HUBEI_CITY_DISTRICTS[city] || [];
                            setForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    jobIntentionCity: city,
                                    jobIntentionDistrict:
                                      dists.length === 1 ? dists[0] : prev.jobIntentionDistrict,
                                  }
                                : prev
                            );
                          }}
                          placeholder="例如：天门市、武汉市、深圳市"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                        />
                        <datalist id="graduate-int-cities">
                          {hubeiCities.map((c) => (
                            <option key={c} value={c} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">
                          意向区/县（I列，天门填天门市）
                        </label>
                        <input
                          list="graduate-int-districts"
                          type="text"
                          value={form.jobIntentionDistrict}
                          onChange={(e) => updateForm('jobIntentionDistrict', e.target.value)}
                          placeholder="例如：天门市、洪山区、市辖区"
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                        />
                        <datalist id="graduate-int-districts">
                          {availableDistrictsForIntention.map((d) => (
                            <option key={d} value={d} />
                          ))}
                        </datalist>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Path B1 - Card 3: Service 1 — 政策咨询 */}
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-3.5 animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-[#C58B32] text-white text-xs font-bold inline-flex items-center justify-center">
                        3
                      </span>
                      人社服务 ①：政策咨询（就业创业政策必讲）
                    </h3>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      核心服务 1/3
                    </span>
                  </div>

                  <div className="rounded-xl bg-amber-50/80 border-l-4 border-[#C58B32] px-4 py-3 text-sm text-slate-800 leading-relaxed space-y-2">
                    <p>{OFFICIAL_CALL_SCRIPTS.policyCore}</p>
                    <p
                      className={`text-xs sm:text-sm rounded-lg px-2.5 py-1.5 ${
                        isOutOfProvince
                          ? 'bg-amber-200/70 text-amber-950 font-semibold'
                          : 'text-slate-600'
                      }`}
                    >
                      {OFFICIAL_CALL_SCRIPTS.policyOutProvinceTip}
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50/60 border border-blue-200/80 text-xs sm:text-sm font-semibold text-[#164A8A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.serviceContents.includes('政策宣介')}
                      onChange={(e) => handleToggleServiceItem('政策宣介', e.target.checked)}
                      className="w-4 h-4 rounded border-blue-400 text-[#1B5AA6] focus:ring-[#1B5AA6]"
                    />
                    <span>已向学生提供政策咨询与补贴宣讲（联动勾选「政策宣介」）</span>
                  </label>

                  <div>
                    <div className="text-[11px] text-slate-500 mb-1.5">
                      学生感兴趣的政策（选填，可多选）：
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {POLICY_INTEREST_OPTIONS.map((p) => {
                        const active = form.policyInterests.includes(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => handleTogglePolicyInterest(p)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs border transition cursor-pointer ${
                              active
                                ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#1B5AA6]'
                            }`}
                          >
                            {active ? '✓ ' : ''}
                            {p}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* Path B1 - Card 4: Service 2 — 岗位推荐 */}
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-4 animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-[#1B5AA6] text-white text-xs font-bold inline-flex items-center justify-center">
                        4
                      </span>
                      人社服务 ②：岗位推荐（职业介绍）
                    </h3>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      核心服务 2/3
                    </span>
                  </div>

                  <div className="rounded-xl bg-blue-50/70 border-l-4 border-[#1B5AA6] px-4 py-3 text-sm text-slate-800 leading-relaxed">
                    <div className="text-[11px] font-bold text-[#1B5AA6] mb-1">
                      {isLocalTianmenIntention
                        ? '岗位推荐话术（已自动切换：天门本地求职版）'
                        : '岗位推荐话术（已自动切换：外地求职渠道版）'}
                    </div>
                    <p>
                      {isLocalTianmenIntention
                        ? OFFICIAL_CALL_SCRIPTS.jobRecommendLocal
                        : OFFICIAL_CALL_SCRIPTS.jobRecommendOutside}
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50/60 border border-blue-200/80 text-xs sm:text-sm font-semibold text-[#164A8A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.serviceContents.includes('职业介绍')}
                      onChange={(e) => handleToggleServiceItem('职业介绍', e.target.checked)}
                      className="w-4 h-4 rounded border-blue-400 text-[#1B5AA6] focus:ring-[#1B5AA6]"
                    />
                    <span>已向学生进行岗位推荐或求职平台指引（联动勾选「职业介绍」）</span>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        求职意向岗位 / 专业方向（L列选填，60字内）
                      </label>
                      <input
                        type="text"
                        value={form.jobIntention}
                        onChange={(e) => updateForm('jobIntention', e.target.value)}
                        maxLength={60}
                        placeholder="如：会计、机械设计、新媒体运营、行政文员"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        期望月薪（M列选填，纯数字元）
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.expectedSalary}
                        onChange={(e) =>
                          updateForm(
                            'expectedSalary',
                            e.target.value.replace(/[^\d]/g, '').slice(0, 6)
                          )
                        }
                        placeholder="如：5000"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        现场具体推岗个数（O列选填）
                      </label>
                      <div className="flex items-center gap-1.5">
                        {['', '1', '2', '3'].map((v) => (
                          <button
                            key={v || 'none'}
                            type="button"
                            onClick={() => {
                              updateForm('recommendationCount', v);
                              if (v) {
                                handleToggleServiceItem('职业介绍', true);
                                if (!form.recommendationResult) {
                                  updateForm('recommendationResult', '0-已推荐尚未反馈');
                                }
                              }
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                              form.recommendationCount === v
                                ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {v ? `${v}个` : '渠道指引'}
                          </button>
                        ))}
                        <input
                          type="number"
                          min={0}
                          max={99}
                          value={form.recommendationCount}
                          onChange={(e) => updateForm('recommendationCount', e.target.value)}
                          placeholder="其他"
                          className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        推荐结果（P列选填）
                      </label>
                      <select
                        value={form.recommendationResult}
                        onChange={(e) => updateForm('recommendationResult', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                      >
                        <option value="">暂未选择…</option>
                        {RECOMMENDATION_RESULT_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      推荐的具体企业/岗位记录（选填，存入未就业人才池方便微信跟进）
                    </label>
                    <input
                      type="text"
                      value={form.recommendedJobsText}
                      onChange={(e) => updateForm('recommendedJobsText', e.target.value)}
                      placeholder="如：天门经开区XX公司质检岗 5500元，已约定加微信发详情"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                    />
                  </div>
                </section>

                {/* Path B1 - Card 5: Service 3 — 职业培训 */}
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-3.5 animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-[#1B5AA6] text-white text-xs font-bold inline-flex items-center justify-center">
                        5
                      </span>
                      人社服务 ③：免费职业培训服务
                    </h3>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                      核心服务 3/3
                    </span>
                  </div>

                  <div className="rounded-xl bg-amber-50/80 border-l-4 border-[#C58B32] px-4 py-3 text-sm text-slate-800 space-y-1.5 leading-relaxed">
                    <div className="text-[11px] font-bold text-[#9A681A]">
                      {isLocalTianmenIntention
                        ? '技能培训话术（天门本地版）'
                        : '技能培训话术（外地求职版）'}
                    </div>
                    <p>“{OFFICIAL_CALL_SCRIPTS.trainingIntro}”</p>
                    <p className="text-slate-700">
                      {isLocalTianmenIntention
                        ? OFFICIAL_CALL_SCRIPTS.trainingLocal
                        : OFFICIAL_CALL_SCRIPTS.trainingOutside}
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50/60 border border-blue-200/80 text-xs sm:text-sm font-semibold text-[#164A8A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.serviceContents.includes('职业培训')}
                      onChange={(e) => handleToggleServiceItem('职业培训', e.target.checked)}
                      className="w-4 h-4 rounded border-blue-400 text-[#1B5AA6] focus:ring-[#1B5AA6]"
                    />
                    <span>
                      已向学生推介免费职业培训政策与报名渠道（联动勾选「职业培训」，学生暂不报名也算已提供推介服务）
                    </span>
                  </label>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      学生本人想学的技能方向（选填，若学生暂不想参加培训留空即可）
                    </label>
                    <input
                      type="text"
                      value={form.trainingIntention}
                      onChange={(e) => {
                        updateForm('trainingIntention', e.target.value);
                        if (e.target.value.trim()) {
                          handleToggleServiceItem('职业培训', true);
                        }
                      }}
                      placeholder="如：电商直播、电工、会计实操、人工智能训练师"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                    />
                  </div>
                </section>
              </>
            )}

            {/* ========================================================================
                PATH B2: UNEMPLOYED · NON-SEEKING (044-备考暂不就业 / 041-见习 / 042-培训 / 045-其他)
                轻量关怀路径：必讲政策 + 按需折叠展开岗位/培训，不强填 H 列
               ======================================================================== */}
            {isConnectedOutcome && hasChosenDestination && isUnemployed && !isActivelySeeking && (
              <>
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-3.5 animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-[#C58B32] text-white text-xs font-bold inline-flex items-center justify-center">
                        2
                      </span>
                      政策咨询（就业创业政策必讲）
                    </h3>
                    <span className="text-xs text-slate-500">
                      当前状态：{form.employmentDestination}
                    </span>
                  </div>

                  <div className="rounded-xl bg-amber-50/80 border-l-4 border-[#C58B32] px-4 py-3 text-sm text-slate-800 leading-relaxed space-y-2">
                    <p>{OFFICIAL_CALL_SCRIPTS.policyCore}</p>
                    <p className="text-xs sm:text-sm text-slate-600">
                      {OFFICIAL_CALL_SCRIPTS.policyOutProvinceTip}
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50/60 border border-blue-200/80 text-xs sm:text-sm font-semibold text-[#164A8A] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.serviceContents.includes('政策宣介')}
                      onChange={(e) => handleToggleServiceItem('政策宣介', e.target.checked)}
                      className="w-4 h-4 rounded border-blue-400 text-[#1B5AA6] focus:ring-[#1B5AA6]"
                    />
                    <span>已向学生提供政策咨询与补贴宣讲（联动勾选「政策宣介」）</span>
                  </label>
                </section>

                {/* Optional On-Demand Job & Training Section for Exam/Training/Internship students */}
                <section className="bg-white rounded-2xl border border-dashed border-slate-300 p-4 sm:p-5 space-y-4">
                  <button
                    type="button"
                    onClick={() => setShowOptionalJobTrainingForNonSeeker((v) => !v)}
                    className="w-full flex items-center justify-between text-left text-xs sm:text-sm font-semibold text-[#1B5AA6] cursor-pointer"
                  >
                    <span>
                      {showOptionalJobTrainingForNonSeeker
                        ? '收起补充岗位推荐与职业培训登记'
                        : '学生顺带想了解岗位推荐 / 免费职业培训 / 登记求职意向地？点此展开（选填）'}
                    </span>
                    {showOptionalJobTrainingForNonSeeker ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>

                  {showOptionalJobTrainingForNonSeeker && (
                    <div className="pt-3 border-t border-slate-100 space-y-4 animate-in fade-in duration-150">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            意向市（H列选填）
                          </label>
                          <input
                            list="graduate-int-cities-opt"
                            type="text"
                            value={form.jobIntentionCity}
                            onChange={(e) => updateForm('jobIntentionCity', e.target.value)}
                            placeholder="如：天门市、武汉市"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          />
                          <datalist id="graduate-int-cities-opt">
                            {hubeiCities.map((c) => (
                              <option key={c} value={c} />
                            ))}
                          </datalist>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-1">
                            求职岗位意向（L列选填）
                          </label>
                          <input
                            type="text"
                            value={form.jobIntention}
                            onChange={(e) => updateForm('jobIntention', e.target.value)}
                            placeholder="如：考公备选企业文员"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-3">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.serviceContents.includes('职业介绍')}
                            onChange={(e) => handleToggleServiceItem('职业介绍', e.target.checked)}
                            className="rounded border-slate-300 text-[#1B5AA6]"
                          />
                          同步提供了岗位推荐/求职渠道指引（加勾「职业介绍」）
                        </label>
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.serviceContents.includes('职业培训')}
                            onChange={(e) => handleToggleServiceItem('职业培训', e.target.checked)}
                            className="rounded border-slate-300 text-[#1B5AA6]"
                          />
                          同步推介了免费职业培训（加勾「职业培训」）
                        </label>
                      </div>

                      <input
                        type="text"
                        value={form.trainingIntention}
                        onChange={(e) => {
                          updateForm('trainingIntention', e.target.value);
                          if (e.target.value.trim()) {
                            handleToggleServiceItem('职业培训', true);
                          }
                        }}
                        placeholder="若有培训意向可填写想学专业方向"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm"
                      />
                    </div>
                  )}
                </section>
              </>
            )}

            {/* ========================================================================
                FINAL CARD (Shown ONLY after destination is chosen):
                动态服务内容多选确认（F列） + 微信/备注 + 分支专属结束语 + 提交栏
               ======================================================================== */}
            {isConnectedOutcome && hasChosenDestination && (
              <>
                <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-6 space-y-4 animate-in fade-in duration-150">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-[#1B5AA6] text-white text-xs font-bold inline-flex items-center justify-center">
                        {isActivelySeeking ? '6' : isEmployed ? '4' : '3'}
                      </span>
                      本次提供的服务类别汇总（可多选）、微信与结束语
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-yellow-100 text-yellow-900 border border-yellow-300">
                        回填 F 黄色列 + R/S 选填列
                      </span>
                    </h3>
                    <span className="text-xs font-semibold text-[#1B5AA6]">
                      已选 {form.serviceContents.length} 项
                    </span>
                  </div>

                  {/* Branch-aware Service Multi-Select UI */}
                  {isEmployed ? (
                    <div className="space-y-2.5">
                      <div className="text-xs text-slate-600">
                        已就业同学按要求默认勾选<strong>政策宣介</strong>（可按实际补充多选）：
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            '政策宣介',
                            ...(form.employmentDestination === '019-自主创业' ||
                            form.serviceContents.includes('创业服务')
                              ? ['创业服务']
                              : []),
                            ...(isDiffStudent || form.serviceContents.includes('重点帮扶')
                              ? ['重点帮扶']
                              : []),
                          ] as ServiceContentOption[]
                        ).map((svc) => {
                          const active = form.serviceContents.includes(svc);
                          return (
                            <button
                              key={svc}
                              type="button"
                              onClick={() => handleToggleServiceItem(svc)}
                              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                                active
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-500'
                              }`}
                            >
                              {active && <Check className="w-3.5 h-3.5" />}
                              {svc}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => setShowEmployedExtraServices((v) => !v)}
                          className="px-3 py-2 rounded-xl text-xs text-slate-500 hover:text-[#1B5AA6] border border-dashed border-slate-300 cursor-pointer"
                        >
                          {showEmployedExtraServices ? '收起其他服务项' : '+ 补充其他服务项'}
                        </button>
                      </div>

                      {showEmployedExtraServices && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {[
                            ...CORE_SERVICE_OPTIONS.map((c) => c.code),
                            ...EXTRA_SERVICE_OPTIONS,
                          ]
                            .filter((s) => s !== '政策宣介')
                            .map((svc) => {
                              const active = form.serviceContents.includes(svc);
                              return (
                                <button
                                  key={svc}
                                  type="button"
                                  onClick={() => handleToggleServiceItem(svc)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                                    active
                                      ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-[#1B5AA6]'
                                  }`}
                                >
                                  {active ? '✓ ' : ''}
                                  {svc}
                                </button>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* 3 HRSS Core Services Highlight Grid */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700">
                            人社核心三项服务（可多选，与上方话术勾选实时同步）
                            <span className="text-rose-500"> *</span>
                          </span>
                          {isActivelySeeking &&
                            (coreCheckedCount === 3 ? (
                              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                                ✓ 已完整覆盖人社三项核心服务
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                                当前已勾 {coreCheckedCount}/3 项（如因代接/赶时间未讲完可照常提交）
                              </span>
                            ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {CORE_SERVICE_OPTIONS.map((item) => {
                            const active = form.serviceContents.includes(item.code);
                            return (
                              <button
                                key={item.code}
                                type="button"
                                onClick={() => handleToggleServiceItem(item.code)}
                                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                                  active
                                    ? 'bg-[#1B5AA6] text-white border-[#1B5AA6] shadow-xs'
                                    : 'bg-slate-50/80 text-slate-800 border-slate-200 hover:border-[#1B5AA6]'
                                }`}
                              >
                                <div className="text-xs font-bold flex items-center justify-between gap-1">
                                  <span>{item.title}</span>
                                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                                </div>
                                <div
                                  className={`text-[10px] mt-1 leading-snug ${
                                    active ? 'text-blue-100' : 'text-slate-500'
                                  }`}
                                >
                                  {item.desc}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 6 Supplementary Services */}
                      <div>
                        <div className="text-[11px] text-slate-500 mb-1.5">
                          补充服务类别（按需多选）：
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {EXTRA_SERVICE_OPTIONS.map((svc) => {
                            const active = form.serviceContents.includes(svc);
                            return (
                              <button
                                key={svc}
                                type="button"
                                onClick={() => handleToggleServiceItem(svc)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                                  active
                                    ? 'bg-[#1B5AA6] text-white border-[#1B5AA6]'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#1B5AA6]'
                                }`}
                              >
                                {active ? '✓ ' : ''}
                                {svc}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* R & S Columns */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-medium text-slate-600">
                          微信 / QQ 联系方式（R列选填）
                        </label>
                        {currentRecord.phone && (
                          <button
                            type="button"
                            onClick={() => {
                              updateForm('contactInfo', `微信同号 ${currentRecord.phone}`);
                              updateForm('wechatAdded', true);
                            }}
                            className="text-[11px] text-[#1B5AA6] hover:underline cursor-pointer"
                          >
                            一键填“微信同号”
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={form.contactInfo}
                        onChange={(e) => updateForm('contactInfo', e.target.value)}
                        maxLength={40}
                        placeholder="微信号或 QQ 号"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6]"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 mt-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.wechatAdded}
                          onChange={(e) => updateForm('wechatAdded', e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                        />
                        已添加学生微信（便于后续发岗位/政策）
                      </label>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-medium text-slate-600">
                          备注（S列选填，严格限 50 字以内）
                        </label>
                        <span
                          className={`text-[11px] font-mono ${
                            form.remarks.length > 45 ? 'text-amber-600' : 'text-slate-400'
                          }`}
                        >
                          {form.remarks.length}/50
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={form.remarks}
                        onChange={(e) => updateForm('remarks', e.target.value.slice(0, 50))}
                        maxLength={50}
                        placeholder={
                          isEmployed
                            ? '如：在武汉光谷民企做开发 / 考上华科大研究生'
                            : '如：想在天门找财务岗 / 准备年底事业编考试'
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#1B5AA6] resize-none"
                      />
                    </div>
                  </div>

                  {/* Dynamic Branch-Specific Closing Script */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                    <div className="text-[11px] font-bold text-slate-500 mb-1 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-[#C58B32]" />
                      {isEmployedSpecial
                        ? '结束语（升学 / 入伍 / 出国专属版）'
                        : isEmployed
                          ? '结束语（已就业专属版）'
                          : '结束语（未就业服务版）'}
                    </div>
                    “{closingScriptText}”
                  </div>
                </section>

                {/* Sticky Bottom Submit Bar */}
                <div className="sticky bottom-3 z-20">
                  <div className="bg-white/95 backdrop-blur rounded-2xl border border-slate-200 shadow-lg p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                    <div className="text-xs text-slate-600 hidden sm:flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[#1B5AA6] shrink-0" />
                      <span className="truncate">
                        D列：
                        <strong className="text-slate-900">
                          {deriveEmploymentStatusFromDestination(form.employmentDestination)}
                        </strong>{' '}
                        · F列服务：
                        <strong className="text-[#1B5AA6]">
                          {serializeServiceContents(form.serviceContents) || '未选'}
                        </strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleSubmit(false)}
                        className="flex-1 sm:flex-initial px-4 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition cursor-pointer disabled:opacity-60"
                      >
                        仅保存
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleSubmit(true)}
                        className="flex-2 sm:flex-initial px-6 py-3 rounded-xl bg-[#1B5AA6] hover:bg-[#164A8A] text-white font-semibold text-sm shadow-sm inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        提交并呼叫下一位
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

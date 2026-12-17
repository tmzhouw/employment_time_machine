'use client';

import clsx from 'clsx';
import { AlertCircle, Check } from 'lucide-react';
import type { SurveyQuestion } from '@/lib/survey-schema';

interface QuestionCardProps {
  question: SurveyQuestion;
  displayNumber: number;
  value: string | string[] | undefined;
  otherText: string;
  hasError: boolean;
  onSelectSingle: (code: string) => void;
  onToggleMultiple: (code: string) => void;
  onChangeTextarea: (text: string) => void;
  onChangeOtherText: (text: string) => void;
}

export function QuestionCard({
  question,
  displayNumber,
  value,
  otherText,
  hasError,
  onSelectSingle,
  onToggleMultiple,
  onChangeTextarea,
  onChangeOtherText,
}: QuestionCardProps) {
  const numStr = String(displayNumber).padStart(2, '0');
  const typeLabel =
    question.type === 'single'
      ? '单选'
      : question.type === 'multiple'
        ? '多选'
        : '选填';

  const isSelected = (code: string) => {
    if (question.type === 'single') return value === code;
    if (question.type === 'multiple') return Array.isArray(value) && value.includes(code);
    return false;
  };

  return (
    <div
      id={`question-${question.id}`}
      data-question-id={question.id}
      className={clsx(
        'rounded-2xl bg-white p-5 sm:p-6 transition-all duration-200 border shadow-[0_2px_12px_-4px_rgba(27,90,166,0.06)]',
        hasError
          ? 'border-[#c43d3b] ring-2 ring-[#c43d3b]/15 bg-[#fffafa]'
          : 'border-[#DCE5F0] hover:border-[#B9CDE4]'
      )}
    >
      {/* Question Header */}
      <div className="flex items-start gap-3 mb-4">
        <span
          className={clsx(
            'shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-lg text-xs font-semibold tabular-nums mt-0.5',
            hasError ? 'bg-[#c43d3b] text-white' : 'bg-[#EDF4FC] text-[#1B5AA6]'
          )}
        >
          {numStr}
        </span>

        <div className="flex-1 min-w-0">
          <h3 className="text-[16px] sm:text-[17px] font-semibold text-[#1A293D] leading-relaxed">
            <span>{question.title.slice(0, -1)}</span>
            <span className="whitespace-nowrap">
              {question.title.slice(-1)}
              {question.required && (
                <span
                  className="text-[#D9383A] ml-0.5 font-bold"
                  aria-label="必填"
                  title="必填题"
                >
                  *
                </span>
              )}
            </span>
            <span
              className={clsx(
                'inline-flex items-center align-middle ml-2 -mt-0.5 px-2 py-0.5 rounded-full text-[11px] font-medium tracking-wide leading-tight whitespace-nowrap',
                question.type === 'multiple'
                  ? 'bg-[#fdf6ea] text-[#9d6a1a] border border-[#f0ddb9]'
                  : question.type === 'single'
                    ? 'bg-[#EAF2FC] text-[#1B5AA6] border border-[#C9DDF4]'
                    : 'bg-[#EEF2F7] text-[#5A6E85] border border-[#D6E0EC]'
              )}
            >
              {typeLabel}
            </span>
          </h3>
          {question.type === 'multiple' && (
            <p className="text-xs text-[#6A7E94] mt-1">可选择一项或多项</p>
          )}
        </div>
      </div>

      {/* Options or Textarea */}
      {question.type === 'textarea' ? (
        <div className="mt-2">
          <textarea
            rows={4}
            maxLength={1000}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChangeTextarea(e.target.value)}
            placeholder={question.placeholder || '请输入您的意见和建议...'}
            className="w-full rounded-xl border border-[#CCD9E8] bg-[#F8FAFC] px-4 py-3 text-[15px] text-[#1A293D] placeholder:text-[#8A9CB0] focus:border-[#1B5AA6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B5AA6]/15 transition-all resize-y"
          />
          <div className="flex justify-end mt-1.5 text-xs text-[#7A8DA2] tabular-nums">
            {typeof value === 'string' ? value.length : 0} / 1000
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {question.options?.map((opt) => {
            const selected = isSelected(opt.code);
            return (
              <div key={opt.code}>
                <button
                  type="button"
                  role={question.type === 'single' ? 'radio' : 'checkbox'}
                  aria-checked={selected}
                  onClick={() =>
                    question.type === 'single'
                      ? onSelectSingle(opt.code)
                      : onToggleMultiple(opt.code)
                  }
                  className={clsx(
                    'w-full text-left flex items-start gap-3.5 px-4 py-3.5 rounded-xl border transition-all duration-150 select-none active:scale-[0.995] cursor-pointer',
                    selected
                      ? 'bg-[#EBF3FD] border-[#1B5AA6] shadow-[0_1px_6px_rgba(27,90,166,0.10)]'
                      : 'bg-[#F8FAFC]/70 border-[#E0E8F2] hover:bg-[#F1F6FC] hover:border-[#AFC6E0]'
                  )}
                >
                  {/* Custom Radio / Checkbox Indicator */}
                  <span
                    className={clsx(
                      'shrink-0 mt-0.5 flex items-center justify-center transition-colors duration-150',
                      question.type === 'single'
                        ? 'w-5 h-5 rounded-full border-2'
                        : 'w-5 h-5 rounded-[6px] border-2',
                      selected
                        ? 'bg-[#1B5AA6] border-[#1B5AA6] text-white'
                        : 'bg-white border-[#B3C3D6]'
                    )}
                  >
                    {selected &&
                      (question.type === 'single' ? (
                        <span className="w-2 h-2 rounded-full bg-white" />
                      ) : (
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      ))}
                  </span>

                  <span className="flex-1 text-[15px] leading-relaxed text-[#223348]">
                    <span
                      className={clsx(
                        'inline-block font-semibold mr-1.5 tabular-nums',
                        selected ? 'text-[#1B5AA6]' : 'text-[#62768D]'
                      )}
                    >
                      {opt.code}.
                    </span>
                    <span className={clsx(selected && 'font-medium text-[#144684]')}>
                      {opt.label}
                    </span>
                  </span>
                </button>

                {/* Expandable "其他" Text Input */}
                {opt.hasOtherInput && selected && (
                  <div className="pt-2 pl-8 pr-1 animate-in slide-in-from-top-2">
                    <input
                      type="text"
                      maxLength={200}
                      value={otherText}
                      onChange={(e) => onChangeOtherText(e.target.value)}
                      placeholder="请补充具体内容（选填）"
                      className="w-full rounded-lg border border-[#ADC4DF] bg-white px-3.5 py-2.5 text-[14px] text-[#1A293D] placeholder:text-[#8D9FB3] focus:border-[#1B5AA6] focus:outline-none focus:ring-2 focus:ring-[#1B5AA6]/15"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Validation Error Hint */}
      {hasError && (
        <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#c43d3b]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>本题为必填项，请至少选择一项后再提交</span>
        </div>
      )}
    </div>
  );
}

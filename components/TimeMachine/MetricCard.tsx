import React from 'react';
import { clsx } from 'clsx';

interface MetricCardProps {
    title: string;
    value: string | number;
    unit?: string;
    subValue?: string;
    subLabel?: string;
    trend?: 'up' | 'down' | 'neutral';
    tier?: 'primary' | 'secondary';
    accent?: 'brand' | 'teal' | 'amber' | 'rose' | 'slate';
    dotColor?: string;
    className?: string;
}

const DOT_COLOR: Record<NonNullable<MetricCardProps['accent']>, string> = {
    brand: 'bg-blue-500',
    teal: 'bg-emerald-500',
    amber: 'bg-amber-500',
    rose: 'bg-rose-500',
    slate: 'bg-slate-400',
};

export function MetricCard({
    title,
    value,
    unit,
    subValue,
    subLabel,
    trend,
    tier = 'primary',
    accent,
    className,
}: MetricCardProps) {
    const isPrimary = tier === 'primary';

    return (
        <div
            className={clsx(
                'bg-white rounded-xl shadow-xs border border-slate-100 flex flex-col justify-between transition-all hover:shadow-sm hover:border-slate-200/80',
                isPrimary ? 'p-4 md:p-6 min-h-[108px] md:min-h-[132px]' : 'p-4 md:p-5 min-h-[96px] md:min-h-[118px]',
                className
            )}
        >
            <div className="flex items-center gap-2">
                {!isPrimary && accent && (
                    <span className={clsx('w-2 h-2 rounded-full shrink-0', DOT_COLOR[accent])} />
                )}
                <h3 className="text-slate-600 text-xs md:text-sm font-medium">{title}</h3>
            </div>

            <div className="mt-2 flex items-baseline gap-1">
                <span
                    className={clsx(
                        'gov-num font-bold tracking-tight text-slate-900',
                        isPrimary ? 'text-2xl md:text-3xl' : 'text-xl md:text-2xl'
                    )}
                >
                    {value}
                </span>
                {unit && <span className="text-xs md:text-sm text-slate-500 font-normal">{unit}</span>}
            </div>

            {(subValue || subLabel) && (
                <div className="mt-auto pt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    {subLabel && <span>{subLabel}</span>}
                    {subValue && (
                        <span
                            className={clsx(
                                'font-semibold',
                                trend === 'up'
                                    ? 'text-emerald-600'
                                    : trend === 'down'
                                      ? 'text-rose-500'
                                      : 'text-slate-500'
                            )}
                        >
                            {subValue}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}

'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import clsx from 'clsx';

export interface GovSelectOption {
    value: string;
    label: string;
    count?: number;
    countSuffix?: string;
    badge?: string | null;
    badgeClass?: string;
    subLabel?: string;
}

interface GovSelectProps {
    id?: string;
    name?: string;
    value: string;
    onChange: (value: string) => void;
    options: (string | GovSelectOption)[];
    placeholder?: string;
    ariaLabel?: string;
    disabled?: boolean;
    required?: boolean;
    searchable?: boolean;
    searchPlaceholder?: string;
    defaultValueForHighlight?: string;
    highlightActive?: boolean;
    prefixIcon?: React.ReactNode;
    size?: 'sm' | 'md';
    minMenuWidth?: number;
    className?: string;
}

interface MenuCoords {
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
}

export function GovSelect({
    id,
    name,
    value,
    onChange,
    options,
    placeholder = '请选择',
    ariaLabel,
    disabled = false,
    required = false,
    searchable,
    searchPlaceholder = '搜索关键字…',
    defaultValueForHighlight = '全部',
    highlightActive = false,
    prefixIcon,
    size = 'md',
    minMenuWidth = 190,
    className,
}: GovSelectProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState<number>(-1);
    const [mounted, setMounted] = useState(false);
    const [coords, setCoords] = useState<MenuCoords | null>(null);

    const triggerRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setMounted(true);
    }, []);

    const normalizedOptions = useMemo<GovSelectOption[]>(() => {
        return options.map((opt) =>
            typeof opt === 'string' ? { value: opt, label: opt } : opt
        );
    }, [options]);

    const showSearch = searchable ?? normalizedOptions.length > 8;

    const filteredOptions = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return normalizedOptions;
        return normalizedOptions.filter(
            (opt) =>
                opt.label.toLowerCase().includes(q) ||
                opt.value.toLowerCase().includes(q) ||
                (opt.badge && opt.badge.toLowerCase().includes(q))
        );
    }, [normalizedOptions, query]);

    const selectedOption = useMemo(
        () => normalizedOptions.find((opt) => opt.value === value),
        [normalizedOptions, value]
    );

    const isHighlighted =
        highlightActive &&
        value !== '' &&
        value !== defaultValueForHighlight &&
        value !== '0';

    const updatePosition = useCallback(() => {
        const el = triggerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const width = Math.max(rect.width, minMenuWidth);
        const viewportW = window.innerWidth;
        const viewportH = window.innerHeight;

        const left = Math.max(8, Math.min(rect.left, viewportW - width - 8));
        const spaceBelow = viewportH - rect.bottom - 12;
        const spaceAbove = rect.top - 12;

        if (spaceBelow < 220 && spaceAbove > spaceBelow) {
            setCoords({
                bottom: viewportH - rect.top + 6,
                left,
                width,
                maxHeight: Math.min(380, Math.max(160, spaceAbove)),
            });
        } else {
            setCoords({
                top: rect.bottom + 6,
                left,
                width,
                maxHeight: Math.min(380, Math.max(160, spaceBelow)),
            });
        }
    }, [minMenuWidth]);

    useEffect(() => {
        if (!open) {
            setQuery('');
            return;
        }
        updatePosition();
        const currentIdx = normalizedOptions.findIndex((o) => o.value === value);
        setActiveIndex(currentIdx >= 0 ? currentIdx : 0);

        if (showSearch) {
            requestAnimationFrame(() => {
                searchInputRef.current?.focus();
            });
        }

        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (
                triggerRef.current &&
                !triggerRef.current.contains(target) &&
                menuRef.current &&
                !menuRef.current.contains(target)
            ) {
                setOpen(false);
            }
        };

        const handleScrollOrResize = (e: Event) => {
            if (menuRef.current && e.target && menuRef.current.contains(e.target as Node)) {
                return;
            }
            updatePosition();
        };

        document.addEventListener('mousedown', handleOutside);
        window.addEventListener('scroll', handleScrollOrResize, true);
        window.addEventListener('resize', handleScrollOrResize);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            window.removeEventListener('scroll', handleScrollOrResize, true);
            window.removeEventListener('resize', handleScrollOrResize);
        };
    }, [open, updatePosition, normalizedOptions, value, showSearch]);

    const handleSelect = (nextVal: string) => {
        onChange(nextVal);
        setOpen(false);
        triggerRef.current?.focus();
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (disabled) return;
        if (!open) {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                e.preventDefault();
                setOpen(true);
            }
            return;
        }

        if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
            triggerRef.current?.focus();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((prev) =>
                filteredOptions.length === 0 ? -1 : (prev + 1) % filteredOptions.length
            );
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((prev) =>
                filteredOptions.length === 0
                    ? -1
                    : (prev - 1 + filteredOptions.length) % filteredOptions.length
            );
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (activeIndex >= 0 && activeIndex < filteredOptions.length) {
                handleSelect(filteredOptions[activeIndex].value);
            }
        }
    };

    useEffect(() => {
        if (!open || activeIndex < 0 || !listRef.current) return;
        const activeEl = listRef.current.querySelector<HTMLElement>(
            `[data-opt-idx="${activeIndex}"]`
        );
        activeEl?.scrollIntoView({ block: 'nearest' });
    }, [activeIndex, open]);

    return (
        <div className={clsx('relative', className)}>
            {name && (
                <input
                    type="hidden"
                    name={name}
                    value={value}
                    required={required}
                />
            )}
            <button
                ref={triggerRef}
                id={id}
                type="button"
                disabled={disabled}
                aria-label={ariaLabel}
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => !disabled && setOpen((prev) => !prev)}
                onKeyDown={handleKeyDown}
                className={clsx(
                    'w-full flex items-center justify-between gap-2 rounded-xl border transition-all outline-none text-left cursor-pointer select-none',
                    size === 'sm'
                        ? 'px-3 py-1.5 text-xs md:text-sm min-h-[36px]'
                        : 'px-3.5 py-2 text-sm min-h-[40px]',
                    disabled && 'opacity-60 cursor-not-allowed bg-slate-100',
                    open
                        ? 'bg-white border-blue-500 ring-2 ring-blue-500/20 text-slate-900'
                        : isHighlighted
                          ? 'bg-blue-50/70 border-blue-200 hover:border-blue-300 text-blue-800 font-semibold'
                          : 'bg-slate-50/90 hover:bg-white border-slate-200 hover:border-slate-300 text-slate-800 font-medium'
                )}
            >
                <span className="flex items-center gap-1.5 min-w-0 flex-1 truncate">
                    {prefixIcon && <span className="shrink-0">{prefixIcon}</span>}
                    <span
                        className={clsx(
                            'truncate',
                            !selectedOption && 'text-slate-400 font-normal'
                        )}
                    >
                        {selectedOption ? selectedOption.label : placeholder}
                    </span>
                    {selectedOption?.badge && (
                        <span
                            className={clsx(
                                'hidden sm:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border leading-none shrink-0',
                                selectedOption.badgeClass ||
                                    'bg-blue-50 text-blue-700 border-blue-200'
                            )}
                        >
                            {selectedOption.badge}
                        </span>
                    )}
                </span>
                <ChevronDown
                    className={clsx(
                        'w-4 h-4 shrink-0 transition-transform duration-150',
                        isHighlighted ? 'text-blue-600' : 'text-slate-400',
                        open && 'rotate-180 text-blue-600'
                    )}
                />
            </button>

            {mounted &&
                open &&
                coords &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="listbox"
                        onKeyDown={handleKeyDown}
                        style={{
                            position: 'fixed',
                            top: coords.top,
                            bottom: coords.bottom,
                            left: coords.left,
                            width: coords.width,
                            zIndex: 120,
                        }}
                        className="bg-white rounded-xl shadow-xl border border-slate-200/95 overflow-hidden flex flex-col"
                    >
                        {showSearch && (
                            <div className="p-2 border-b border-slate-100 bg-slate-50/60 shrink-0">
                                <div className="relative flex items-center">
                                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                                    <input
                                        ref={searchInputRef}
                                        type="text"
                                        value={query}
                                        onChange={(e) => {
                                            setQuery(e.target.value);
                                            setActiveIndex(0);
                                        }}
                                        placeholder={searchPlaceholder}
                                        className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 text-slate-800 placeholder:text-slate-400"
                                    />
                                    {query && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setQuery('');
                                                setActiveIndex(0);
                                                searchInputRef.current?.focus();
                                            }}
                                            className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        <div
                            ref={listRef}
                            style={{ maxHeight: showSearch ? coords.maxHeight - 46 : coords.maxHeight }}
                            className="overflow-y-auto p-1.5 space-y-0.5"
                        >
                            {filteredOptions.length === 0 ? (
                                <div className="py-5 text-center text-xs text-slate-400">
                                    无匹配选项
                                </div>
                            ) : (
                                filteredOptions.map((opt, idx) => {
                                    const selected = opt.value === value;
                                    const focused = idx === activeIndex;
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            role="option"
                                            aria-selected={selected}
                                            data-opt-idx={idx}
                                            onMouseEnter={() => setActiveIndex(idx)}
                                            onClick={() => handleSelect(opt.value)}
                                            className={clsx(
                                                'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs md:text-sm transition-colors cursor-pointer text-left',
                                                selected
                                                    ? 'bg-blue-50 text-blue-700 font-semibold'
                                                    : focused
                                                      ? 'bg-slate-100/90 text-slate-900 font-medium'
                                                      : 'text-slate-700 hover:bg-slate-50 font-normal'
                                            )}
                                        >
                                            <span className="flex items-center gap-1.5 min-w-0 truncate">
                                                <span className="truncate">{opt.label}</span>
                                                {opt.badge && (
                                                    <span
                                                        className={clsx(
                                                            'inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border leading-none shrink-0',
                                                            opt.badgeClass ||
                                                                'bg-blue-50 text-blue-700 border-blue-200'
                                                        )}
                                                    >
                                                        {opt.badge}
                                                    </span>
                                                )}
                                                {opt.subLabel && (
                                                    <span className="text-[11px] text-slate-400 truncate">
                                                        {opt.subLabel}
                                                    </span>
                                                )}
                                            </span>

                                            <span className="flex items-center gap-1.5 shrink-0">
                                                {typeof opt.count === 'number' && (
                                                    <span
                                                        className={clsx(
                                                            'gov-num text-[11px] px-1.5 py-0.5 rounded-full font-medium',
                                                            selected
                                                                ? 'bg-blue-100/80 text-blue-700'
                                                                : 'bg-slate-100 text-slate-500'
                                                        )}
                                                    >
                                                        {opt.count}
                                                        {opt.countSuffix ?? '家'}
                                                    </span>
                                                )}
                                                {selected && (
                                                    <Check className="w-4 h-4 text-blue-600 shrink-0" />
                                                )}
                                            </span>
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}

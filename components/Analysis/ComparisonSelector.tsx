'use client';

import { useState, useRef, useEffect } from 'react';
import { Check, ChevronsUpDown, X, Factory, MapPin } from 'lucide-react';

export type ComparisonMode = 'industry' | 'town';

interface ComparisonSelectorProps {
    mode: ComparisonMode;
    onModeChange: (mode: ComparisonMode) => void;
    items: string[];
    selectedItems: string[];
    onSelectionChange: (items: string[]) => void;
    loading?: boolean;
}

export function ComparisonSelector({
    mode,
    onModeChange,
    items,
    selectedItems,
    onSelectionChange,
    loading = false,
}: ComparisonSelectorProps) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [limitTip, setLimitTip] = useState('');
    const containerRef = useRef<HTMLDivElement>(null);

    const filteredItems = items.filter((item) =>
        item.toLowerCase().includes(search.toLowerCase())
    );

    const toggleItem = (item: string) => {
        if (selectedItems.includes(item)) {
            setLimitTip('');
            onSelectionChange(selectedItems.filter((i) => i !== item));
        } else {
            if (selectedItems.length >= 5) {
                setLimitTip('同屏最多同时对比 5 个对象，请先移除一项再添加');
                return;
            }
            setLimitTip('');
            onSelectionChange([...selectedItems, item]);
        }
    };

    useEffect(() => {
        if (!limitTip) return;
        const timer = setTimeout(() => setLimitTip(''), 3000);
        return () => clearTimeout(timer);
    }, [limitTip]);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div className="bg-white p-4 rounded-xl shadow-xs border border-slate-100 space-y-2.5">
            <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                {/* Mode Switcher */}
                <div className="flex bg-slate-100 p-1 rounded-lg">
                    <button
                        type="button"
                        onClick={() => {
                            setLimitTip('');
                            onModeChange('industry');
                        }}
                        className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-all cursor-pointer ${
                            mode === 'industry'
                                ? 'bg-white text-blue-600 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <Factory className="w-4 h-4" />
                        行业对比
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setLimitTip('');
                            onModeChange('town');
                        }}
                        className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-all cursor-pointer ${
                            mode === 'town'
                                ? 'bg-white text-emerald-600 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                        <MapPin className="w-4 h-4" />
                        区域对比
                    </button>
                </div>

                {/* Multi-Select Dropdown */}
                <div className="relative flex-1 w-full md:max-w-xl" ref={containerRef}>
                    <div
                        className="flex flex-wrap gap-2 items-center min-h-[42px] px-3 py-2 bg-slate-50/80 hover:bg-white border border-slate-200 rounded-xl cursor-text focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-500 transition-all"
                        onClick={() => setOpen(true)}
                    >
                        {selectedItems.length === 0 && !open && (
                            <span className="text-slate-400 text-sm">
                                请选择{mode === 'industry' ? '行业' : '乡镇'}（最多 5 项）…
                            </span>
                        )}

                        {selectedItems.map((item) => (
                            <span
                                key={item}
                                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold ${
                                    mode === 'industry'
                                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}
                            >
                                {item}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        toggleItem(item);
                                    }}
                                    className="hover:bg-black/5 rounded-full p-0.5 cursor-pointer"
                                >
                                    <X className="w-3 h-3" />
                                </button>
                            </span>
                        ))}

                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="flex-1 min-w-[80px] outline-none text-sm bg-transparent text-slate-800 placeholder:text-slate-400"
                            placeholder={selectedItems.length === 0 ? '' : '搜索…'}
                            onFocus={() => setOpen(true)}
                        />

                        <ChevronsUpDown className="w-4 h-4 text-slate-400 ml-auto shrink-0" />
                    </div>

                    {/* Dropdown Menu */}
                    {open && (
                        <div className="absolute z-50 w-full mt-2 bg-white rounded-xl shadow-xl border border-slate-200 max-h-64 overflow-y-auto">
                            {loading ? (
                                <div className="p-4 text-center text-slate-500 text-sm">加载中…</div>
                            ) : filteredItems.length === 0 ? (
                                <div className="p-4 text-center text-slate-400 text-sm">无匹配项</div>
                            ) : (
                                <div className="p-1.5 space-y-0.5">
                                    {filteredItems.map((item) => {
                                        const isSelected = selectedItems.includes(item);
                                        return (
                                            <button
                                                key={item}
                                                type="button"
                                                onClick={() => toggleItem(item)}
                                                className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-lg transition-colors cursor-pointer ${
                                                    isSelected
                                                        ? mode === 'industry'
                                                            ? 'bg-blue-50 text-blue-700 font-semibold'
                                                            : 'bg-emerald-50 text-emerald-700 font-semibold'
                                                        : 'text-slate-700 hover:bg-slate-50'
                                                }`}
                                            >
                                                <span>{item}</span>
                                                {isSelected && <Check className="w-4 h-4" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {limitTip && (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 font-medium">
                    {limitTip}
                </div>
            )}
        </div>
    );
}

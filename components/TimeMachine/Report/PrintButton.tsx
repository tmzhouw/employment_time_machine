'use client';

import React from 'react';
import { Printer } from 'lucide-react';

export function PrintButton() {
    return (
        <button
            onClick={() => window.print()}
            className="fixed bottom-8 right-8 bg-[#1E3A5F] hover:bg-[#274C77] text-white px-4 py-3 rounded-xl shadow-lg border border-white/15 transition-colors z-50 no-print print:hidden flex items-center gap-2 font-semibold text-sm cursor-pointer"
            title="打印或另存为 A4 公文 PDF"
            aria-label="打印报告"
        >
            <Printer className="w-4 h-4 text-[#D9B244]" />
            <span>打印 / 导出 PDF</span>
        </button>
    );
}

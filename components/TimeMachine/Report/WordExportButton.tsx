'use client';

import React, { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import {
    exportStructuredOfficialWord,
    type WordReportExportPayload,
} from '@/lib/word-report-builder';

export async function exportReportDomToWord(filenameBase = '天门市用工情况分析报告') {
    const reportElement = document.getElementById('report-content');
    if (!reportElement) {
        throw new Error('未找到报告正文区域');
    }

    const clone = reportElement.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.no-print').forEach((el) => el.remove());

    const originalSvgs = reportElement.querySelectorAll('svg');
    const clonedSvgs = clone.querySelectorAll('svg');

    for (let i = 0; i < originalSvgs.length; i++) {
        const originalSvg = originalSvgs[i];
        const clonedSvg = clonedSvgs[i];
        if (!originalSvg || !clonedSvg) continue;

        const { width, height } = originalSvg.getBoundingClientRect();
        if (width <= 0 || height <= 0) continue;

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const svgData = new XMLSerializer().serializeToString(originalSvg);
        const scale = 2;
        canvas.width = width * scale;
        canvas.height = height * scale;

        const img = new Image();
        const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);

        await new Promise((resolve) => {
            img.onload = () => {
                if (ctx) {
                    ctx.fillStyle = 'white';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                }
                resolve(null);
            };
            img.onerror = () => resolve(null);
            img.src = url;
        });

        try {
            const pngData = canvas.toDataURL('image/png');
            const imgElement = document.createElement('img');
            imgElement.src = pngData;
            imgElement.width = Math.round(width);
            imgElement.style.maxWidth = '100%';
            clonedSvg.parentNode?.replaceChild(imgElement, clonedSvg);
        } catch {
            // Ignore tainted SVG fallback
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    const styles = `
        <style>
            body { font-family: 'FangSong', 'SimSun', '宋体', serif; font-size: 12pt; color: #1e293b; }
            table { border-collapse: collapse; width: 100%; margin-bottom: 18px; }
            th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; font-size: 10.5pt; }
            th { background-color: #1e3a5f; color: #ffffff; font-weight: bold; }
            h1 { font-size: 20pt; text-align: center; font-weight: bold; color: #1e3a5f; margin-bottom: 14px; }
            h2 { font-size: 14.5pt; font-weight: bold; color: #1e3a5f; margin-top: 22px; margin-bottom: 12px; border-bottom: 2px solid #1e3a5f; padding-bottom: 4px; }
            h3 { font-size: 12pt; font-weight: bold; margin-top: 14px; margin-bottom: 8px; color: #2c5282; }
            p { text-indent: 2em; line-height: 1.65; margin-bottom: 8px; }
            .text-center { text-align: center; text-indent: 0; }
            .text-right { text-align: right; }
            .data-highlight { color: #8a6a00; font-weight: bold; }
        </style>
    `;

    const htmlContent = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
            <meta charset='utf-8'>
            <title>${filenameBase}</title>
            ${styles}
        </head>
        <body>
            ${clone.innerHTML}
        </body>
        </html>
    `;

    const blob = new Blob([htmlContent], { type: 'application/msword;charset=utf-8' });
    const downloadLink = document.createElement('a');
    downloadLink.href = URL.createObjectURL(blob);
    downloadLink.download = `${filenameBase}.doc`;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    setTimeout(() => URL.revokeObjectURL(downloadLink.href), 500);
}

export function WordExportButton({
    filenameBase = `天门市就业报告_${new Date().toISOString().split('T')[0]}`,
    inline = false,
    reportData,
}: {
    filenameBase?: string;
    inline?: boolean;
    reportData?: WordReportExportPayload;
}) {
    const [isExporting, setIsExporting] = useState(false);

    const handleExport = async () => {
        if (isExporting) return;
        try {
            setIsExporting(true);
            if (reportData) {
                await exportStructuredOfficialWord(reportData);
            } else {
                await exportReportDomToWord(filenameBase);
            }
        } catch (error) {
            console.error('Export failed:', error);
        } finally {
            setIsExporting(false);
        }
    };

    if (inline) {
        return (
            <button
                type="button"
                onClick={handleExport}
                disabled={isExporting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs sm:text-sm font-semibold transition-colors shadow-xs cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
                {isExporting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                    <FileText className="w-4 h-4" />
                )}
                <span>{isExporting ? '生成中…' : '导出 Word 公文'}</span>
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className={clsx(
                'fixed bottom-24 right-8 bg-blue-600 hover:bg-blue-700 text-white p-4 rounded-full shadow-lg transition-all duration-200 z-50 no-print print:hidden flex items-center justify-center group disabled:opacity-70 cursor-pointer'
            )}
            title="导出 Word 公文"
            aria-label="导出 Word"
        >
            {isExporting ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
            <span className="max-w-0 overflow-hidden group-hover:max-w-xs group-hover:ml-2 transition-all duration-300 whitespace-nowrap opacity-0 group-hover:opacity-100 text-sm font-medium">
                {isExporting ? '导出中…' : '导出 Word'}
            </span>
        </button>
    );
}

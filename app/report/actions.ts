'use server';

import { revalidatePath } from 'next/cache';
import { requireGovViewerOrAdmin, requireSuperAdmin } from '@/lib/auth';
import { writeAuditLog } from '@/lib/audit';
import {
    saveGeneratedReportConclusion,
    updateSingleConclusionParagraph,
    type ConclusionItem,
    type StoredReportConclusion,
} from '@/lib/report-conclusion-store';

export async function saveGeneratedConclusionAction(input: {
    periodKey: string;
    year: string;
    period: string;
    conclusions: ConclusionItem[];
    suggestions: ConclusionItem[];
    overwrite?: boolean;
}): Promise<{ data: StoredReportConclusion | null; error?: string }> {
    try {
        const user = await requireGovViewerOrAdmin();
        const allowOverwrite = Boolean(input.overwrite) && user.role === 'SUPER_ADMIN';
        if (input.overwrite && user.role !== 'SUPER_ADMIN') {
            return { data: null, error: '仅市级总管可重新生成并覆盖报告结论' };
        }

        const saved = await saveGeneratedReportConclusion({
            periodKey: input.periodKey,
            year: input.year,
            period: input.period,
            conclusions: input.conclusions,
            suggestions: input.suggestions,
            userId: user.id,
            username: user.username,
            overwrite: allowOverwrite,
        });

        if (allowOverwrite) {
            await writeAuditLog({
                adminId: user.id,
                action: 'REGENERATE_REPORT_CONCLUSION',
                details: {
                    periodKey: input.periodKey,
                    year: input.year,
                    period: input.period,
                },
            });
        }

        revalidatePath('/report');
        return { data: saved };
    } catch (err: any) {
        return { data: null, error: err?.message || '保存生成结论失败' };
    }
}

export async function updateConclusionParagraphAction(input: {
    periodKey: string;
    year: string;
    period: string;
    section: 'conclusions' | 'suggestions';
    index: number;
    title: string;
    content: string;
    currentConclusions: ConclusionItem[];
    currentSuggestions: ConclusionItem[];
}): Promise<{ data: StoredReportConclusion | null; error?: string }> {
    try {
        const admin = await requireSuperAdmin();
        const updated = await updateSingleConclusionParagraph({
            periodKey: input.periodKey,
            year: input.year,
            period: input.period,
            section: input.section,
            index: input.index,
            title: input.title,
            content: input.content,
            currentConclusions: input.currentConclusions,
            currentSuggestions: input.currentSuggestions,
            userId: admin.id,
            username: admin.username,
        });

        await writeAuditLog({
            adminId: admin.id,
            action: 'EDIT_REPORT_CONCLUSION',
            details: {
                periodKey: input.periodKey,
                section: input.section === 'conclusions' ? '主要结论' : '对策建议',
                paragraphIndex: input.index + 1,
                title: input.title.trim(),
            },
        });

        revalidatePath('/report');
        return { data: updated };
    } catch (err: any) {
        return { data: null, error: err?.message || '更新段落失败' };
    }
}

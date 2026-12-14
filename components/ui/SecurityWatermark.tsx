'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { fetchNavSessionOnce } from '@/components/TimeMachine/NavBar';

/**
 * 政务防截图溯源极淡动态暗水印（约 1.8% 透明度，肉眼几乎无感但截图拉对比度可溯源，打印 PDF 自动隐藏）
 */
export function SecurityWatermark({ mode = 'fixed' }: { mode?: 'fixed' | 'absolute' }) {
    const [username, setUsername] = useState<string>('');
    const [dateStr, setDateStr] = useState<string>('');

    useEffect(() => {
        let active = true;
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        setDateStr(`${y}-${m}-${d}`);

        fetchNavSessionOnce().then((user) => {
            if (active && user?.username) {
                setUsername(user.username);
            }
        });
        return () => {
            active = false;
        };
    }, []);

    const bgImage = useMemo(() => {
        if (!username) return undefined;
        const safeText = `${username} · ${dateStr}`
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="240"><text x="28" y="130" fill="#0f172a" fill-opacity="0.018" font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="400" transform="rotate(-22 160 120)">${safeText}</text></svg>`;
        return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
    }, [username, dateStr]);

    if (!bgImage) return null;

    return (
        <div
            aria-hidden="true"
            className={`${
                mode === 'fixed' ? 'fixed inset-0 z-30' : 'absolute inset-0 z-20'
            } pointer-events-none select-none print:hidden no-print`}
            style={{
                backgroundImage: bgImage,
                backgroundRepeat: 'repeat',
            }}
        />
    );
}

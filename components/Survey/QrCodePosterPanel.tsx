'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  QrCode,
} from 'lucide-react';
import { SURVEY_TITLE } from '@/lib/survey-schema';

interface QrCodePosterPanelProps {
  onToast?: (type: 'success' | 'error', message: string) => void;
}

function wrapChineseText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function QrCodePosterPanel({ onToast }: QrCodePosterPanelProps) {
  const [surveyUrl, setSurveyUrl] = useState<string>('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [generatingPoster, setGeneratingPoster] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setSurveyUrl(`${window.location.origin}/survey`);
    }
  }, []);

  useEffect(() => {
    if (!surveyUrl) return;
    let active = true;
    QRCode.toDataURL(surveyUrl, {
      errorCorrectionLevel: 'H',
      width: 1000,
      margin: 2,
      color: {
        dark: '#1B5AA6',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error('Failed to generate QR code:', err);
      });
    return () => {
      active = false;
    };
  }, [surveyUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(surveyUrl);
      setCopied(true);
      onToast?.('success', '问卷链接已复制到剪贴板');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast?.('error', '复制失败，请手动选中链接复制');
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = '2026天门市返乡就业创业意愿调查问卷_二维码.png';
    link.click();
    onToast?.('success', '高清二维码已开始下载');
  };

  const handleDownloadPosterPng = async () => {
    if (!qrDataUrl || generatingPoster) return;
    setGeneratingPoster(true);
    try {
      const width = 1240;
      const height = 1754;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      // Background: warm civic paper
      ctx.fillStyle = '#F3F6FA';
      ctx.fillRect(0, 0, width, height);

      // Top Deep Blue Header Band
      const headerGrad = ctx.createLinearGradient(0, 0, width, 560);
      headerGrad.addColorStop(0, '#0F386B');
      headerGrad.addColorStop(0.55, '#1B5AA6');
      headerGrad.addColorStop(1, '#2B6EC2');
      ctx.fillStyle = headerGrad;
      ctx.fillRect(0, 0, width, 540);

      // Decorative golden rule
      ctx.fillStyle = '#D4A34F';
      ctx.fillRect(0, 534, width, 8);

      // Header Tag
      ctx.fillStyle = '#E7CA8B';
      ctx.font = '600 30px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('天门市人力资源和社会保障局', width / 2, 130);

      // Small gold divider bar
      ctx.fillStyle = '#E7CA8B';
      ctx.fillRect(width / 2 - 48, 156, 96, 4);

      // Main Title (wrapped)
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 58px "Songti SC", "Noto Serif SC", "Microsoft YaHei", serif';
      const titleLines = wrapChineseText(ctx, SURVEY_TITLE, width - 160);
      let y = 248;
      for (const line of titleLines) {
        ctx.fillText(line, width / 2, y);
        y += 80;
      }

      // Subtitle badge text
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = '400 28px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
      ctx.fillText('2026年度专项调研 · 填写约需2–3分钟', width / 2, 476);

      // Central Elevated White Card
      const cardX = 120;
      const cardY = 610;
      const cardW = width - 240;
      const cardH = 920;

      ctx.save();
      ctx.shadowColor = 'rgba(27, 90, 166, 0.14)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 16;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 36);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#D4DFEC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 36);
      ctx.stroke();

      // Invitation text inside card
      ctx.fillStyle = '#1B5AA6';
      ctx.font = '600 34px "Songti SC", "Noto Serif SC", "Microsoft YaHei", serif';
      ctx.fillText('诚邀广大在外天门乡亲扫码建言', width / 2, cardY + 96);

      ctx.fillStyle = '#556980';
      ctx.font = '400 26px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
      ctx.fillText('精准对接家乡特色产业岗位与创业扶持政策', width / 2, cardY + 148);

      // Load and draw QR Code centered
      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = qrDataUrl;
      });

      const qrSize = 540;
      const qrX = (width - qrSize) / 2;
      const qrY = cardY + 195;

      // Subtle frame around QR
      ctx.strokeStyle = '#C2D7F0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(qrX - 20, qrY - 20, qrSize + 40, qrSize + 40, 24);
      ctx.stroke();

      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

      // Scan instruction below QR
      ctx.fillStyle = '#1B5AA6';
      ctx.font = '700 34px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
      ctx.fillText('打开微信“扫一扫”立即参与调研', width / 2, qrY + qrSize + 88);

      ctx.fillStyle = '#6E8197';
      ctx.font = '400 24px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
      ctx.fillText('长按识别二维码或扫描打印张贴海报均可填写', width / 2, qrY + qrSize + 134);

      // Footer note
      ctx.fillStyle = '#6D8096';
      ctx.font = '400 24px "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
      ctx.fillText(
        '所有数据仅用于天门市人力资源和社会保障局统计分析与政策优化',
        width / 2,
        1635
      );
      ctx.fillStyle = '#96A7BA';
      ctx.font = '400 20px "PingFang SC", sans-serif';
      ctx.fillText(surveyUrl, width / 2, 1682);

      const posterUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = posterUrl;
      link.download = '2026天门市返乡就业创业意愿调查问卷_官方扫码海报.png';
      link.click();
      onToast?.('success', '官方扫码宣传海报已生成并开始下载');
    } catch (err) {
      console.error(err);
      onToast?.('error', '海报生成失败，请重试');
    } finally {
      setGeneratingPoster(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: QR Code Preview Card */}
      <div className="lg:col-span-5 rounded-2xl bg-white border border-[#DCE5F0] p-6 flex flex-col items-center text-center shadow-[0_2px_14px_-6px_rgba(27,90,166,0.08)]">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAF2FC] text-[#1B5AA6] text-xs font-semibold mb-4">
          <QrCode className="w-3.5 h-3.5" />
          <span>实时绑定当前访问网址</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border-2 border-[#C8DCF2] shadow-inner">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="问卷访问二维码"
              className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
            />
          ) : (
            <div className="w-56 h-56 sm:w-64 sm:h-64 rounded-xl bg-[#EDF2F8] animate-pulse" />
          )}
        </div>

        <p className="mt-4 text-sm font-semibold text-[#1A293D]">微信扫一扫 · 参与问卷调查</p>
        <p className="mt-1 text-xs text-[#677B91] break-all max-w-xs">{surveyUrl}</p>

        <div className="mt-5 w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDownloadQrPng}
            disabled={!qrDataUrl}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B5AA6] text-white text-sm font-semibold hover:bg-[#144684] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>下载纯二维码</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPosterPng}
            disabled={!qrDataUrl || generatingPoster}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#c58b32] text-white text-sm font-semibold hover:bg-[#ad7827] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
            <span>{generatingPoster ? '生成中...' : '下载宣传海报'}</span>
          </button>
        </div>
      </div>

      {/* Right: Distribution Guide & URL Copy */}
      <div className="lg:col-span-7 space-y-5">
        <div className="rounded-2xl bg-white border border-[#DCE5F0] p-6 shadow-[0_2px_14px_-6px_rgba(27,90,166,0.08)]">
          <h3 className="font-editorial text-lg font-bold text-[#16253A] mb-2">
            问卷访问链接与分发说明
          </h3>
          <p className="text-sm text-[#546880] leading-relaxed mb-4">
            下方二维码和海报会自动绑定您当前打开的网站域名（指向公开免登录填报地址{' '}
            <code className="text-[#1B5AA6] font-mono text-xs bg-[#EEF4FC] px-1.5 py-0.5 rounded">
              /survey
            </code>
            ）。部署至正式公网域名后进入本页，即可下载<strong className="text-[#16253A]">长期有效</strong>的高清二维码与 A4 扫码海报。
          </p>

          <label className="block text-xs font-medium text-[#5B6F86] mb-1.5">
            当前问卷访问地址
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={surveyUrl}
              className="flex-1 rounded-xl border border-[#CCD9E8] bg-[#F6F9FC] px-3.5 py-2.5 text-sm text-[#1E2F44] font-mono"
            />
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#1B5AA6] text-[#1B5AA6] text-sm font-semibold hover:bg-[#EAF2FC] transition-colors shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? '已复制' : '复制链接'}</span>
            </button>
            <a
              href={surveyUrl || '/survey'}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#EDF4FC] text-[#1B5AA6] text-sm font-medium hover:bg-[#DCE9F9] transition-colors shrink-0"
            >
              <ExternalLink className="w-4 h-4" />
              <span>打开填报页</span>
            </a>
          </div>
        </div>

        <div className="rounded-2xl bg-[#F6F9FC] border border-[#D8E2EE] p-6 space-y-3">
          <h4 className="text-sm font-semibold text-[#1B5AA6]">推荐使用场景</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#4B5F77] leading-relaxed">
            <div className="rounded-xl bg-white border border-[#E0E8F2] p-3.5">
              <p className="font-semibold text-[#1A293D] mb-1">微信群 / 朋友圈转发</p>
              <p>
                点击“下载宣传海报”保存高清竖版海报图，直接转发至乡镇联络群、驻外商会群，乡亲长按图片即可识别扫码填写。
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#E0E8F2] p-3.5">
              <p className="font-semibold text-[#1A293D] mb-1">线下招聘会 / 政务大厅张贴</p>
              <p>
                海报采用 1240×1754 标准 A4 比例与高容错二维码，可直接彩色打印张贴于人社大厅、车站、返乡服务驿站。
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

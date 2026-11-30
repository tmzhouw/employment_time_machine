export interface WordReportExportPayload {
    periodInfo: {
        year: string;
        period: string;
        isQuarterly: boolean;
        quarterNum: number | null;
        isComplete: boolean;
        reportTitle: string;
        reportSubtitle: string;
        exportFilenameBase: string;
        periodLabel: string;
        shortScopeText: string;
        endPointLabel: string;
        baselineLabel: string;
        seasonalTheme: string;
    };
    summary: {
        totalCompanies: number;
        endEmployees: number;
        avgEmployees: number;
        baselineEmployees: number;
        totalNewHires: number;
        totalResigned: number;
        netGrowth: number;
        growthRate: number;
        yoyGrowthRate: number | null;
        endShortage: number;
        shortageRate: string;
        shortageRateNum: number;
        turnoverRateNum: number;
        topIndustriesShare: number;
        topIndustryName: string;
        topIndustrySharePct: number;
        topTowns: string[];
        topTownsShare: number;
        topShortageIndustry: string;
        topTurnoverIndustry: string;
        talentGeneralTechPct: number;
        growthTrend: 'up' | 'down' | 'stable';
    };
    quarterlyBreakdown: {
        key: string;
        label: string;
        monthSpan: string;
        isComplete: boolean;
        avgEmployees: number;
        endEmployees: number;
        newHires: number;
        attrition: number;
        shortageRate: string;
        qoqRate: number | null;
    }[];
    barTrendData: {
        month: string;
        total: number;
        shortage: number;
        newHires: number;
        attrition: number;
    }[];
    distData: { name: string; value: number }[];
    industryData: {
        category: string;
        name: string;
        companyCount: number;
        avgEmployees: number;
        growthRate: number;
        totalNewHires: number;
        netGrowth: number;
        totalVacancy: number;
        topCompanies: {
            name: string;
            avgEmployees: number;
            newHires: number;
            attrition: number;
            vacancy: number;
        }[];
        topTowns: { name: string; employees: number }[];
    }[];
    townData: {
        name: string;
        companies: number;
        employees: number;
        percentage: number;
    }[];
    talentData: {
        type: string;
        count: number;
        percentage: number;
    }[];
    salaryBenchmarks?: {
        generalAvg: number;
        techAvg: number;
        mgmtAvg: number;
        plannedRecruitment: number;
    };
}

interface CapturedChartImage {
    dataUrl: string;
    width: number;
    height: number;
    autoLegendHtml?: string;
}

function escapeHtml(str: string | number | null | undefined): string {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function inlineSvgComputedStyles(origSvg: SVGSVGElement, cloneSvg: SVGSVGElement) {
    const origNodes = origSvg.querySelectorAll('*');
    const cloneNodes = cloneSvg.querySelectorAll('*');
    const styleProps = [
        'fill',
        'stroke',
        'stroke-width',
        'stroke-dasharray',
        'opacity',
        'font-size',
        'font-weight',
        'font-family',
        'text-anchor',
    ];

    for (let i = 0; i < origNodes.length; i++) {
        const origEl = origNodes[i] as Element;
        const cloneEl = cloneNodes[i] as HTMLElement | SVGElement | undefined;
        if (!cloneEl || !('style' in cloneEl)) continue;

        const computed = window.getComputedStyle(origEl);
        const inlineParts: string[] = [];
        for (const prop of styleProps) {
            const val = computed.getPropertyValue(prop);
            if (val) {
                inlineParts.push(`${prop}:${val}`);
            }
        }
        if (origEl.tagName.toLowerCase() === 'text' || origEl.tagName.toLowerCase() === 'tspan') {
            inlineParts.push('font-family:"PingFang SC","Microsoft YaHei","SimHei",sans-serif');
        }
        const existing = cloneEl.getAttribute('style') || '';
        cloneEl.setAttribute('style', `${existing};${inlineParts.join(';')}`);
    }
}

async function captureTaggedChart(
    chartKey: string,
    targetWordWidth = 450
): Promise<CapturedChartImage | null> {
    const wrapper = document.querySelector(`[data-word-chart="${chartKey}"]`);
    if (!wrapper) return null;

    // Pick the largest SVG inside wrapper (avoids 14x14 Recharts legend swatch SVGs!)
    const allSvgs = Array.from(wrapper.querySelectorAll('svg')) as SVGSVGElement[];
    let origSvg: SVGSVGElement | null = null;
    let bestArea = 0;
    let bestRect: DOMRect | null = null;

    for (const candidate of allSvgs) {
        const r = candidate.getBoundingClientRect();
        const area = r.width * r.height;
        if (r.width >= 80 && r.height >= 80 && area > bestArea) {
            bestArea = area;
            origSvg = candidate;
            bestRect = r;
        }
    }

    if (!origSvg || !bestRect) return null;
    const rect = bestRect;

    // Extract HTML legend items if Recharts rendered a legend outside the main SVG
    const legendItems = Array.from(wrapper.querySelectorAll('.recharts-legend-item'));
    let autoLegendHtml = '';
    if (legendItems.length > 0) {
        const parts: string[] = [];
        for (const li of legendItems) {
            const label = (li.textContent || '').trim();
            if (!label) continue;
            const swatchPath = li.querySelector('svg path, svg rect, svg circle') as Element | null;
            const color = swatchPath
                ? window.getComputedStyle(swatchPath).fill || '#1E3A5F'
                : '#1E3A5F';
            parts.push(
                `<span style="margin:0 6pt;"><span style="color:${escapeHtml(color)};">■</span> ${escapeHtml(label)}</span>`
            );
        }
        if (parts.length > 0) {
            autoLegendHtml = parts.join(' ');
        }
    }

    const cloneSvg = origSvg.cloneNode(true) as SVGSVGElement;
    cloneSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    cloneSvg.setAttribute('width', String(rect.width));
    cloneSvg.setAttribute('height', String(rect.height));
    inlineSvgComputedStyles(origSvg, cloneSvg);

    const svgData = new XMLSerializer().serializeToString(cloneSvg);
    const scale = 2.5;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(rect.width * scale);
    canvas.height = Math.round(rect.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    try {
        await new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve();
            };
            img.onerror = () => resolve();
            img.src = url;
        });

        const dataUrl = canvas.toDataURL('image/png');
        const aspect = rect.height / rect.width;
        const wordWidth = Math.min(targetWordWidth, Math.round(rect.width));
        const wordHeight = Math.max(90, Math.round(wordWidth * aspect));
        return { dataUrl, width: wordWidth, height: wordHeight, autoLegendHtml };
    } catch {
        return null;
    } finally {
        URL.revokeObjectURL(url);
    }
}

function renderChartBlock(
    chart: CapturedChartImage | null,
    caption: string,
    legendNote?: string
): string {
    if (!chart) return '';
    const finalLegend = legendNote
        ? escapeHtml(legendNote)
        : chart.autoLegendHtml || '';
    return `
        <div style="text-align:center; margin: 10pt 0 14pt 0; page-break-inside: avoid;">
            <p class="chart-caption">${escapeHtml(caption)}</p>
            <div style="text-align:center; border: 0.5pt solid #CBD5E1; padding: 8pt; background:#FFFFFF;">
                <img src="${chart.dataUrl}" width="${chart.width}" height="${chart.height}" style="width:${chart.width}px; height:${chart.height}px;" alt="${escapeHtml(caption)}" />
                ${finalLegend ? `<p class="chart-legend">${finalLegend}</p>` : ''}
            </div>
        </div>
    `;
}

function extractLiveConclusionHtml(): string {
    const container = document.getElementById('report-conclusion-export');
    if (!container) return '';

    const blocks: string[] = [];
    const elements = container.querySelectorAll('h3, p');
    elements.forEach((el) => {
        const tag = el.tagName.toLowerCase();
        const text = (el.textContent || '').trim();
        if (!text) return;
        if (tag === 'h3') {
            blocks.push(`<p class="sub-heading">${escapeHtml(text)}</p>`);
        } else {
            const strongEl = el.querySelector('strong');
            if (strongEl) {
                const strongTxt = (strongEl.textContent || '').trim();
                const fullTxt = text;
                const idx = fullTxt.indexOf(strongTxt);
                if (idx !== -1) {
                    const prefix = escapeHtml(fullTxt.slice(0, idx));
                    const rest = escapeHtml(fullTxt.slice(idx + strongTxt.length));
                    blocks.push(
                        `<p class="body-p">${prefix}<b>${escapeHtml(strongTxt)}</b>${rest}</p>`
                    );
                    return;
                }
            }
            blocks.push(`<p class="body-p">${escapeHtml(text)}</p>`);
        }
    });

    return blocks.join('\n');
}

export async function exportStructuredOfficialWord(payload: WordReportExportPayload) {
    const {
        periodInfo,
        summary,
        quarterlyBreakdown,
        barTrendData,
        distData,
        industryData,
        townData,
        talentData,
        salaryBenchmarks,
    } = payload;

    // 1. Capture live high-DPI charts with inlined styles & exact dimensions
    const [trendLineImg, trendBarImg, indPieImg, townBarImg, talentPieImg] = await Promise.all([
        captureTaggedChart('trend-line', 445),
        captureTaggedChart('trend-bar', 445),
        captureTaggedChart('industry-pie', 340),
        captureTaggedChart('town-bar', 445),
        captureTaggedChart('talent-pie', 340),
    ]);

    const pillarImgs = await Promise.all(
        industryData.map((_, idx) => captureTaggedChart(`pillar-${idx}`, 435))
    );

    const liveConclusionHtml = extractLiveConclusionHtml();

    const now = new Date();
    const issueDateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;
    const townText =
        summary.topTowns.length >= 2
            ? `${summary.topTowns[0]}、${summary.topTowns[1]}`
            : summary.topTowns[0] || '重点乡镇';
    const yoyDisplay =
        typeof summary.yoyGrowthRate === 'number'
            ? `${summary.yoyGrowthRate > 0 ? '+' : ''}${summary.yoyGrowthRate}%`
            : '基期对照';

    const peakEmpItem =
        barTrendData.length > 0
            ? [...barTrendData].sort((a, b) => b.total - a.total)[0]
            : null;
    const peakHireItem =
        barTrendData.length > 0
            ? [...barTrendData].sort((a, b) => b.newHires - a.newHires)[0]
            : null;

    const top1Ind = distData[0];
    const top2Ind = distData[1];
    const top1IndPct =
        top1Ind && summary.endEmployees > 0
            ? ((top1Ind.value / summary.endEmployees) * 100).toFixed(1)
            : '0.0';
    const top2IndPct =
        top2Ind && summary.endEmployees > 0
            ? ((top2Ind.value / summary.endEmployees) * 100).toFixed(1)
            : '0.0';

    const hasSalary = Boolean(
        salaryBenchmarks &&
            (salaryBenchmarks.generalAvg > 0 ||
                salaryBenchmarks.techAvg > 0 ||
                salaryBenchmarks.mgmtAvg > 0)
    );
    const totalTalentShortage = talentData.reduce((s, r) => s + r.count, 0);

    // Quarterly synthesis table HTML (for annual / stage summary)
    const quarterlyTableHtml =
        !periodInfo.isQuarterly && quarterlyBreakdown.length > 0
            ? `
        <p class="table-caption">表1：${escapeHtml(periodInfo.year)}年分季度用工核心指标对比表</p>
        <table class="doc-table">
            <thead>
                <tr>
                    <th>季度期次</th>
                    <th>涵盖月份</th>
                    <th class="num">季末在岗(人)</th>
                    <th class="num">季内月均(人)</th>
                    <th class="num">累计新招(人)</th>
                    <th class="num">累计流失(人)</th>
                    <th class="num">季末缺工率</th>
                    <th class="num">较上季末环比</th>
                </tr>
            </thead>
            <tbody>
                ${quarterlyBreakdown
                    .map(
                        (q) => `
                    <tr>
                        <td><b>${escapeHtml(q.label)}</b>${!q.isComplete ? '（进行中）' : ''}</td>
                        <td>${escapeHtml(q.monthSpan)}</td>
                        <td class="num"><b>${q.endEmployees.toLocaleString()}</b></td>
                        <td class="num">${q.avgEmployees.toLocaleString()}</td>
                        <td class="num">${q.newHires.toLocaleString()}</td>
                        <td class="num">${q.attrition.toLocaleString()}</td>
                        <td class="num">${escapeHtml(q.shortageRate)}</td>
                        <td class="num">${q.qoqRate !== null ? `${q.qoqRate > 0 ? '+' : ''}${q.qoqRate}%` : '—'}</td>
                    </tr>`
                    )
                    .join('')}
            </tbody>
        </table>
    `
            : '';

    const tblOffset = !periodInfo.isQuarterly && quarterlyBreakdown.length > 0 ? 1 : 0;

    // Six Pillars detailed blocks
    const pillarsHtml = industryData
        .map((ind, idx) => {
            const cnNums = ['一', '二', '三', '四', '五', '六', '七', '八'];
            const chartBlock = renderChartBlock(
                pillarImgs[idx],
                `附图${idx + 1}：${ind.name}产业期内各月在岗用工趋势`
            );
            const townsLine = ind.topTowns
                .map((t) => `${escapeHtml(t.name)}（${t.employees.toLocaleString()}人）`)
                .join('、');

            return `
            <div style="margin-bottom: 14pt; page-break-inside: avoid;">
                <p class="sub-heading">（${cnNums[idx] || idx + 1}）${escapeHtml(ind.name)}产业用工分析（${escapeHtml(ind.category)} · ${ind.companyCount}家监测企业）</p>
                <table class="kpi-table" style="margin-bottom: 8pt;">
                    <tr>
                        <td width="25%">
                            <div class="kpi-label">期内月均在岗</div>
                            <div class="kpi-val">${ind.avgEmployees.toLocaleString()} 人</div>
                        </td>
                        <td width="25%">
                            <div class="kpi-label">较${escapeHtml(periodInfo.baselineLabel)}增长率</div>
                            <div class="kpi-val">${ind.growthRate >= 0 ? '+' : ''}${ind.growthRate}%</div>
                        </td>
                        <td width="25%">
                            <div class="kpi-label">${escapeHtml(periodInfo.shortScopeText)}新招</div>
                            <div class="kpi-val">${ind.totalNewHires.toLocaleString()} 人</div>
                        </td>
                        <td width="25%">
                            <div class="kpi-label">较${escapeHtml(periodInfo.baselineLabel)}净增</div>
                            <div class="kpi-val">${ind.netGrowth >= 0 ? '+' : ''}${ind.netGrowth.toLocaleString()} 人</div>
                        </td>
                    </tr>
                </table>
                ${chartBlock}
                <table class="doc-table">
                    <thead>
                        <tr>
                            <th>重点样本企业（前5家）</th>
                            <th class="num">${escapeHtml(periodInfo.endPointLabel)}在岗(人)</th>
                            <th class="num">${escapeHtml(periodInfo.shortScopeText)}新招(人)</th>
                            <th class="num">${escapeHtml(periodInfo.shortScopeText)}流失(人)</th>
                            <th class="num">${escapeHtml(periodInfo.endPointLabel)}急缺(人)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${ind.topCompanies
                            .map(
                                (c) => `
                            <tr>
                                <td>${escapeHtml(c.name)}</td>
                                <td class="num">${c.avgEmployees.toLocaleString()}</td>
                                <td class="num">${c.newHires.toLocaleString()}</td>
                                <td class="num">${c.attrition.toLocaleString()}</td>
                                <td class="num"><b>${c.vacancy}</b></td>
                            </tr>`
                            )
                            .join('')}
                    </tbody>
                </table>
                <p class="body-p" style="margin-top:4pt;"><b>主要集聚乡镇：</b>${townsLine || '—'}。</p>
            </div>
        `;
        })
        .join('\n');

    const htmlDocument = `<html xmlns:v="urn:schemas-microsoft-com:vml"
xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:w="urn:schemas-microsoft-com:office:word"
xmlns:m="http://schemas.microsoft.com/office/2004/12/omml"
xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(periodInfo.reportTitle)}</title>
<!--[if gte mso 9]>
<xml>
  <w:WordDocument>
    <w:View>Print</w:View>
    <w:Zoom>100</w:Zoom>
    <w:SpellingState>Clean</w:SpellingState>
    <w:GrammarState>Clean</w:GrammarState>
    <w:TrackMoves>false</w:TrackMoves>
    <w:ValidateAgainstSchemas/>
    <w:SaveIfXMLInvalid>false</w:SaveIfXMLInvalid>
    <w:IgnoreMixedContent>false</w:IgnoreMixedContent>
    <w:AlwaysShowPlaceholderText>false</w:AlwaysShowPlaceholderText>
    <w:Compatibility>
      <w:BreakWrappedTables/>
      <w:SnapToGridInCell/>
      <w:WrapTextWithPunct/>
      <w:UseAsianBreakRules/>
    </w:Compatibility>
  </w:WordDocument>
</xml>
<![endif]-->
<style>
  @page WordSection1 {
    size: 595.3pt 841.9pt;
    margin: 72.0pt 64.0pt 68.0pt 72.0pt;
    mso-header-margin: 42.55pt;
    mso-footer-margin: 49.6pt;
    mso-paper-source: 0;
  }
  div.WordSection1 {
    page: WordSection1;
  }
  body {
    font-family: "FangSong_GB2312", "FangSong", "仿宋", "SimSun", "宋体", serif;
    font-size: 12pt;
    color: #1E293B;
    line-height: 22pt;
    margin: 0;
    padding: 0;
  }
  .doc-eyebrow {
    text-align: center;
    font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif;
    font-size: 10.5pt;
    color: #1E3A5F;
    letter-spacing: 2pt;
    margin: 0 0 6pt 0;
    text-indent: 0;
  }
  h1.doc-title {
    text-align: center;
    font-family: "FZXiaoBiaoSong-B05S", "方正小标宋简体", "STZhongsong", "华文中宋", "SimSun", serif;
    font-size: 20pt;
    font-weight: bold;
    color: #1E3A5F;
    line-height: 28pt;
    margin: 0 0 8pt 0;
  }
  .doc-meta {
    text-align: center;
    font-family: "KaiTi_GB2312", "KaiTi", "楷体", "SimSun", serif;
    font-size: 11pt;
    color: #475569;
    margin: 0 0 10pt 0;
    text-indent: 0;
  }
  h2.sec-heading {
    font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif;
    font-size: 14pt;
    font-weight: bold;
    color: #1E3A5F;
    border-bottom: 1.5pt solid #1E3A5F;
    padding-bottom: 4pt;
    margin: 20pt 0 10pt 0;
    page-break-after: avoid;
    text-indent: 0;
  }
  p.sub-heading {
    font-family: "KaiTi_GB2312", "KaiTi", "楷体", "SimHei", serif;
    font-size: 12pt;
    font-weight: bold;
    color: #1E3A5F;
    margin: 12pt 0 6pt 0;
    page-break-after: avoid;
    text-indent: 0;
  }
  p.body-p {
    font-family: "FangSong_GB2312", "FangSong", "仿宋", "SimSun", "宋体", serif;
    font-size: 12pt;
    line-height: 22pt;
    text-indent: 24pt;
    margin: 0 0 8pt 0;
    text-align: justify;
  }
  .hl {
    color: #8A5A00;
    font-weight: bold;
  }
  p.table-caption {
    font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif;
    font-size: 10.5pt;
    font-weight: bold;
    color: #1E3A5F;
    text-align: center;
    margin: 10pt 0 5pt 0;
    text-indent: 0;
    page-break-after: avoid;
  }
  p.chart-caption {
    font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif;
    font-size: 10.5pt;
    font-weight: bold;
    color: #1E3A5F;
    text-align: center;
    margin: 0 0 5pt 0;
    text-indent: 0;
    page-break-after: avoid;
  }
  p.chart-legend {
    font-family: "SimSun", "宋体", serif;
    font-size: 9.5pt;
    color: #475569;
    text-align: center;
    margin: 4pt 0 0 0;
    text-indent: 0;
  }
  table.summary-box {
    width: 100%;
    border-collapse: collapse;
    margin: 8pt 0 14pt 0;
  }
  table.summary-box td {
    background-color: #F8FAFC;
    border: 1pt solid #CBD5E1;
    border-left: 3pt solid #1E3A5F;
    padding: 10pt 14pt;
  }
  table.kpi-table {
    width: 100%;
    border-collapse: collapse;
    margin: 6pt 0 12pt 0;
  }
  table.kpi-table td {
    border: 0.75pt solid #CBD5E1;
    background-color: #F8FAFC;
    padding: 7pt 8pt;
    text-align: center;
    vertical-align: middle;
  }
  .kpi-label {
    font-family: "SimSun", "宋体", serif;
    font-size: 9.5pt;
    color: #64748B;
    margin-bottom: 2pt;
  }
  .kpi-val {
    font-family: "Times New Roman", "SimHei", sans-serif;
    font-size: 13pt;
    font-weight: bold;
    color: #1E3A5F;
  }
  .kpi-sub {
    font-family: "SimSun", "宋体", serif;
    font-size: 8.5pt;
    color: #64748B;
    margin-top: 2pt;
  }
  table.doc-table {
    width: 100%;
    border-collapse: collapse;
    border-top: 1.5pt solid #1E3A5F;
    border-bottom: 1.5pt solid #1E3A5F;
    margin: 4pt 0 12pt 0;
  }
  table.doc-table th {
    background-color: #EEF2F7;
    color: #1E3A5F;
    font-family: "SimHei", "黑体", "Microsoft YaHei", sans-serif;
    font-size: 10pt;
    font-weight: bold;
    border-top: 1.5pt solid #1E3A5F;
    border-bottom: 1pt solid #94A3B8;
    border-left: 0.5pt solid #CBD5E1;
    border-right: 0.5pt solid #CBD5E1;
    padding: 6pt 6pt;
    text-align: left;
  }
  table.doc-table td {
    font-family: "SimSun", "宋体", serif;
    font-size: 10pt;
    color: #1E293B;
    border: 0.5pt solid #CBD5E1;
    padding: 5pt 6pt;
    line-height: 15pt;
  }
  table.doc-table th.num,
  table.doc-table td.num {
    text-align: right;
    font-family: "Times New Roman", "SimSun", serif;
  }
</style>
</head>
<body>
<div class="WordSection1">
  <!-- 公文版头 -->
  <p class="doc-eyebrow">天门市企业用工时序监测专报</p>
  <h1 class="doc-title">${escapeHtml(periodInfo.reportTitle)}</h1>
  <p class="doc-meta">编制单位：天门市劳动就业管理局　　统计期次：${escapeHtml(periodInfo.periodLabel)}　　编制日期：${escapeHtml(issueDateStr)}</p>

  <!-- 公文双横线分隔 -->
  <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse; margin-bottom:14pt;">
    <tr><td style="border-top:2.25pt solid #1E3A5F; border-bottom:0.75pt solid #B8860B; height:3pt; font-size:1pt; line-height:1pt;">&nbsp;</td></tr>
  </table>

  <!-- 摘要框 -->
  <table class="summary-box">
    <tr>
      <td>
        <p style="font-family:SimHei,'黑体',sans-serif; font-size:12pt; font-weight:bold; color:#1E3A5F; margin:0 0 6pt 0; text-indent:0;">【内容摘要】</p>
        <p class="body-p">本报告立足<b>${escapeHtml(periodInfo.periodLabel)}</b>对天门市 <span class="hl">${summary.totalCompanies}家</span> 重点工业企业的月度直报监测数据，围绕全市用工总体规模、月度流动轨迹、“一主两新三支撑”重点产业与乡镇集聚格局、紧缺岗位需求及下阶段服务重点展开系统研判。</p>
        <p class="body-p">监测显示，截至${escapeHtml(periodInfo.endPointLabel)}全市重点工业企业在岗用工总规模达 <span class="hl">${summary.endEmployees.toLocaleString()}人</span>（期内月均在岗 <span class="hl">${summary.avgEmployees.toLocaleString()}人</span>）；${escapeHtml(periodInfo.shortScopeText)}累计新招入职 <span class="hl">${summary.totalNewHires.toLocaleString()}人</span>，离职流失 <span class="hl">${summary.totalResigned.toLocaleString()}人</span>，较${escapeHtml(periodInfo.baselineLabel)}${summary.netGrowth >= 0 ? '净增' : '净减'} <span class="hl">${Math.abs(summary.netGrowth).toLocaleString()}人</span>（${summary.growthRate >= 0 ? '+' : ''}${summary.growthRate}%）${typeof summary.yoyGrowthRate === 'number' ? `，较上年同期${summary.yoyGrowthRate >= 0 ? '增长' : '回落'} <span class="hl">${Math.abs(summary.yoyGrowthRate)}%</span>` : ''}，${escapeHtml(periodInfo.endPointLabel)}企业总体缺工率为 <span class="hl">${escapeHtml(summary.shortageRate)}</span>。</p>
        <p class="body-p" style="margin-bottom:0;">从结构分布看，“一主两新三支撑”六大重点产业合计吸纳就业占比达 <span class="hl">${summary.topIndustriesShare}%</span>；${escapeHtml(townText)}作为核心产业承载区，合计吸纳就业占全市比重达 <span class="hl">${summary.topTownsShare}%</span>。${escapeHtml(periodInfo.seasonalTheme)}</p>
      </td>
    </tr>
  </table>

  <!-- 一、总体概况 -->
  <h2 class="sec-heading">一、总体概况</h2>
  <table class="kpi-table">
    <tr>
      <td width="33.3%">
        <div class="kpi-label">监测企业数</div>
        <div class="kpi-val">${summary.totalCompanies} 家</div>
        <div class="kpi-sub">${escapeHtml(periodInfo.endPointLabel)}在库有效样本</div>
      </td>
      <td width="33.3%">
        <div class="kpi-label">${escapeHtml(periodInfo.endPointLabel)}在岗规模</div>
        <div class="kpi-val">${summary.endEmployees.toLocaleString()} 人</div>
        <div class="kpi-sub">期内月均 ${summary.avgEmployees.toLocaleString()} 人</div>
      </td>
      <td width="33.3%">
        <div class="kpi-label">${escapeHtml(periodInfo.shortScopeText)}累计新招</div>
        <div class="kpi-val" style="color:#8A5A00;">${summary.totalNewHires.toLocaleString()} 人</div>
        <div class="kpi-sub">同期流失 ${summary.totalResigned.toLocaleString()} 人</div>
      </td>
    </tr>
    <tr>
      <td width="33.3%">
        <div class="kpi-label">较${escapeHtml(periodInfo.baselineLabel)}变化</div>
        <div class="kpi-val">${summary.netGrowth > 0 ? '+' : ''}${summary.netGrowth.toLocaleString()} 人</div>
        <div class="kpi-sub">增减幅度 ${summary.growthRate > 0 ? '+' : ''}${summary.growthRate}%</div>
      </td>
      <td width="33.3%">
        <div class="kpi-label">同比变化率</div>
        <div class="kpi-val">${escapeHtml(yoyDisplay)}</div>
        <div class="kpi-sub">${typeof summary.yoyGrowthRate === 'number' ? '较上年同期在岗规模' : '首年监测基期'}</div>
      </td>
      <td width="33.3%">
        <div class="kpi-label">${escapeHtml(periodInfo.endPointLabel)}企业缺工率</div>
        <div class="kpi-val">${escapeHtml(summary.shortageRate)}</div>
        <div class="kpi-sub">急缺岗位 ${summary.endShortage.toLocaleString()} 人</div>
      </td>
    </tr>
  </table>

  <p class="body-p">${escapeHtml(periodInfo.periodLabel)}，天门市重点工业企业用工市场总体呈现<b>${summary.growthRate > 1 ? '稳步扩张' : summary.growthRate < -1 ? '阶段性回调' : '总体平稳'}</b>态势。${escapeHtml(periodInfo.shortScopeText)}累计新招入职 <b>${summary.totalNewHires.toLocaleString()}</b> 人，${escapeHtml(periodInfo.endPointLabel)}在岗总数达 <b>${summary.endEmployees.toLocaleString()}</b> 人，较${escapeHtml(periodInfo.baselineLabel)}${summary.netGrowth >= 0 ? `增加 ${summary.netGrowth.toLocaleString()} 人` : `减少 ${Math.abs(summary.netGrowth).toLocaleString()} 人`}${typeof summary.yoyGrowthRate === 'number' ? `，与上年同期相比${summary.yoyGrowthRate >= 0 ? `增长 ${summary.yoyGrowthRate}%` : `回落 ${Math.abs(summary.yoyGrowthRate)}%`}` : ''}，重点工业园区就业承载基本盘保持稳固。</p>

  ${quarterlyTableHtml}

  <!-- 二、月度趋势分析 -->
  <h2 class="sec-heading">二、月度趋势分析</h2>
  ${renderChartBlock(trendLineImg, `图1：${periodInfo.periodLabel}在岗员工规模变化趋势`)}
  ${renderChartBlock(
      trendBarImg,
      `图2：${periodInfo.periodLabel}各月新招与流失人数对比`,
      '图例说明：蓝色柱代表当月新招入职人数，琥珀色柱代表当月离职流失人数'
  )}
  <p class="body-p">从月度演进轨迹来看，${escapeHtml(periodInfo.periodLabel)}内${peakEmpItem ? `在岗用工高点出现在 <b>${escapeHtml(peakEmpItem.month)}</b>（达 <b>${peakEmpItem.total.toLocaleString()}</b> 人）` : '用工规模保持平稳过渡'}${peakHireItem && peakHireItem.newHires > 0 ? `，单月招工峰值出现在 <b>${escapeHtml(peakHireItem.month)}</b>（单月新招 <b>${peakHireItem.newHires.toLocaleString()}</b> 人）。` : '。'}结合企业新招与离职剪刀差波动规律，建议围绕订单旺季前置开展专场招聘与岗前技能实训，稳固核心用工存量。</p>

  <!-- 三、行业分布分析 -->
  <h2 class="sec-heading">三、行业分布分析</h2>
  ${renderChartBlock(indPieImg, '图3：各行业在岗用工规模结构')}
  <p class="table-caption">表${1 + tblOffset}：分行业在岗用工规模及占比明细表</p>
  <table class="doc-table">
    <thead>
      <tr>
        <th>行业类别</th>
        <th class="num">${escapeHtml(periodInfo.endPointLabel)}在岗规模（人）</th>
        <th class="num">占全市比重</th>
      </tr>
    </thead>
    <tbody>
      ${distData
          .slice(0, 10)
          .map((row) => {
              const pct =
                  summary.endEmployees > 0
                      ? ((row.value / summary.endEmployees) * 100).toFixed(1)
                      : '0.0';
              return `
          <tr>
            <td><b>${escapeHtml(row.name)}</b></td>
            <td class="num">${row.value.toLocaleString()}</td>
            <td class="num">${pct}%</td>
          </tr>`;
          })
          .join('')}
    </tbody>
  </table>
  <p class="body-p">从行业吸纳就业结构来看，${top1Ind ? `<b>${escapeHtml(top1Ind.name)}</b>产业在岗规模达 <b>${top1Ind.value.toLocaleString()}</b> 人（占比 <b>${top1IndPct}%</b>），位居全市首位` : '重点制造业稳居就业吸纳主体地位'}${top2Ind ? `；<b>${escapeHtml(top2Ind.name)}</b>产业以 <b>${top2Ind.value.toLocaleString()}</b> 人（占比 <b>${top2IndPct}%</b>）紧随其后。` : '。'}传统优势产业与新兴成长产业协同发力，共同构筑起全市工业就业核心支撑极。</p>

  <!-- 四、六大重点产业分析 -->
  <h2 class="sec-heading">四、“一主两新三支撑”产业详细用工分析</h2>
  <p class="body-p">围绕天门市“一主两新三支撑”现代产业体系布局，本章节对六大重点产业在${escapeHtml(periodInfo.periodLabel)}内的在岗规模走势、重点样本企业招工留工表现及缺编状况逐一剖析。</p>
  ${pillarsHtml}

  <!-- 五、区域分布分析 -->
  <h2 class="sec-heading">五、区域分布分析</h2>
  ${renderChartBlock(townBarImg, `图4：各乡镇（园区）${periodInfo.endPointLabel}在岗用工规模对比`)}
  <p class="table-caption">表${2 + tblOffset}：重点乡镇（园区）用工分布明细表</p>
  <table class="doc-table">
    <thead>
      <tr>
        <th>乡镇 / 园区</th>
        <th class="num">监测企业数（家）</th>
        <th class="num">${escapeHtml(periodInfo.endPointLabel)}在岗人数（人）</th>
        <th class="num">占全市比重</th>
      </tr>
    </thead>
    <tbody>
      ${townData
          .map(
              (t) => `
          <tr>
            <td><b>${escapeHtml(t.name)}</b></td>
            <td class="num">${t.companies}</td>
            <td class="num">${t.employees.toLocaleString()}</td>
            <td class="num">${t.percentage}%</td>
          </tr>`
          )
          .join('')}
    </tbody>
  </table>
  <p class="body-p">从乡镇空间承载格局来看，${townData[0] ? `<b>${escapeHtml(townData[0].name)}</b>依托重点工业园区载体，集聚监测企业 ${townData[0].companies} 家、${escapeHtml(periodInfo.endPointLabel)}在岗 ${townData[0].employees.toLocaleString()} 人，占全市监测用工总量的 ${townData[0].percentage}%，稳居首位` : ''}${townData[1] ? `；<b>${escapeHtml(townData[1].name)}</b>位列第二，拥有监测企业 ${townData[1].companies} 家、${escapeHtml(periodInfo.endPointLabel)}在岗 ${townData[1].employees.toLocaleString()} 人（占比 ${townData[1].percentage}%）。` : '。'}</p>

  <!-- 六、紧缺人才分析 -->
  <h2 class="sec-heading">${hasSalary ? '六、人才需求与薪酬参考分析' : '六、紧缺人才与招募需求分析'}</h2>
  ${renderChartBlock(talentPieImg, `图5：${periodInfo.endPointLabel}急缺岗位结构占比`)}
  ${
      talentData.length > 0
          ? `
  <p class="table-caption">表${3 + tblOffset}：${escapeHtml(periodInfo.endPointLabel)}分类急缺岗位需求统计表</p>
  <table class="doc-table">
    <thead>
      <tr>
        <th>紧缺岗位类型</th>
        <th class="num">急缺人数（人）</th>
        <th class="num">占总缺口比重</th>
        ${hasSalary ? '<th class="num">样本均薪参考</th>' : ''}
      </tr>
    </thead>
    <tbody>
      ${talentData
          .map((row) => {
              let avgSal = 0;
              if (salaryBenchmarks) {
                  if (row.type.includes('普工')) avgSal = salaryBenchmarks.generalAvg;
                  else if (row.type.includes('技工')) avgSal = salaryBenchmarks.techAvg;
                  else if (row.type.includes('管理')) avgSal = salaryBenchmarks.mgmtAvg;
              }
              return `
          <tr>
            <td><b>${escapeHtml(row.type)}</b></td>
            <td class="num"><b>${row.count.toLocaleString()}</b></td>
            <td class="num">${row.percentage}%</td>
            ${hasSalary ? `<td class="num">${avgSal > 0 ? `${avgSal.toLocaleString()} 元/月` : '—'}</td>` : ''}
          </tr>`;
          })
          .join('')}
      <tr>
        <td><b>合计</b></td>
        <td class="num"><b>${totalTalentShortage.toLocaleString()}</b></td>
        <td class="num"><b>100%</b></td>
        ${hasSalary ? '<td class="num">—</td>' : ''}
      </tr>
    </tbody>
  </table>`
          : ''
  }
  ${
      salaryBenchmarks && salaryBenchmarks.plannedRecruitment > 0
          ? `<p class="body-p">此外，当期监测企业上报下阶段计划招募人数合计达 <b>${salaryBenchmarks.plannedRecruitment.toLocaleString()}</b> 人。</p>`
          : ''
  }
  <p class="body-p">从岗位紧缺结构来看，一线<b>普工/操作工</b>与<b>技能型技工</b>仍是当前工业企业缺口主体，既反映出订单生产对熟练操作工的刚性需求，也凸显出产业设备升级背景下机电维修、质检、数控等中高级技工的定向引育需求。</p>

  <!-- 七、结论与建议（自动同步当前页面标准模板或 AI 深度研判结果） -->
  <h2 class="sec-heading">七、结论与建议</h2>
  ${liveConclusionHtml}

  <!-- 公文版记分隔 -->
  <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse; margin-top:24pt; margin-bottom:6pt;">
    <tr><td style="border-top:1pt solid #1E3A5F; border-bottom:2pt solid #1E3A5F; height:2.5pt; font-size:1pt; line-height:1pt;">&nbsp;</td></tr>
  </table>
  <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse; font-family:FangSong,'仿宋',SimSun,serif; font-size:10.5pt; color:#475569;">
    <tr>
      <td align="left">编制单位：天门市劳动就业管理局</td>
      <td align="right">数据来源：天门市企业用工时序监测平台（${escapeHtml(issueDateStr)}导出）</td>
    </tr>
  </table>
</div>
</body>
</html>`;

    const blob = new Blob(['\ufeff', htmlDocument], {
        type: 'application/msword;charset=utf-8',
    });
    const downloadLink = document.createElement('a');
    downloadLink.href = URL.createObjectURL(blob);
    downloadLink.download = `${periodInfo.exportFilenameBase}.doc`;
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
    setTimeout(() => URL.revokeObjectURL(downloadLink.href), 800);
}

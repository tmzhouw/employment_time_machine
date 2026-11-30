export interface ParsedExcelReportRow {
    companyName: string;
    employeesTotal: number;
    recruitedNew: number;
    resignedTotal: number;
    shortageGeneral: number;
    shortageTech: number;
    shortageMgmt: number;
    plannedRecruitment: number;
    salaryGeneral: number;
    salaryTech: number;
    salaryMgmt: number;
}

function toNumber(val: unknown): number {
    if (val === null || val === undefined || val === '') return 0;
    const cleaned = String(val).replace(/[,\s元人]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
}

function normalizeHeader(cell: unknown): string {
    return String(cell ?? '')
        .replace(/[\r\n\s]+/g, '')
        .trim();
}

function findColumnIndex(headers: string[], keywords: string[], fallback = -1): number {
    for (const kw of keywords) {
        const idx = headers.findIndex((h) => h.includes(kw));
        if (idx !== -1) return idx;
    }
    return fallback;
}

/**
 * 解析天门市企业用工月报 Excel：
 * 1. 自动识别标准单行表头模板（推荐模板）
 * 2. 兼容天门市传统多级表头格式（如 Row 0/1 含「重点工业企业」「现有员工数」「新招」「流失人数」「现急缺员工人数」）
 */
export async function parseMonthlyReportExcel(buffer: ArrayBuffer): Promise<ParsedExcelReportRow[]> {
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return [];

    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' });
    if (rows.length < 2) return [];

    // 寻找表头行（优先检测含「企业名称」或「重点工业企业」的前 5 行）
    let headerRowIdx = rows.slice(0, 5).findIndex((r) =>
        r.some((c) => {
            const text = normalizeHeader(c);
            return text.includes('企业名称') || text.includes('重点工业企业');
        })
    );
    if (headerRowIdx === -1) headerRowIdx = 0;

    const primaryHeaders = (rows[headerRowIdx] || []).map(normalizeHeader);
    const subHeaders = (rows[headerRowIdx + 1] || []).map(normalizeHeader);

    // 判断是否为多级表头（下一行存在「总数」「普工」「技工」等子表头）
    const isMultiRowHeader = subHeaders.some(
        (h) => h === '总数' || h === '普工' || h === '技工' || h.includes('新招')
    );

    const combinedHeaders = primaryHeaders.map((h, idx) => {
        if (!isMultiRowHeader) return h;
        const sub = subHeaders[idx] || '';
        return sub ? `${h}_${sub}` : h;
    });

    const dataStartIdx = isMultiRowHeader ? headerRowIdx + 2 : headerRowIdx + 1;

    // 多级政府报表列位探测（兼容 2026 年 2 月等传统结构）
    const isGovMultiLayout = primaryHeaders.some((h) => h.includes('重点工业企业'));

    const colName = findColumnIndex(
        combinedHeaders,
        ['企业名称', '重点工业企业', '公司名称', '企业'],
        isGovMultiLayout ? 1 : 0
    );
    const colEmployees = isGovMultiLayout
        ? findColumnIndex(combinedHeaders, ['现有员工数_总数', '在岗总数', '现有员工数', '在岗'], 7)
        : findColumnIndex(combinedHeaders, ['在岗总人数', '本月在岗', '在岗人数', '现有员工', '员工总数'], 1);
    const colRecruited = isGovMultiLayout
        ? findColumnIndex(combinedHeaders, ['新招员工数', '新招'], 9)
        : findColumnIndex(combinedHeaders, ['本月新招', '新招人数', '新招'], 2);
    const colResigned = isGovMultiLayout
        ? findColumnIndex(combinedHeaders, ['流失人数_总数', '流失人数', '离职'], 10)
        : findColumnIndex(combinedHeaders, ['本月离职', '流失人数', '离职人数', '流失'], 3);
    const colPlanned = findColumnIndex(
        combinedHeaders,
        ['计划招募', '计划招聘', '急需招募'],
        isGovMultiLayout ? 13 : 7
    );
    const colShortageGen = isGovMultiLayout
        ? findColumnIndex(combinedHeaders, ['现急缺员工人数_普工', '_普工', '普工'], 15)
        : findColumnIndex(combinedHeaders, ['普工缺口', '急缺普工', '普工缺'], 4);
    const colShortageTech = isGovMultiLayout
        ? findColumnIndex(combinedHeaders, ['_技工', '技工'], 16)
        : findColumnIndex(combinedHeaders, ['技工缺口', '急缺技工', '技工缺'], 5);
    const colShortageMgmt = isGovMultiLayout
        ? findColumnIndex(combinedHeaders, ['管理销售', '管理'], 17)
        : findColumnIndex(combinedHeaders, ['管理缺口', '管理销售缺口', '管理缺'], 6);
    const colSalaryGen = findColumnIndex(combinedHeaders, ['普工月薪', '普工薪资', '普工工资'], -1);
    const colSalaryTech = findColumnIndex(combinedHeaders, ['技工月薪', '技工薪资', '技工工资'], -1);
    const colSalaryMgmt = findColumnIndex(combinedHeaders, ['管理月薪', '管理岗月薪', '管理薪资'], -1);

    const parsed: ParsedExcelReportRow[] = [];

    for (let i = dataStartIdx; i < rows.length; i++) {
        const row = rows[i];
        if (!Array.isArray(row)) continue;

        const companyName = String(row[colName] ?? '').trim();
        if (
            !companyName ||
            companyName.includes('合计') ||
            companyName.includes('总计') ||
            companyName === '企业名称' ||
            companyName === '重点工业企业'
        ) {
            continue;
        }

        parsed.push({
            companyName,
            employeesTotal: colEmployees >= 0 ? toNumber(row[colEmployees]) : 0,
            recruitedNew: colRecruited >= 0 ? toNumber(row[colRecruited]) : 0,
            resignedTotal: colResigned >= 0 ? toNumber(row[colResigned]) : 0,
            shortageGeneral: colShortageGen >= 0 ? toNumber(row[colShortageGen]) : 0,
            shortageTech: colShortageTech >= 0 ? toNumber(row[colShortageTech]) : 0,
            shortageMgmt: colShortageMgmt >= 0 ? toNumber(row[colShortageMgmt]) : 0,
            plannedRecruitment: colPlanned >= 0 ? toNumber(row[colPlanned]) : 0,
            salaryGeneral: colSalaryGen >= 0 ? toNumber(row[colSalaryGen]) : 0,
            salaryTech: colSalaryTech >= 0 ? toNumber(row[colSalaryTech]) : 0,
            salaryMgmt: colSalaryMgmt >= 0 ? toNumber(row[colSalaryMgmt]) : 0,
        });
    }

    return parsed;
}

export async function downloadExcelTemplate(): Promise<void> {
    const XLSX = await import('xlsx');
    const sampleRows = [
        [
            '企业名称',
            '本月在岗总人数',
            '本月新招人数',
            '本月流失人数',
            '普工缺口',
            '技工缺口',
            '管理缺口',
            '计划招募人数',
            '普工月薪',
            '技工月薪',
            '管理岗月薪',
        ],
        ['稳健医疗（天门）有限公司', 1200, 35, 18, 20, 8, 2, 30, 4800, 6800, 8500],
    ];
    const ws = XLSX.utils.aoa_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '月报导入模板');
    XLSX.writeFile(wb, '天门市企业用工月报标准导入模板.xlsx');
}

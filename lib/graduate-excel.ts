import 'server-only';
import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import {
  CALL_OUTCOME_LABELS,
  deriveEmploymentStatusFromDestination,
  isDifficultyGraduate,
  isSuspiciousPhone,
  parseIdCardProfile,
  parseServiceContents,
  pickPrimaryServiceContent,
  requiresJobSuccessDate,
  serializeServiceContents,
  type GraduateRecord,
} from './graduate-schema';
import { patchGraduateXlsxTemplate, type AppendRowData, type SheetRowPatch } from './ooxml-patch';

export interface ParsedGraduateImportRow {
  rowIndex: number;
  idCard: string;
  name: string;
  phone: string;
  gender: string;
  birthYear: number | null;
  registrationSource: string;
  difficultyType: string;
  employmentStatus: string;
  employmentDestination: string;
  serviceContent: string;
  jobIntentionCity: string;
  jobIntentionDistrict: string;
  employmentProvince: string;
  employmentCity: string;
  jobIntention: string;
  expectedSalary: string;
  recommendationCount: number | null;
  recommendationResult: string;
  jobSuccessDate: string;
  contactInfo: string;
  remarks: string;
}

export interface BackfillExportOptions {
  /** D列「就业情况」格式：text -> 已就业/未就业；coded -> 1-已就业/2-未就业 */
  employmentStatusFormat?: 'text' | 'coded';
  /** F列「服务内容」导出模式：multi -> 多选全量写入（如 政策宣介、职业介绍、职业培训）；primary_single -> 省厅严格单选兼容（其余自动附入备注） */
  serviceExportMode?: 'multi' | 'primary_single';
  /** 对 099-联系不上 行，D列留空('') 或填 '未就业' 或 '联系不上' */
  unreachableDValue?: '' | '未就业' | '联系不上';
  /** 是否同时写入蓝色选填列（L/M/O/P/R/S），默认 true */
  includeOptionalColumns?: boolean;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const PREFERRED_SEED_PATH = path.join(DATA_DIR, '2026年高校毕业生(1)(1).xlsx');
const BUILTIN_TEMPLATE_PATH = path.join(process.cwd(), 'templates', 'graduate_export_template.xlsx');

/** 查找用于导出无损 Excel 的官方模板（优先使用随代码内置的无隐私空白模板，无需手工传服务器） */
export function findGraduateTemplatePath(): string | null {
  if (fs.existsSync(BUILTIN_TEMPLATE_PATH)) {
    return BUILTIN_TEMPLATE_PATH;
  }
  return findGraduateSeedExcelPath();
}

/** 查找本地首次初始化用的原始花名册文件（仅在数据库为空且本地存在该文件时自动导入） */
export function findGraduateSeedExcelPath(): string | null {
  if (fs.existsSync(PREFERRED_SEED_PATH)) {
    return PREFERRED_SEED_PATH;
  }
  if (!fs.existsSync(DATA_DIR)) return null;
  const files = fs.readdirSync(DATA_DIR);
  const candidate = files.find((f) => f.endsWith('.xlsx') && f.includes('毕业生') && !f.startsWith('~$'));
  return candidate ? path.join(DATA_DIR, candidate) : null;
}

function cleanStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

export function parseGraduateExcelBuffer(buf: Buffer): ParsedGraduateImportRow[] {
  const wb = XLSX.read(buf, { type: 'buffer', raw: false });
  const sheetName = wb.SheetNames.includes('就业去向信息') ? '就业去向信息' : wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    throw new Error('Excel 文件中没有可读取的工作表');
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  // Auto-detect header row (usually row index 2 = Excel row 3 with "身份证号码")
  let dataStartIdx = 4; // 0-based index 4 = Excel row 5
  for (let i = 0; i < Math.min(rows.length, 8); i++) {
    const firstCell = cleanStr(rows[i]?.[0]);
    if (firstCell.includes('身份证')) {
      // Check if next row is format hint ("18位")
      const nextFirst = cleanStr(rows[i + 1]?.[0]);
      dataStartIdx = nextFirst.includes('18位') || nextFirst.includes('请选择') ? i + 2 : i + 1;
      break;
    }
  }

  const parsed: ParsedGraduateImportRow[] = [];
  const seenIdCards = new Set<string>();

  for (let i = dataStartIdx; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;

    const idCard = cleanStr(row[0]).toUpperCase();
    const name = cleanStr(row[1]);
    if (!idCard || !name) continue;
    // Skip template instruction rows if repeated
    if (idCard.includes('身份证') || idCard === '18位') continue;
    if (seenIdCards.has(idCard)) continue;
    seenIdCards.add(idCard);

    const phone = cleanStr(row[2]).replace(/\s+/g, '');
    const { gender, birthYear } = parseIdCardProfile(idCard);
    const recCountRaw = cleanStr(row[14]);
    const recCountNum = recCountRaw && /^\d+$/.test(recCountRaw) ? Number(recCountRaw) : null;

    parsed.push({
      rowIndex: i + 1, // 1-based Excel row number
      idCard,
      name,
      phone,
      gender,
      birthYear,
      registrationSource: cleanStr(row[6]),
      difficultyType: cleanStr(row[13]) || '00-不属于困难情况',
      employmentStatus: cleanStr(row[3]),
      employmentDestination: cleanStr(row[4]),
      serviceContent: cleanStr(row[5]),
      jobIntentionCity: cleanStr(row[7]),
      jobIntentionDistrict: cleanStr(row[8]),
      employmentProvince: cleanStr(row[9]),
      employmentCity: cleanStr(row[10]),
      jobIntention: cleanStr(row[11]),
      expectedSalary: cleanStr(row[12]),
      recommendationCount: recCountNum,
      recommendationResult: cleanStr(row[15]),
      jobSuccessDate: cleanStr(row[16]),
      contactInfo: cleanStr(row[17]),
      remarks: cleanStr(row[18]),
    });
  }

  return parsed;
}

function formatEmploymentStatusForExport(
  record: GraduateRecord,
  options: BackfillExportOptions
): string {
  const fmt = options.employmentStatusFormat || 'text';
  if (record.callStatus === 'UNREACHABLE' || record.employmentDestination === '099-联系不上') {
    const uVal = options.unreachableDValue ?? '';
    if (!uVal) return '';
    if (fmt === 'coded') {
      if (uVal === '未就业') return '2-未就业';
      return uVal;
    }
    return uVal;
  }

  const baseStatus =
    record.employmentStatus || deriveEmploymentStatusFromDestination(record.employmentDestination);
  if (!baseStatus) return '';

  if (fmt === 'coded') {
    if (baseStatus === '已就业') return '1-已就业';
    if (baseStatus === '未就业') return '2-未就业';
  }
  return baseStatus;
}

function buildRowCellsForExport(
  record: GraduateRecord,
  options: BackfillExportOptions
): Record<string, string> {
  const includeOptional = options.includeOptionalColumns !== false;
  const cells: Record<string, string> = {};

  // Only populate follow-up cells for records that have been settled (COMPLETED or UNREACHABLE)
  // or already have explicit employmentDestination filled.
  const hasExportableResult =
    record.callStatus === 'COMPLETED' ||
    record.callStatus === 'UNREACHABLE' ||
    Boolean(record.employmentDestination);

  if (!hasExportableResult) {
    return cells;
  }

  const empStatus = formatEmploymentStatusForExport(record, options);
  const empDest =
    record.callStatus === 'UNREACHABLE'
      ? '099-联系不上'
      : record.employmentDestination || '';

  const serviceMode = options.serviceExportMode || 'multi';
  const parsedServices = parseServiceContents(
    record.serviceContent,
    record.followupMeta?.serviceContents
  );
  let fColValue = '';
  let extraServicesSuffix = '';
  if (parsedServices.length > 0) {
    if (serviceMode === 'primary_single') {
      const { primary, extras } = pickPrimaryServiceContent(parsedServices);
      fColValue = primary;
      if (extras.length > 0) {
        extraServicesSuffix = `含${extras.join('、')}`;
      }
    } else {
      fColValue = serializeServiceContents(parsedServices, '、');
    }
  } else {
    fColValue = record.serviceContent || '';
  }

  // 8 Yellow columns (D, E, F, H, I, J, K, Q)
  cells.D = empStatus;
  cells.E = empDest;
  cells.F = fColValue;
  cells.H = record.jobIntentionCity || '';
  cells.I = record.jobIntentionDistrict || '';
  cells.J = record.employmentProvince || '';
  cells.K = record.employmentCity || '';
  cells.Q =
    requiresJobSuccessDate(empDest) && record.jobSuccessDate
      ? record.jobSuccessDate.slice(0, 10)
      : '';

  // Blue optional columns (L, M, O, P, R, S)
  if (includeOptional) {
    if (record.jobIntention) cells.L = record.jobIntention.slice(0, 60);
    if (record.expectedSalary) cells.M = String(record.expectedSalary).replace(/[^\d]/g, '').slice(0, 6);
    if (record.recommendationCount !== null && record.recommendationCount > 0) {
      cells.O = String(Math.min(99, record.recommendationCount));
    }
    if (record.recommendationResult) cells.P = record.recommendationResult;
    if (record.contactInfo) cells.R = record.contactInfo.slice(0, 40);
    const mergedRemark = [record.remarks, extraServicesSuffix]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join('；');
    if (mergedRemark) cells.S = mergedRemark.slice(0, 50);
  }

  return cells;
}

/**
 * 导出「已回填黄色列的就业局原版 Excel (.xlsx)」
 * 若磁盘存在原模板，使用无损 OOXML 补丁完整保留 7 张工作表、黄色底色与下拉框；否则回退 SheetJS 生成。
 */
export function buildBackfilledGraduateWorkbook(
  records: GraduateRecord[],
  options: BackfillExportOptions = {}
): { buffer: Buffer; usedLosslessTemplate: boolean; filledRows: number } {
  const templatePath = findGraduateTemplatePath();
  const updatesByIdCard = new Map<string, SheetRowPatch>();
  const extraRows: AppendRowData[] = [];
  let filledRows = 0;

  for (const r of records) {
    const idKey = r.idCard.trim().toUpperCase();
    const cells = buildRowCellsForExport(r, options);
    if (Object.keys(cells).length > 0) {
      filledRows++;
      updatesByIdCard.set(idKey, { cells });
    }
    extraRows.push({
      idCard: idKey,
      cells: {
        A: r.idCard,
        B: r.name,
        C: r.phone,
        G: r.registrationSource,
        N: r.difficultyType || '00-不属于困难情况',
        ...cells,
      },
    });
  }

  if (templatePath && fs.existsSync(templatePath)) {
    const templateBuf = fs.readFileSync(templatePath);
    const { buffer } = patchGraduateXlsxTemplate(templateBuf, updatesByIdCard, extraRows, {
      relaxServiceValidation: (options.serviceExportMode || 'multi') === 'multi',
    });
    return { buffer, usedLosslessTemplate: true, filledRows };
  }

  // Fallback when original template file is absent
  const header1 = ['填写说明：\n1、请填写对应的信息项；\n2、个人基本信息栏中红色为必录。\n3、前四行为模板内容，不纳入导入数据。'];
  const header2 = [''];
  const header3 = [
    '身份证号码', '姓名', '手机号码', '就业情况', '就业去向', '服务内容', '实名制登记来源',
    '求职意向地区（市）', '求职意向地区（区）', '就业城市（省）', '就业城市（市）', '就业意向',
    '月薪要求', '困难情况', '推荐次数', '推荐结果',
    '求职成功日期\n（就业去向为已就业011-023的情况必填）', '联系方式（QQ，微信等）', '备注',
  ];
  const header4 = [
    '18位', '10个汉字以内', '手机号码', '请选择', '请选择', '请选择', '请选择',
    '请输入', '请输入', '请输入', '请输入', '60个汉字内',
    '不超过6位数', '请选择', '不超过2位数', '请选择', '格式为2026-00-00', '40个字符内', '50个汉字以内',
  ];

  const aoa: string[][] = [header1, header2, header3, header4];
  for (const r of records) {
    const c = buildRowCellsForExport(r, options);
    aoa.push([
      r.idCard, r.name, r.phone, c.D || '', c.E || '', c.F || '', r.registrationSource,
      c.H || '', c.I || '', c.J || '', c.K || '', c.L || '', c.M || '',
      r.difficultyType || '00-不属于困难情况', c.O || '', c.P || '', c.Q || '', c.R || '', c.S || '',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '就业去向信息');
  const outBuf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return { buffer: outBuf, usedLosslessTemplate: false, filledRows };
}

/**
 * 导出「未就业重点求职人才清洗表 (.xlsx)」— 方便后续岗位推荐或合并进企业正式人才档案库
 */
export function buildUnemployedTalentPoolWorkbook(
  records: GraduateRecord[],
  scope: 'all_unemployed' | 'tianmen_unemployed' = 'all_unemployed'
): Buffer {
  const filtered = records.filter((r) => {
    if (r.callStatus !== 'COMPLETED') return false;
    const isUnemp = r.employmentStatus === '未就业' || r.employmentDestination.startsWith('04');
    if (!isUnemp) return false;
    if (scope === 'tianmen_unemployed') {
      return (
        r.jobIntentionCity.includes('天门') ||
        r.followupMeta?.willingnessScope === 'TIANMEN' ||
        r.followupMeta?.willingnessScope === 'FLEXIBLE'
      );
    }
    return true;
  });

  const rows = filtered.map((r, idx) => ({
    序号: idx + 1,
    姓名: r.name,
    性别: r.gender,
    出生年份: r.birthYear || '',
    手机号码: r.phone,
    身份证号码: r.idCard,
    困难情况: isDifficultyGraduate(r.difficultyType) ? r.difficultyType : '普通毕业生',
    当前去向: r.employmentDestination,
    求职意向市: r.jobIntentionCity,
    求职意向区: r.jobIntentionDistrict,
    求职岗位意向: r.jobIntention,
    月薪要求: r.expectedSalary,
    服务内容: r.serviceContent,
    是否已推岗: r.followupMeta?.jobRecommended ? '是' : '否',
    推荐岗位记录: r.followupMeta?.recommendedJobsText || '',
    培训意向方向: r.followupMeta?.trainingIntention || '',
    感兴趣政策: (r.followupMeta?.policyInterests || []).join('；'),
    微信QQ联系方式: r.contactInfo,
    已加微信: r.followupMeta?.wechatAdded ? '是' : '否',
    备注: r.remarks,
    回访时间: r.calledAt ? r.calledAt.slice(0, 19).replace('T', ' ') : '',
  }));

  const ws = XLSX.utils.json_to_sheet(
    rows.length > 0
      ? rows
      : [
          {
            序号: '',
            姓名: '暂无符合条件的未就业求职记录',
          },
        ]
  );
  ws['!cols'] = [
    { wch: 6 }, { wch: 10 }, { wch: 6 }, { wch: 10 }, { wch: 14 }, { wch: 20 },
    { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 20 }, { wch: 10 },
    { wch: 14 }, { wch: 10 }, { wch: 24 }, { wch: 18 }, { wch: 26 }, { wch: 18 },
    { wch: 8 }, { wch: 26 }, { wch: 20 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    ws,
    scope === 'tianmen_unemployed' ? '天门意向未就业帮扶台账' : '全部未就业重点帮扶台账'
  );
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/**
 * 导出「异常号码 / 联系不上毕业生乡镇核查反馈表 (.xlsx)」
 * 供就业局下发各乡镇核实校正联系方式，乡镇填写新号码后可直接一键回导系统自动更新并放回待拨池。
 */
export function buildUnreachableVerifyWorkbook(
  records: GraduateRecord[],
  scope: 'unreachable_only' | 'all_hard_to_reach' = 'unreachable_only'
): { buffer: Buffer; count: number } {
  const filtered = records.filter((r) => {
    if (r.callStatus === 'COMPLETED') return false;
    const isUnreachOrBad = r.callStatus === 'UNREACHABLE' || isSuspiciousPhone(r.phone);
    if (scope === 'unreachable_only') return isUnreachOrBad;
    return isUnreachOrBad || r.callStatus === 'RETRY';
  });

  const describeIssue = (r: GraduateRecord): string => {
    if (r.callStatus === 'UNREACHABLE') {
      if (r.lastCallOutcome === 'WRONG_NUMBER') return '空号 / 停机 / 错号';
      if (r.lastCallOutcome === 'REFUSED') return '拒访 / 无法核实';
      return '确认联系不上（099）';
    }
    if (isSuspiciousPhone(r.phone)) return '原表疑似无效/占位号码';
    if (r.callStatus === 'RETRY') {
      const lbl = CALL_OUTCOME_LABELS[r.lastCallOutcome] || '暂未接通';
      return `待回拨（${lbl}）`;
    }
    return '待核实';
  };

  const rows = filtered.map((r, idx) => ({
    序号: idx + 1,
    原表行号: r.rowIndex,
    身份证号码: r.idCard,
    姓名: r.name,
    困难情况: isDifficultyGraduate(r.difficultyType) ? r.difficultyType : '普通毕业生',
    原登记手机号: r.phone || '（空）',
    异常类型: describeIssue(r),
    累计拨打次数: r.callAttempts,
    回访备注: r.remarks || '',
    '所属乡镇/街道（选填）': r.followupMeta?.townshipName || '',
    '【乡镇核实】新联系电话（请填写）': '',
    '【乡镇核实】情况或联系人说明（选填）': '',
  }));

  const ws = XLSX.utils.json_to_sheet(
    rows.length > 0
      ? rows
      : [
          {
            序号: '',
            原表行号: '',
            身份证号码: '',
            姓名: '当前暂无异常号码或联系不上的毕业生记录',
            困难情况: '',
            原登记手机号: '',
            异常类型: '',
            累计拨打次数: '',
            回访备注: '',
            '所属乡镇/街道（选填）': '',
            '【乡镇核实】新联系电话（请填写）': '',
            '【乡镇核实】情况或联系人说明（选填）': '',
          },
        ]
  );

  ws['!cols'] = [
    { wch: 6 },
    { wch: 10 },
    { wch: 21 },
    { wch: 10 },
    { wch: 16 },
    { wch: 15 },
    { wch: 20 },
    { wch: 12 },
    { wch: 24 },
    { wch: 18 },
    { wch: 24 },
    { wch: 28 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    ws,
    scope === 'unreachable_only' ? '异常号码乡镇核查表' : '全部难联人员乡镇核查表'
  );
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return { buffer, count: filtered.length };
}

export interface ParsedTownshipCorrectionRow {
  idCard: string;
  name: string;
  newPhone: string;
  townshipName: string;
  townshipNote: string;
}

/**
 * 自动识别上传的 Excel 是否为「乡镇核查回传的新号码校正表」
 */
export function parseTownshipCorrectionExcelBuffer(buf: Buffer): {
  isCorrectionSheet: boolean;
  rows: ParsedTownshipCorrectionRow[];
} {
  const wb = XLSX.read(buf, { type: 'buffer', raw: false });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return { isCorrectionSheet: false, rows: [] };

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  let headerRowIdx = -1;
  let idCardCol = -1;
  let nameCol = -1;
  let newPhoneCol = -1;
  let townshipCol = -1;
  let noteCol = -1;

  for (let i = 0; i < Math.min(matrix.length, 6); i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const headers = row.map((c) => cleanStr(c));
    const foundNewPhone = headers.findIndex(
      (h) => h.includes('新联系电话') || h.includes('新联系号码') || h.includes('新手机号') || h.includes('校正后号码')
    );
    const foundId = headers.findIndex((h) => h.includes('身份证'));
    if (foundNewPhone !== -1 && foundId !== -1) {
      headerRowIdx = i;
      idCardCol = foundId;
      newPhoneCol = foundNewPhone;
      nameCol = headers.findIndex((h) => h === '姓名' || h.includes('姓名'));
      townshipCol = headers.findIndex((h) => h.includes('乡镇') || h.includes('街道'));
      noteCol = headers.findIndex(
        (h) => h.includes('情况或联系人说明') || h.includes('乡镇核实】') && h.includes('说明')
      );
      if (noteCol === -1) {
        noteCol = headers.findIndex((h) => h.includes('说明'));
      }
      break;
    }
  }

  if (headerRowIdx === -1) {
    return { isCorrectionSheet: false, rows: [] };
  }

  const parsed: ParsedTownshipCorrectionRow[] = [];
  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!Array.isArray(row)) continue;
    const idCard = cleanStr(row[idCardCol]).toUpperCase();
    if (!idCard || idCard.length < 15) continue;
    const rawPhone = cleanStr(row[newPhoneCol]).replace(/[\s-]+/g, '');
    const townshipName = townshipCol >= 0 ? cleanStr(row[townshipCol]) : '';
    const townshipNote = noteCol >= 0 ? cleanStr(row[noteCol]) : '';
    const name = nameCol >= 0 ? cleanStr(row[nameCol]) : '';
    if (!rawPhone && !townshipNote && !townshipName) continue;
    parsed.push({
      idCard,
      name,
      newPhone: rawPhone,
      townshipName,
      townshipNote,
    });
  }

  return { isCorrectionSheet: true, rows: parsed };
}

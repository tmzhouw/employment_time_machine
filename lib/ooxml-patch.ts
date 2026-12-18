import 'server-only';
import zlib from 'zlib';

interface ZipEntry {
  name: string;
  nameBuf: Buffer;
  extraBuf: Buffer;
  commentBuf: Buffer;
  versionMadeBy: number;
  versionNeeded: number;
  flags: number;
  compressionMethod: number;
  dosTime: number;
  dosDate: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  internalAttrs: number;
  externalAttrs: number;
  compressedData: Buffer;
}

// Precompute IEEE 802.3 CRC32 table
const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function readZipEntries(zipBuf: Buffer): ZipEntry[] {
  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the end
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minOffset; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('无效的 .xlsx 压缩包：未找到 ZIP 目录尾记录');
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);

  const entries: ZipEntry[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (zipBuf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error(`无效的 ZIP 中央目录头（偏移 ${cursor}）`);
    }

    const versionMadeBy = zipBuf.readUInt16LE(cursor + 4);
    const versionNeeded = zipBuf.readUInt16LE(cursor + 6);
    const flags = zipBuf.readUInt16LE(cursor + 8);
    const compressionMethod = zipBuf.readUInt16LE(cursor + 10);
    const dosTime = zipBuf.readUInt16LE(cursor + 12);
    const dosDate = zipBuf.readUInt16LE(cursor + 14);
    const entryCrc = zipBuf.readUInt32LE(cursor + 16);
    const compressedSize = zipBuf.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuf.readUInt32LE(cursor + 24);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const internalAttrs = zipBuf.readUInt16LE(cursor + 36);
    const externalAttrs = zipBuf.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuf.readUInt32LE(cursor + 42);

    const nameBuf = zipBuf.subarray(cursor + 46, cursor + 46 + nameLen);
    const extraBuf = zipBuf.subarray(cursor + 46 + nameLen, cursor + 46 + nameLen + extraLen);
    const commentBuf = zipBuf.subarray(
      cursor + 46 + nameLen + extraLen,
      cursor + 46 + nameLen + extraLen + commentLen
    );
    cursor += 46 + nameLen + extraLen + commentLen;

    // Locate compressed payload via Local File Header
    if (zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`无效的 ZIP 本地文件头（偏移 ${localHeaderOffset}）`);
    }
    const localNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedData = Buffer.from(zipBuf.subarray(dataStart, dataStart + compressedSize));

    entries.push({
      name: nameBuf.toString('utf8'),
      nameBuf: Buffer.from(nameBuf),
      extraBuf: Buffer.from(extraBuf),
      commentBuf: Buffer.from(commentBuf),
      versionMadeBy,
      versionNeeded,
      flags,
      compressionMethod,
      dosTime,
      dosDate,
      crc32: entryCrc,
      compressedSize,
      uncompressedSize,
      internalAttrs,
      externalAttrs,
      compressedData,
    });
  }

  return entries;
}

function inflateZipEntry(entry: ZipEntry): Buffer {
  if (entry.compressionMethod === 0) {
    return entry.compressedData;
  }
  if (entry.compressionMethod === 8) {
    return zlib.inflateRawSync(entry.compressedData);
  }
  throw new Error(`不支持的 ZIP 压缩方式: ${entry.compressionMethod}`);
}

function writeZipEntries(entries: ZipEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const e of entries) {
    // Clear bit 3 (data descriptor) because we write exact sizes & CRC directly into Local File Header
    const cleanFlags = e.flags & ~0x0008;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(e.versionNeeded, 4);
    lfh.writeUInt16LE(cleanFlags, 6);
    lfh.writeUInt16LE(e.compressionMethod, 8);
    lfh.writeUInt16LE(e.dosTime, 10);
    lfh.writeUInt16LE(e.dosDate, 12);
    lfh.writeUInt32LE(e.crc32, 14);
    lfh.writeUInt32LE(e.compressedSize, 18);
    lfh.writeUInt32LE(e.uncompressedSize, 22);
    lfh.writeUInt16LE(e.nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28); // local extra length 0

    localParts.push(lfh, e.nameBuf, e.compressedData);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(e.versionMadeBy, 4);
    cdh.writeUInt16LE(e.versionNeeded, 6);
    cdh.writeUInt16LE(cleanFlags, 8);
    cdh.writeUInt16LE(e.compressionMethod, 10);
    cdh.writeUInt16LE(e.dosTime, 12);
    cdh.writeUInt16LE(e.dosDate, 14);
    cdh.writeUInt32LE(e.crc32, 16);
    cdh.writeUInt32LE(e.compressedSize, 20);
    cdh.writeUInt32LE(e.uncompressedSize, 24);
    cdh.writeUInt16LE(e.nameBuf.length, 28);
    cdh.writeUInt16LE(e.extraBuf.length, 30);
    cdh.writeUInt16LE(e.commentBuf.length, 32);
    cdh.writeUInt16LE(0, 34); // disk number
    cdh.writeUInt16LE(e.internalAttrs, 36);
    cdh.writeUInt32LE(e.externalAttrs, 38);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, e.nameBuf, e.extraBuf, e.commentBuf);
    offset += lfh.length + e.nameBuf.length + e.compressedData.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function escapeXmlText(raw: string): string {
  // Strip illegal XML 1.0 control chars
  const safe = String(raw || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetterToIndex(col: string): number {
  let n = 0;
  for (let i = 0; i < col.length; i++) {
    n = n * 26 + (col.charCodeAt(i) - 64);
  }
  return n;
}

function extractSharedStrings(xml: string): string[] {
  const result: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRegex.exec(xml)) !== null) {
    const inner = m[1];
    const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    let tm: RegExpExecArray | null;
    let combined = '';
    while ((tm = tRegex.exec(inner)) !== null) {
      combined += tm[1]
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
    }
    result.push(combined);
  }
  return result;
}

function makeInlineStringCell(ref: string, styleIdx: string | null, value: string): string {
  const styleAttr = styleIdx ? ` s="${styleIdx}"` : '';
  const escaped = escapeXmlText(value);
  const preserveSpace = /^\s|\s$/.test(value) ? ' xml:space="preserve"' : '';
  return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t${preserveSpace}>${escaped}</t></is></c>`;
}

export interface SheetRowPatch {
  /** Column letter -> string value (e.g. { D: '已就业', E: '014-非国有企业', ... }) */
  cells: Record<string, string>;
}

export interface AppendRowData {
  idCard: string;
  cells: Record<string, string>;
}

/**
 * 100% 无损回填原始就业局 .xlsx 模板：
 * - 完整保留所有 7 张工作表（含 6 张隐藏字典表）、黄色表头高亮、边框字体、冻结窗格与合并单元格
 * - 按 A 列身份证号精准定位原表行号，原地更新或插入回填列
 * - 顺带修复原表 F243:F65536 误拖成 E 列数据验证的小瑕疵
 * - 超出原表的新增毕业生自动追加到表尾
 */
export function patchGraduateXlsxTemplate(
  templateBuf: Buffer,
  updatesByIdCard: Map<string, SheetRowPatch>,
  extraRowsToAppend: AppendRowData[] = [],
  options: { relaxServiceValidation?: boolean } = {}
): { buffer: Buffer; matchedCount: number; appendedCount: number } {
  const entries = readZipEntries(templateBuf);

  const ssEntry = entries.find((e) => e.name === 'xl/sharedStrings.xml');
  const sharedStrings = ssEntry ? extractSharedStrings(inflateZipEntry(ssEntry).toString('utf8')) : [];

  const sheetEntry = entries.find((e) => e.name === 'xl/worksheets/sheet1.xml');
  if (!sheetEntry) {
    throw new Error('原表缺少 xl/worksheets/sheet1.xml');
  }

  let sheetXml = inflateZipEntry(sheetEntry).toString('utf8');
  let matchedCount = 0;
  let maxRowNum = 4;
  const existingTemplateIdCards = new Set<string>();

  // Helper to read cell A value from a row inner XML
  const extractCellAValue = (rowInner: string): string => {
    const cellAMatch = rowInner.match(/<c\b([^>]*\br="A\d+"[^>]*)>([\s\S]*?)<\/c>/);
    if (!cellAMatch) return '';
    const attrs = cellAMatch[1];
    const body = cellAMatch[2];
    const isShared = /\bt="s"/.test(attrs);
    const isInline = /\bt="inlineStr"/.test(attrs);
    if (isInline) {
      const tMatch = body.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/);
      return tMatch ? tMatch[1].trim() : '';
    }
    const vMatch = body.match(/<v>([\s\S]*?)<\/v>/);
    if (!vMatch) return '';
    if (isShared) {
      const idx = Number(vMatch[1]);
      return Number.isFinite(idx) && sharedStrings[idx] !== undefined
        ? sharedStrings[idx].trim()
        : '';
    }
    return vMatch[1].trim();
  };

  // Default cell styles matching template row 5 (s="35" for D, s="22" for E/G/N, s="34" for general text @)
  const DEFAULT_COL_STYLE: Record<string, string> = {
    A: '34',
    B: '34',
    C: '34',
    D: '35',
    E: '22',
    F: '34',
    G: '22',
    H: '34',
    I: '34',
    J: '34',
    K: '34',
    L: '34',
    M: '34',
    N: '22',
    O: '34',
    P: '34',
    Q: '34',
    R: '34',
    S: '34',
  };

  const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  sheetXml = sheetXml.replace(rowRegex, (fullMatch, rowAttrs: string, rowInner: string) => {
    const rNumMatch = rowAttrs.match(/\br="(\d+)"/);
    if (!rNumMatch) return fullMatch;
    const rowNum = Number(rNumMatch[1]);
    if (rowNum > maxRowNum) maxRowNum = rowNum;
    if (rowNum <= 4) return fullMatch; // 严格保护前 4 行模板头

    const idCard = extractCellAValue(rowInner).toUpperCase();
    if (!idCard) return fullMatch;
    existingTemplateIdCards.add(idCard);

    const patch = updatesByIdCard.get(idCard);
    if (!patch) return fullMatch;

    matchedCount++;

    // Parse existing cells in this row into a map by column letter
    const existingCells = new Map<string, { xml: string; style: string | null }>();
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRegex.exec(rowInner)) !== null) {
      const cAttrs = cm[1];
      const refMatch = cAttrs.match(/\br="([A-Z]+)\d+"/);
      if (!refMatch) continue;
      const col = refMatch[1];
      const styleMatch = cAttrs.match(/\bs="(\d+)"/);
      existingCells.set(col, {
        xml: cm[0],
        style: styleMatch ? styleMatch[1] : null,
      });
    }

    // Apply patch cells (only non-empty values overwrite; empty string clears patched yellow/blue cells cleanly if explicitly provided)
    for (const [col, rawVal] of Object.entries(patch.cells)) {
      const val = String(rawVal ?? '').trim();
      const prev = existingCells.get(col);
      const styleIdx = prev?.style || DEFAULT_COL_STYLE[col] || '34';
      const ref = `${col}${rowNum}`;
      if (val) {
        existingCells.set(col, {
          xml: makeInlineStringCell(ref, styleIdx, val),
          style: styleIdx,
        });
      } else if (prev) {
        // Keep empty cell with its original style
        existingCells.set(col, {
          xml: `<c r="${ref}" s="${styleIdx}"/>`,
          style: styleIdx,
        });
      }
    }

    // Re-serialize cells strictly sorted by Excel column index
    const sortedCellXml = Array.from(existingCells.entries())
      .sort((a, b) => colLetterToIndex(a[0]) - colLetterToIndex(b[0]))
      .map(([, item]) => item.xml)
      .join('');

    return `<row${rowAttrs}>${sortedCellXml}</row>`;
  });

  // Append any graduates not present in the original Excel file (e.g., imported later)
  let appendedCount = 0;
  const remainingExtra = extraRowsToAppend.filter(
    (item) => item.idCard && !existingTemplateIdCards.has(item.idCard.toUpperCase())
  );

  if (remainingExtra.length > 0) {
    const ALL_COLS = [
      'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S',
    ];
    const appendedRowsXml: string[] = [];
    let nextRow = maxRowNum + 1;
    for (const extra of remainingExtra) {
      const cellsXml = ALL_COLS.map((col) => {
        const ref = `${col}${nextRow}`;
        const styleIdx = DEFAULT_COL_STYLE[col] || '34';
        const val = String(extra.cells[col] ?? '').trim();
        if (val) {
          return makeInlineStringCell(ref, styleIdx, val);
        }
        return `<c r="${ref}" s="${styleIdx}"/>`;
      }).join('');

      appendedRowsXml.push(`<row r="${nextRow}" ht="13.5" spans="1:19">${cellsXml}</row>`);
      nextRow++;
      appendedCount++;
    }

    sheetXml = sheetXml.replace('</sheetData>', `${appendedRowsXml.join('')}</sheetData>`);
    // Update dimension ref if present
    sheetXml = sheetXml.replace(
      /(<dimension\b[^>]*\bref="A1:[A-Z]+)\d+(")/,
      `$1${nextRow - 1}$2`
    );
  }

  // Fix original template validation glitch: F243:F65536 mistakenly had 就业去向代码 instead of 服务内容
  sheetXml = sheetXml
    .replaceAll('sqref="E5:E65536 F243:F65536"', 'sqref="E5:E65536"')
    .replaceAll('sqref="F5:F242"', 'sqref="F5:F65536"');

  // 当 F 列采用多选服务拼接写入时，保留下拉箭头但将 showErrorMessage 设为 0，避免在 Excel 中双击后再回车弹出单选警告
  if (options.relaxServiceValidation) {
    sheetXml = sheetXml.replace(
      /<dataValidation\b([^>]*\bsqref="F5:F65536"[^>]*)>/,
      (_m, attrs: string) =>
        `<dataValidation${attrs.replace('showErrorMessage="1"', 'showErrorMessage="0"')}>`
    );
  }

  const newXmlBuf = Buffer.from(sheetXml, 'utf8');
  const newCompressed = zlib.deflateRawSync(newXmlBuf, { level: 6 });

  sheetEntry.compressionMethod = 8;
  sheetEntry.crc32 = crc32(newXmlBuf);
  sheetEntry.uncompressedSize = newXmlBuf.length;
  sheetEntry.compressedSize = newCompressed.length;
  sheetEntry.compressedData = newCompressed;

  return {
    buffer: writeZipEntries(entries),
    matchedCount,
    appendedCount,
  };
}

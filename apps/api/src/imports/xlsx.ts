import { inflateRawSync } from 'node:zlib';

/**
 * A small, dependency-free spreadsheet reader and writer: enough to read what a building manager exports
 * from Excel, Google Sheets, LibreOffice or Numbers (xlsx, csv, tsv) and to write a template and an error
 * report back. It reads the first sheet that has data, as a grid of trimmed strings.
 *
 * Why not a library: the well-known ones are either unmaintained on npm or pull a large dependency tree into
 * a serverless function for what amounts to unzipping three XML files.
 */

export type Grid = string[][];

export class SheetError extends Error {}

const MAX_CELLS = 200_000;

// ── reading ────────────────────────────────────────────────────────────────

/** Reads a spreadsheet file. xlsx is recognised by its zip signature; anything else is read as delimited text. */
export function readSheet(buf: Buffer): Grid {
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return readXlsx(buf);
  // an old binary .xls (OLE compound file) cannot be read: say so plainly instead of returning garbage
  if (buf.length >= 8 && buf.readUInt32LE(0) === 0xe011cfd0) throw new SheetError('فایل با قالب قدیمی Excel (xls) است. آن را در Excel با «Save As» به xlsx تبدیل کنید.');
  return readDelimited(decodeText(buf));
}

function decodeText(buf: Buffer): string {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  const utf8 = buf.toString('utf8');
  if (!utf8.includes('�')) return utf8;
  // Excel on Persian Windows saves "CSV" in the Arabic code page; fall back to it when UTF-8 does not fit
  try { return new TextDecoder('windows-1256').decode(buf); } catch { return utf8; }
}

/** CSV or TSV, with quoted fields. The delimiter is whichever of tab, comma, semicolon or Persian comma splits the first lines most. */
export function readDelimited(text: string): Grid {
  const sample = text.split(/\r?\n/, 5).join('\n');
  const delims = ['\t', ',', ';', '،'];
  const delim = delims.map((d) => [d, sample.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: Grid = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell.trim()); rows.push(row); }
  return trimGrid(rows);
}

interface ZipEntry { name: string; method: number; compSize: number; offset: number }

function zipEntries(buf: Buffer): Map<string, ZipEntry> {
  // the end-of-central-directory record sits in the last 64 KB (it may be followed by a comment)
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new SheetError('فایل xlsx خراب است یا کامل بارگذاری نشده.');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new SheetError('فایل xlsx خراب است.');
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    out.set(name.replace(/^\//, ''), { name, method, compSize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function zipRead(buf: Buffer, e: ZipEntry): string {
  const nameLen = buf.readUInt16LE(e.offset + 26);
  const extraLen = buf.readUInt16LE(e.offset + 28);
  const start = e.offset + 30 + nameLen + extraLen;
  const data = buf.subarray(start, start + e.compSize);
  if (e.method === 0) return data.toString('utf8');
  if (e.method === 8) return inflateRawSync(data, { maxOutputLength: 64 * 1024 * 1024 }).toString('utf8');
  throw new SheetError('فشرده‌سازی این فایل xlsx پشتیبانی نمی‌شود.');
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unxml(s: string): string {
  return s
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&(#x[0-9A-Fa-f]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e]);
}

/** The text of an <si> or <is>: every <t> run joined, phonetic hints (<rPh>) left out. */
function runText(xml: string): string {
  return [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join('');
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); }
  return n - 1;
}

function readXlsx(buf: Buffer): Grid {
  const zip = zipEntries(buf);
  const get = (name: string) => { const e = zip.get(name); return e ? zipRead(buf, e) : null; };
  const shared = [...(get('xl/sharedStrings.xml') ?? '').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => runText(m[1]));
  // sheets in workbook order, resolved through the workbook relationships
  const wb = get('xl/workbook.xml') ?? '';
  const rels = get('xl/_rels/workbook.xml.rels') ?? '';
  const target = new Map([...rels.matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
  const paths = [...wb.matchAll(/<sheet\b([^>]*)\/?>/g)]
    .map((m) => target.get(attr(m[1], 'r:id')))
    .filter((t): t is string => !!t)
    .map((t) => (t.startsWith('/') ? t.slice(1) : `xl/${t.replace(/^\.\//, '')}`));
  if (!paths.length) paths.push(...[...zip.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort());
  for (const p of paths) {
    const xml = get(p);
    if (!xml) continue;
    const grid = sheetGrid(xml, shared);
    if (grid.length) return grid;
  }
  throw new SheetError('هیچ برگه‌ی پُری در فایل پیدا نشد.');
}

function attr(s: string, name: string): string | undefined {
  return new RegExp(`(?:^|\\s)${name.replace(':', '\\:')}="([^"]*)"`).exec(s)?.[1];
}

function sheetGrid(xml: string, shared: string[]): Grid {
  const rows: Grid = [];
  let cells = 0;
  const body = xml.slice(xml.indexOf('<sheetData'), xml.lastIndexOf('</sheetData>'));
  for (const rm of body.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(attr(rm[1], 'r') ?? rows.length + 1) - 1;
    const row: string[] = [];
    let next = 0;
    for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(cm[1], 'r');
      const c = ref ? colIndex(ref) : next;
      next = c + 1;
      const t = attr(cm[1], 't');
      const inner = cm[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let val = '';
      if (t === 's') val = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') val = runText(inner);
      else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
      else if (v !== undefined) val = unxml(v);
      if (t === 'n' || t === undefined) val = tidyNumber(val);
      if (++cells > MAX_CELLS) throw new SheetError('فایل بیش از حد بزرگ است.');
      row[c] = val.trim();
    }
    rows[r] = Array.from(row, (x) => x ?? '');
  }
  return trimGrid(Array.from(rows, (x) => x ?? []));
}

/** Excel stores 125.5 as 125.49999999999999 now and then; round the float noise away. */
function tidyNumber(v: string): string {
  if (!/^-?\d+\.\d{10,}$/.test(v)) return v;
  return String(Number(Number(v).toPrecision(12)));
}

function trimGrid(rows: Grid): Grid {
  const out = rows.map((r) => { const c = [...r]; while (c.length && !c[c.length - 1]) c.pop(); return c; });
  while (out.length && !out[out.length - 1].length) out.pop();
  return out;
}

// ── writing ────────────────────────────────────────────────────────────────

export interface SheetSpec {
  name: string;
  rows: (string | number | null)[][];
  /** column widths in characters */
  widths?: number[];
  rtl?: boolean;
  /** the first row is a header: bold, filled and frozen */
  header?: boolean;
  /** per data row (0 = first row after the header) fill: 'bad' | 'warn' | 'ok' */
  tone?: (null | 'bad' | 'warn' | 'ok')[];
  /** a drop-down list for one column, e.g. the role column */
  list?: { col: number; values: string[] };
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files: { name: string; data: string }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const data = Buffer.from(f.data, 'utf8');
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(0x00210000, 10); // a fixed DOS date (1980-01-01): the file's bytes should not depend on the clock
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
    ch.writeUInt32LE(0x00210000, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, data);
    centrals.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // characters XML 1.0 forbids would make Excel refuse the whole file
  // oxlint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

// style ids: 0 normal, 1 header, 2 bad, 3 warn, 4 ok, 5 text (keeps phone numbers' leading zero)
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font></fonts>
<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1F3A5F"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF8D7D3"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFBEFC9"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFDCEFE0"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="6"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf fillId="3" numFmtId="49" applyFill="1"/><xf fillId="4" numFmtId="49" applyFill="1"/><xf fillId="5" numFmtId="49" applyFill="1"/><xf numFmtId="49" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function sheetXml(s: SheetSpec): string {
  const tone = { bad: 2, warn: 3, ok: 4 } as const;
  const rowsXml = s.rows.map((row, ri) => {
    const isHead = s.header && ri === 0;
    const t = isHead ? null : s.tone?.[ri - (s.header ? 1 : 0)];
    const style = isHead ? 1 : t ? tone[t] : 5;
    const cells = row.map((v, ci) => {
      const ref = `${colName(ci)}${ri + 1}`;
      if (v === null || v === '') return style !== 5 ? `<c r="${ref}" s="${style}"/>` : '';
      if (typeof v === 'number') return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }).join('');
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join('');
  const cols = s.widths?.length ? `<cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const pane = s.header ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : '';
  const dv = s.list
    ? `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${colName(s.list.col)}2:${colName(s.list.col)}5000"><formula1>"${esc(s.list.values.join(','))}"</formula1></dataValidation></dataValidations>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${s.rtl ? ' rightToLeft="1"' : ''}>${pane}</sheetView></sheetViews>${cols}<sheetData>${rowsXml}</sheetData>${dv}</worksheet>`;
}

/** Writes an xlsx workbook. Strings are inline (no shared-string table), which every spreadsheet app reads. */
export function writeXlsx(sheets: SheetSpec[]): Buffer {
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: STYLES },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ];
  return zip(files);
}

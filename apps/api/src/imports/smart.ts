import type { Grid } from './xlsx.js';

/**
 * The "intelligence" of the spreadsheet import, as pure functions so every rule is unit-tested:
 *
 *  1. find the header row (title rows, blank rows and notes above it are skipped);
 *  2. map each column to a field, by its header (Persian or English, typos, ی/ي ک/ك, half-spaces) and by what
 *     its cells look like (mobile numbers, floors, areas, role words) when the header says nothing;
 *  3. read each row into a unit and the people on it, in either layout managers use: one row per unit with
 *     owner and tenant columns side by side, or one row per person with a role column;
 *  4. normalise every value (Persian and Arabic digits, decimal marks, "همکف", "واحد ۱۲", 912… without the 0);
 *  5. check each row against the rest of the file and against what the building already has, and say per row
 *     what will happen and why.
 */

export type Field =
  | 'unit' | 'floor' | 'area' | 'block'
  | 'name' | 'phone' | 'role'
  | 'ownerName' | 'ownerPhone' | 'tenantName' | 'tenantPhone';

export const FIELDS: { key: Field; fa: string; en: string }[] = [
  { key: 'unit', fa: 'شماره واحد', en: 'Unit' },
  { key: 'floor', fa: 'طبقه', en: 'Floor' },
  { key: 'area', fa: 'متراژ', en: 'Area (m²)' },
  { key: 'block', fa: 'بلوک', en: 'Block' },
  { key: 'name', fa: 'نام', en: 'Name' },
  { key: 'phone', fa: 'موبایل', en: 'Mobile' },
  { key: 'role', fa: 'نقش', en: 'Role' },
  { key: 'ownerName', fa: 'نام مالک', en: 'Owner name' },
  { key: 'ownerPhone', fa: 'موبایل مالک', en: 'Owner mobile' },
  { key: 'tenantName', fa: 'نام مستأجر', en: 'Tenant name' },
  { key: 'tenantPhone', fa: 'موبایل مستأجر', en: 'Tenant mobile' },
];

export type PersonRole = 'OWNER' | 'TENANT' | 'PROXY';

// ── text normalisation ─────────────────────────────────────────────────────

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Persian and Arabic-Indic digits → ASCII. */
export function asciiDigits(s: string): string {
  return s.replace(/[۰-۹٠-٩]/g, (d) => String(FA_DIGITS.includes(d) ? FA_DIGITS.indexOf(d) : AR_DIGITS.indexOf(d)));
}

/** Arabic letter forms → Persian, diacritics and tatweel removed, half-space → space. For names and text that is kept. */
export function persian(s: string): string {
  return s
    .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/ة/g, 'ه').replace(/[ۀ]/g, 'ه')
    .replace(/[ً-ٰٟـ]/g, '')
    // direction marks and joiners go; the half-space (ZWNJ) stays, it is part of Persian spelling
    .replace(/\u200D|\u200E|\u200F|[\u202A-\u202E]|[\u2066-\u2069]|\uFEFF/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A comparison key: persian(), digits to ASCII, hamza forms folded, lower case, punctuation to spaces. */
export function key(s: string): string {
  return asciiDigits(persian(s))
    .replace(/‌/g, ' ')
    .replace(/[أإٱ]/g, 'ا').replace(/آ/g, 'ا').replace(/ؤ/g, 'و').replace(/ئ/g, 'ی').replace(/ء/g, '')
    .toLowerCase()
    .replace(/[._\-/\\():#*'"«»،,؛;:?!|[\]{}²]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(s: string): string[] {
  return [...new Set(key(s).split(' ').filter((t) => t && !STOP.has(t)))];
}

const STOP = new Set(['ی', 'و', 'of', 'the', 'a', 'به', 'در', 'از']);
/** words that help a match but cannot carry one alone */
const WEAK = new Set(['شماره', 'no', 'number', 'num', 'نام', 'name', 'واحد']);
/** words that say whose value a column holds */
const OWNER_Q = new Set(['مالک', 'owner', 'صاحبخانه', 'مالکین', 'landlord']);
const TENANT_Q = new Set(['مستاجر', 'tenant', 'مستاجرین', 'renter', 'اجاره']);

// ── header synonyms ────────────────────────────────────────────────────────

const SYN: Record<Field, string[]> = {
  unit: ['واحد', 'شماره واحد', 'پلاک واحد', 'کد واحد', 'شماره اپارتمان', 'اپارتمان', 'unit', 'unit no', 'unit number', 'apt', 'apartment', 'flat', 'suite', 'door'],
  floor: ['طبقه', 'طبقه واحد', 'شماره طبقه', 'floor', 'level', 'storey', 'story'],
  area: ['متراژ', 'مساحت', 'متر', 'زیربنا', 'متر مربع', 'مترمربع', 'area', 'size', 'sqm', 'm2', 'square meters', 'sq m', 'meter'],
  block: ['بلوک', 'برج', 'ورودی', 'بال', 'block', 'tower', 'wing', 'entrance', 'building'],
  name: ['نام', 'نام و نام خانوادگی', 'نام خانوادگی', 'نام ساکن', 'ساکن', 'اسم', 'نام کامل', 'name', 'full name', 'resident', 'resident name'],
  phone: ['موبایل', 'تلفن همراه', 'شماره همراه', 'همراه', 'شماره موبایل', 'تلفن', 'شماره تماس', 'تماس', 'phone', 'mobile', 'cell', 'tel', 'contact', 'mobile number', 'phone number'],
  role: ['نقش', 'سمت', 'نوع سکونت', 'وضعیت سکونت', 'نوع', 'مالک یا مستاجر', 'مالک مستاجر', 'نسبت', 'role', 'type', 'occupancy', 'relation', 'status'],
  ownerName: ['نام مالک', 'مالک', 'owner', 'owner name', 'صاحبخانه', 'landlord'],
  ownerPhone: ['موبایل مالک', 'تلفن مالک', 'شماره مالک', 'همراه مالک', 'تماس مالک', 'owner phone', 'owner mobile', 'owner tel'],
  tenantName: ['نام مستاجر', 'مستاجر', 'tenant', 'tenant name', 'renter'],
  tenantPhone: ['موبایل مستاجر', 'تلفن مستاجر', 'شماره مستاجر', 'همراه مستاجر', 'تماس مستاجر', 'tenant phone', 'tenant mobile', 'tenant tel'],
};
const SYN_TOKENS = Object.fromEntries(Object.entries(SYN).map(([f, list]) => [f, list.map(tokens)])) as Record<Field, string[][]>;
const QUALIFIED: Record<Field, 'owner' | 'tenant' | null> = {
  unit: null, floor: null, area: null, block: null, name: null, phone: null, role: null,
  ownerName: 'owner', ownerPhone: 'owner', tenantName: 'tenant', tenantPhone: 'tenant',
};

/** Levenshtein distance, for typos in headers ("موبابل", "tennant"). */
export function distance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

function tokenMatch(a: string, b: string): number {
  if (a === b) return 1;
  // a glued compound ("شمارهواحد", "unitno") or a plural ("مالکین") still counts
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) return 0.85;
  const longest = Math.max(a.length, b.length);
  if (longest < 4) return 0;
  const d = distance(a, b);
  return d === 1 ? 0.85 : d === 2 && longest >= 7 ? 0.7 : 0;
}

const weight = (t: string) => (WEAK.has(t) ? 0.4 : 1);

/** How well a header names a field, 0…1. */
export function headerScore(header: string, field: Field): number {
  const h = tokens(header);
  if (!h.length) return 0;
  const hasOwner = h.some((t) => OWNER_Q.has(t));
  const hasTenant = h.some((t) => TENANT_Q.has(t));
  let best = 0;
  for (const syn of SYN_TOKENS[field]) {
    let covered = 0;
    let total = 0;
    for (const s of syn) {
      total += weight(s);
      covered += weight(s) * Math.max(0, ...h.map((t) => tokenMatch(t, s)));
    }
    // header words the synonym does not explain dilute the match ("شماره واحد" is not just "واحد")
    let extra = 0;
    for (const t of h) if (!syn.some((s) => tokenMatch(t, s) > 0)) extra += weight(t);
    const score = covered / (total + extra * 0.5);
    if (score > best) best = score;
  }
  // a header that names whose value it is must not land on the generic field, and vice versa
  const q = QUALIFIED[field];
  if (q === null && (hasOwner || hasTenant) && field !== 'role') best *= 0.55;
  if (q === 'owner' && hasTenant) best = 0;
  if (q === 'tenant' && hasOwner) best = 0;
  return Math.min(1, best);
}

// ── value parsers ──────────────────────────────────────────────────────────

/** Iranian mobile → +989XXXXXXXXX, or null. Accepts 0912…, 912… (Excel ate the 0), +98, 0098, 98…, spaces and dashes. */
export function parseMobile(raw: string): string | null {
  const s = asciiDigits(raw).replace(/[\s\-–().‌‎‏‪-‮]/g, '');
  if (/^09\d{9}$/.test(s)) return `+98${s.slice(1)}`;
  if (/^9\d{9}$/.test(s)) return `+98${s}`;
  if (/^\+989\d{9}$/.test(s)) return s;
  if (/^00989\d{9}$/.test(s)) return `+${s.slice(2)}`;
  if (/^989\d{9}$/.test(s)) return `+${s}`;
  return null;
}

/** Splits a cell that holds more than one phone ("0912… / 0935…"). */
export function splitPhones(raw: string): string[] {
  return asciiDigits(raw).split(/[,،;؛/|\n]|\s{2,}|\s+(?:و|or|یا)\s+/).map((x) => x.trim()).filter(Boolean);
}

const ORDINALS = ['همکف', 'اول', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم', 'نهم', 'دهم', 'یازدهم', 'دوازدهم', 'سیزدهم', 'چهاردهم', 'پانزدهم', 'شانزدهم', 'هفدهم', 'هجدهم', 'نوزدهم', 'بیستم'];

export function parseFloor(raw: string): number | null {
  const plain = asciiDigits(raw).trim();
  if (/^-?\d{1,3}\.0+$/.test(plain)) return parseFloor(plain.replace(/\.0+$/, ''));
  let s = key(raw).replace(/^(طبقه|floor|level|ط)\s*/, '').trim();
  if (!s) return null;
  if (/^(همکف|لابی|پیلوت|ground|g|lobby|hamkaf)$/.test(s)) return 0;
  if (/^(زیرزمین|زیر زمین|basement|b)$/.test(s)) return -1;
  const neg = /^(منفی|زیرزمین|b|minus|−|-)\s*/.exec(s);
  if (neg) s = s.slice(neg[0].length).trim();
  const ord = ORDINALS.indexOf(s.replace(/\s+/g, ''));
  let n: number | null = ord >= 0 ? ord : /^\d{1,3}$/.test(s) ? Number(s) : /^\d{1,3}\.0+$/.test(s) ? Math.trunc(Number(s)) : null;
  if (n === null) return null;
  if (neg) n = -n;
  return n >= -5 && n <= 200 ? n : null;
}

/** Area in m² as a decimal string with at most two decimals, or null. */
export function parseArea(raw: string): string | null {
  let s = asciiDigits(raw).toLowerCase()
    .replace(/متر\s*مربع|مترمربع|متر|م²|م2|m²|m2|sqm|sq\s*m|meters?/g, '')
    .replace(/\s+/g, '')
    .replace(/٫/g, '.');
  // "125/5" is how many Persian keyboards type a decimal; "1,250" is thousands, "125,5" is a decimal comma
  if (/^\d+\/\d{1,2}$/.test(s)) s = s.replace('/', '.');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  if (!/^\d{1,6}(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100) / 100;
  if (!(n > 0)) return null;
  return String(n);
}

/** Unit number: "واحد ۱۲" → "12", "12.0" (Excel) → "12", "A-101" kept. */
export function parseUnit(raw: string): string | null {
  let s = asciiDigits(persian(raw)).replace(/^(واحد|شماره|unit|apt|apartment|flat|suite|#|پلاک)\s*[.:#-]?\s*/i, '').replace(/\s+/g, '').trim();
  if (/^\d+\.0+$/.test(s)) s = s.replace(/\.0+$/, '');
  if (!s) return null;
  return /^[\p{L}\p{N}-]{1,10}$/u.test(s) ? s.toUpperCase() : null;
}

/** The floor a unit number implies in the common scheme (1204 → 12, 802 → 8, 101 → 1), or null. */
export function floorFromUnit(unit: string): number | null {
  const m = /^(?:[A-Z؀-ۿ]+-?)?(\d{3,4})$/.exec(unit);
  if (!m) return null;
  return Math.floor(Number(m[1]) / 100);
}

export type RoleValue = PersonRole | 'VACANT' | null;
export function parseRole(raw: string): RoleValue | undefined {
  const s = key(raw);
  if (!s) return null;
  if (/(مستاجر|tenant|renter|اجاره|rent)/.test(s)) return 'TENANT';
  if (/(نماینده|وکیل|proxy|representative|agent)/.test(s)) return 'PROXY';
  if (/(مالک|owner|صاحبخانه|landlord|ملک)/.test(s)) return 'OWNER';
  if (/(خالی|vacant|empty|بدون ساکن)/.test(s)) return 'VACANT';
  return undefined;
}

function cleanName(raw: string): string | null {
  const s = persian(raw);
  if (!s || /^[-–—.0]+$/.test(s)) return null;
  return s.slice(0, 80);
}

// ── column mapping ─────────────────────────────────────────────────────────

export type Mapping = (Field | null)[];
export interface ColumnGuess { col: number; header: string; field: Field | null; confidence: number; by: 'header' | 'content' | 'manual' | null; sample: string[] }

interface Profile { phone: number; floor: number; area: number; unit: number; unitLike: number; role: number; name: number; filled: number }

function profile(values: string[]): Profile {
  const v = values.filter((x) => x.trim() !== '');
  const n = v.length || 1;
  const frac = (f: (x: string) => boolean) => v.filter(f).length / n;
  return {
    filled: v.length,
    phone: frac((x) => splitPhones(x).some((p) => parseMobile(p) !== null)),
    floor: frac((x) => { const f = parseFloor(x); return f !== null && f <= 60; }),
    area: frac((x) => { const a = parseArea(x); return a !== null && Number(a) >= 20 && Number(a) <= 2000; }),
    unit: frac((x) => parseUnit(x) !== null),
    // unit numbers are distinct and follow the floor-and-door scheme (101, 102, 1204); areas repeat
    unitLike: frac((x) => { const u = parseUnit(x); return u !== null && floorFromUnit(u) !== null; }) * (new Set(v).size / n),
    role: frac((x) => { const r = parseRole(x); return r !== undefined && r !== null; }),
    name: frac((x) => /\p{L}{2,}/u.test(persian(x)) && parseRole(x) === undefined && !/\d{4,}/.test(asciiDigits(x))),
  };
}

/** Picks the header row: among the first 15 rows, the one whose cells name the most fields. */
export function findHeaderRow(grid: Grid): number | null {
  let best = { row: -1, score: 0 };
  for (let r = 0; r < Math.min(15, grid.length); r++) {
    const cells = grid[r].filter((c) => c.trim());
    if (cells.length < 2) continue;
    let score = 0;
    let strong = 0;
    for (const c of cells) {
      const s = Math.max(...FIELDS.map((f) => headerScore(c, f.key)));
      if (s >= 0.6) { score += s; if (s >= 0.8) strong++; }
    }
    if (strong >= 1 && score > best.score) best = { row: r, score };
  }
  return best.row >= 0 && best.score >= 1.2 ? best.row : null;
}

/**
 * Maps columns to fields. Headers first; content decides what headers leave open, and vetoes a header whose
 * column plainly holds something else (a "شماره" column full of mobiles is a phone column, not the unit).
 */
export function guessMapping(grid: Grid, headerRow: number | null): ColumnGuess[] {
  const width = Math.max(0, ...grid.map((r) => r.length));
  const header = headerRow === null ? [] : grid[headerRow];
  const data = grid.slice(headerRow === null ? 0 : headerRow + 1, (headerRow ?? -1) + 1 + 300);
  const cols = Array.from({ length: width }, (_, c) => ({
    col: c,
    header: (header[c] ?? '').trim(),
    values: data.map((r) => r[c] ?? ''),
  }));
  const profiles = cols.map((c) => profile(c.values));

  type Cand = { col: number; field: Field; score: number; by: 'header' | 'content' };
  const cands: Cand[] = [];
  for (const c of cols) {
    const p = profiles[c.col];
    if (!p.filled && !c.header) continue;
    for (const f of FIELDS) {
      let s = c.header ? headerScore(c.header, f.key) : 0;
      // content agreement lifts a weak header; disagreement sinks a strong one
      if (s > 0 && p.filled >= 3) {
        const fits = contentFit(f.key, p);
        if (fits !== null) s = fits >= 0.6 ? Math.min(1, s + 0.15) : fits < 0.2 ? s * 0.4 : s;
      }
      if (s >= 0.5) cands.push({ col: c.col, field: f.key, score: s, by: 'header' });
    }
    // content alone, for columns with no usable header
    if (p.filled >= 2) {
      const unitish = p.unitLike >= 0.9;
      const content: [Field, number][] = [['phone', p.phone], ['area', p.area * (unitish ? 0.6 : 0.95)], ['role', p.role], ['floor', p.floor * 0.7], ['unit', unitish ? 0.95 : p.unit * 0.6], ['name', p.name * 0.6]];
      for (const [f, fit] of content) if (fit >= 0.8 * (f === 'unit' || f === 'name' ? 0.6 : f === 'floor' ? 0.7 : 1)) cands.push({ col: c.col, field: f, score: Math.min(0.69, fit * 0.7), by: 'content' });
    }
  }
  cands.sort((a, b) => b.score - a.score || a.col - b.col);
  const byCol = new Map<number, Cand>();
  const taken = new Set<Field>();
  for (const c of cands) {
    if (byCol.has(c.col) || taken.has(c.field)) continue;
    byCol.set(c.col, c);
    taken.add(c.field);
  }
  // two unlabelled phone columns side by side: the usual sheet is owner then tenant
  const phones = cols.filter((c) => !byCol.has(c.col) && profiles[c.col].phone >= 0.8 && profiles[c.col].filled >= 2);
  const genericPhone = [...byCol.values()].find((c) => c.field === 'phone' && c.by === 'content');
  if (genericPhone && phones.length === 1 && !taken.has('role') && !taken.has('ownerPhone') && !taken.has('tenantPhone')) {
    byCol.set(genericPhone.col, { ...genericPhone, field: 'ownerPhone', score: 0.55 });
    byCol.set(phones[0].col, { col: phones[0].col, field: 'tenantPhone', score: 0.5, by: 'content' });
  }
  return cols.map((c) => {
    const g = byCol.get(c.col);
    return { col: c.col, header: c.header, field: g?.field ?? null, confidence: g ? Math.round(g.score * 100) / 100 : 0, by: g?.by ?? null, sample: c.values.filter((v) => v.trim()).slice(0, 3) };
  });
}

function contentFit(f: Field, p: Profile): number | null {
  switch (f) {
    case 'phone': case 'ownerPhone': case 'tenantPhone': return p.phone;
    case 'area': return p.area;
    case 'floor': return p.floor;
    case 'role': return p.role;
    case 'unit': return p.unit * (p.phone > 0.5 ? 0 : 1);
    case 'name': case 'ownerName': case 'tenantName': return p.name;
    default: return null;
  }
}

// ── rows ───────────────────────────────────────────────────────────────────

export type Level = 'error' | 'warn' | 'info';
export interface Issue { level: Level; field?: Field; msg: string }
export interface PersonPlan { name: string | null; phone: string; role: PersonRole; action: 'add' | 'invite' | 'exists' | 'pending' | 'duplicate' | 'blocked' }
export interface RowPlan {
  line: number; // 1-based row number in the sheet, as the manager sees it in Excel
  unit: string | null;
  floor: number | null;
  area: string | null;
  block: string | null;
  unitAction: 'create' | 'same' | 'update' | 'keep' | null;
  persons: PersonPlan[];
  issues: Issue[];
  status: 'ok' | 'warn' | 'error' | 'skip';
}

export interface Existing {
  units: Map<string, { floor: number; areaM2: string }>;
  /** `${unit}|${phone}|${role}` for current memberships */
  members: Set<string>;
  /** `${unit}|${phone}|${role}` for open invites */
  invites: Set<string>;
  /** phones that already have an account: they get the membership at once instead of an invite */
  users: Set<string>;
}

export interface Analysis {
  rows: RowPlan[];
  summary: {
    rows: number; ok: number; warn: number; error: number; skip: number;
    unitsNew: number; unitsSame: number; unitsUpdate: number; unitsKeep: number;
    peopleAdd: number; peopleInvite: number; peopleExisting: number;
    layout: 'wide' | 'long' | 'units';
  };
}

const ROLE_FA: Record<PersonRole, string> = { OWNER: 'مالک', TENANT: 'مستأجر', PROXY: 'نماینده' };

export function analyze(grid: Grid, headerRow: number | null, mapping: Mapping, existing: Existing, opts: { updateExisting?: boolean } = {}): Analysis {
  const col = (f: Field) => mapping.indexOf(f);
  const at = (r: string[], f: Field) => { const c = col(f); return c >= 0 ? (r[c] ?? '').trim() : ''; };
  const has = (f: Field) => col(f) >= 0;
  const layout: Analysis['summary']['layout'] = has('ownerPhone') || has('tenantPhone') || has('ownerName') || has('tenantName') ? 'wide' : has('phone') ? 'long' : 'units';
  const start = headerRow === null ? 0 : headerRow + 1;

  const rows: RowPlan[] = [];
  for (let i = start; i < grid.length; i++) {
    const r = grid[i];
    if (!r.some((c) => c.trim())) continue;
    const plan: RowPlan = { line: i + 1, unit: null, floor: null, area: null, block: null, unitAction: null, persons: [], issues: [], status: 'ok' };
    const err = (msg: string, field?: Field) => plan.issues.push({ level: 'error', msg, field });
    const warn = (msg: string, field?: Field) => plan.issues.push({ level: 'warn', msg, field });
    const info = (msg: string, field?: Field) => plan.issues.push({ level: 'info', msg, field });

    // a totals line or a note at the bottom of the sheet is not a unit
    const rawUnit = at(r, 'unit');
    if (/^(جمع|مجموع|total|sum|توضیح|توضیحات|note)/i.test(key(rawUnit || r.find((c) => c.trim()) || ''))) { plan.status = 'skip'; plan.issues.push({ level: 'info', msg: 'ردیف جمع یا توضیح است و وارد نمی‌شود.' }); rows.push(plan); continue; }

    plan.unit = rawUnit ? parseUnit(rawUnit) : null;
    if (!rawUnit) err('شماره‌ی واحد خالی است.', 'unit');
    else if (!plan.unit) err(`شماره‌ی واحد «${rawUnit}» خوانا نیست. فقط عدد و حرف، حداکثر ۱۰ نویسه.`, 'unit');

    plan.block = has('block') ? cleanName(at(r, 'block')) : null;

    const rawFloor = at(r, 'floor');
    if (rawFloor) {
      plan.floor = parseFloor(rawFloor);
      if (plan.floor === null) err(`طبقه‌ی «${rawFloor}» خوانا نیست.`, 'floor');
    }
    const rawArea = at(r, 'area');
    if (rawArea) {
      plan.area = parseArea(rawArea);
      if (plan.area === null) err(`متراژ «${rawArea}» عدد نیست.`, 'area');
      else if (Number(plan.area) < 15 || Number(plan.area) > 3000) err(`متراژ ${plan.area} متر برای یک واحد ممکن نیست.`, 'area');
      else if (Number(plan.area) < 25 || Number(plan.area) > 1000) warn(`متراژ ${plan.area} متر غیرعادی است. درست است؟`, 'area');
    }

    // people on the row
    const addPerson = (nameRaw: string, phoneRaw: string, role: PersonRole, f: Field) => {
      if (!phoneRaw) {
        if (nameRaw) warn(`برای ${ROLE_FA[role]} (${persian(nameRaw)}) شماره‌ی موبایل نیامده؛ بدون شماره دعوتی ساخته نمی‌شود.`, f);
        return;
      }
      const parts = splitPhones(phoneRaw);
      const mobiles = parts.map(parseMobile);
      const first = mobiles.find((m): m is string => m !== null);
      if (!first) {
        const landline = /^0?[1-8]\d{6,10}$/.test(asciiDigits(parts[0] ?? '').replace(/\D/g, ''));
        err(landline ? `«${phoneRaw}» تلفن ثابت است؛ ورود به اُرُسی با موبایل است.` : `شماره‌ی «${phoneRaw}» موبایل معتبر ایران نیست.`, f);
        return;
      }
      if (parts.length > 1) warn(`در یک خانه چند شماره بود؛ اولین موبایل (${first.replace('+98', '0')}) برداشته شد.`, f);
      plan.persons.push({ name: nameRaw ? cleanName(nameRaw) : null, phone: first, role, action: 'invite' });
    };

    if (layout === 'wide') {
      addPerson(at(r, 'ownerName'), at(r, 'ownerPhone'), 'OWNER', 'ownerPhone');
      addPerson(at(r, 'tenantName'), at(r, 'tenantPhone'), 'TENANT', 'tenantPhone');
    }
    if (has('phone') || (layout !== 'wide' && has('name'))) {
      const rawRole = at(r, 'role');
      let role: RoleValue | undefined = has('role') ? parseRole(rawRole) : null;
      if (role === undefined) { err(`نقش «${rawRole}» شناخته نشد. مالک، مستأجر یا نماینده بنویسید.`, 'role'); role = null; }
      else if (role === 'VACANT') { if (at(r, 'phone')) warn('واحد «خالی» علامت خورده ولی شماره دارد؛ شماره نادیده گرفته شد.', 'role'); }
      else {
        if (role === null && at(r, 'phone')) {
          role = layout === 'wide' ? 'TENANT' : 'OWNER';
          info(`نقش نیامده بود؛ ${ROLE_FA[role]} فرض شد.`, 'role');
        }
        if (role) addPerson(at(r, 'name'), at(r, 'phone'), role, 'phone');
      }
    }
    rows.push(plan);
  }

  // ── across rows ──────────────────────────────────────────────────────────
  // the same unit number in two blocks: numbers must be unique in a building, so prefix the block
  const blocksOf = new Map<string, Set<string>>();
  for (const p of rows) if (p.unit && p.block) blocksOf.set(p.unit, (blocksOf.get(p.unit) ?? new Set()).add(p.block));
  for (const p of rows) {
    if (p.unit && p.block && (blocksOf.get(p.unit)?.size ?? 0) > 1) {
      const prefixed = `${asciiDigits(p.block).replace(/^(بلوک|block|برج|tower)\s*/i, '').replace(/\s+/g, '')}-${p.unit}`.toUpperCase().slice(0, 10);
      p.issues.push({ level: 'info', msg: `شماره‌ی ${p.unit} در چند بلوک تکرار شده؛ واحد با نام ${prefixed} ثبت می‌شود.`, field: 'unit' });
      p.unit = prefixed;
    }
  }

  // one unit on several rows (a row per person): merge, and catch rows that disagree
  const firstRow = new Map<string, RowPlan>();
  for (const p of rows) {
    if (!p.unit || p.status === 'skip') continue;
    const prev = firstRow.get(p.unit);
    if (!prev) { firstRow.set(p.unit, p); continue; }
    if (p.floor !== null && prev.floor !== null && p.floor !== prev.floor) p.issues.push({ level: 'error', field: 'floor', msg: `طبقه با ردیف ${prev.line} (طبقه ${prev.floor}) فرق دارد.` });
    if (p.area !== null && prev.area !== null && Number(p.area) !== Number(prev.area)) p.issues.push({ level: 'error', field: 'area', msg: `متراژ با ردیف ${prev.line} (${prev.area} متر) فرق دارد.` });
    if (layout !== 'long' && !p.persons.length) p.issues.push({ level: 'warn', msg: `واحد ${p.unit} در ردیف ${prev.line} هم آمده بود.`, field: 'unit' });
    p.floor ??= prev.floor;
    p.area ??= prev.area;
    prev.floor ??= p.floor;
    prev.area ??= p.area;
  }

  // floors and areas missing on every row of a unit
  for (const p of rows) {
    if (!p.unit || p.status === 'skip' || p.issues.some((x) => x.level === 'error' && (x.field === 'unit' || x.field === 'floor' || x.field === 'area'))) continue;
    const ex = existing.units.get(p.unit);
    if (p.floor === null && !p.issues.some((x) => x.field === 'floor')) {
      if (ex) p.floor = ex.floor;
      else {
        const f = floorFromUnit(p.unit);
        if (f !== null) { p.floor = f; p.issues.push({ level: 'info', field: 'floor', msg: `طبقه نیامده بود؛ از شماره‌ی واحد، طبقه ${f} فرض شد.` }); }
        else p.issues.push({ level: 'error', field: 'floor', msg: 'طبقه نیامده و از شماره‌ی واحد هم پیدا نیست.' });
      }
    }
    if (p.area === null && !ex && !p.issues.some((x) => x.field === 'area')) p.issues.push({ level: 'error', field: 'area', msg: 'متراژ واحد جدید لازم است؛ شارژ به نسبت متراژ تقسیم می‌شود.' });
  }

  // what happens to each unit, compared with the building as it is
  const decided = new Set<string>();
  for (const p of rows) {
    if (!p.unit || p.status === 'skip' || p.issues.some((x) => x.level === 'error')) continue;
    const ex = existing.units.get(p.unit);
    if (decided.has(p.unit)) { p.unitAction = ex ? 'same' : null; continue; }
    decided.add(p.unit);
    if (!ex) { p.unitAction = 'create'; continue; }
    const diffs: string[] = [];
    if (p.floor !== null && p.floor !== ex.floor) diffs.push(`طبقه ${ex.floor} ← ${p.floor}`);
    if (p.area !== null && Number(p.area) !== Number(ex.areaM2)) diffs.push(`متراژ ${Number(ex.areaM2)} ← ${p.area}`);
    if (!diffs.length) p.unitAction = 'same';
    else if (opts.updateExisting) { p.unitAction = 'update'; p.issues.push({ level: 'warn', msg: `واحد ${p.unit} در سامانه هست و به‌روز می‌شود: ${diffs.join('، ')}.` }); }
    else { p.unitAction = 'keep'; p.issues.push({ level: 'warn', msg: `واحد ${p.unit} در سامانه با مقدار دیگری ثبت است (${diffs.join('، ')}). مقدار سامانه می‌ماند؛ اگر فایل درست است، گزینه‌ی «واحدهای موجود را هم از فایل به‌روز کن» را بزنید.` }); }
  }

  // people: duplicates in the file, conflicts, and who is already in
  const seen = new Map<string, number>(); // unit|phone|role → line
  const phoneRole = new Map<string, { role: PersonRole; line: number }>(); // unit|phone → first role
  for (const p of rows) {
    if (!p.unit || p.status === 'skip') continue;
    for (const person of p.persons) {
      const k = `${p.unit}|${person.phone}|${person.role}`;
      const kp = `${p.unit}|${person.phone}`;
      const dupLine = seen.get(k);
      if (dupLine !== undefined) { person.action = 'duplicate'; p.issues.push({ level: 'info', msg: `${ROLE_FA[person.role]} ${person.phone.replace('+98', '0')} در ردیف ${dupLine} هم آمده؛ یک بار ثبت می‌شود.` }); continue; }
      const other = phoneRole.get(kp);
      if (other && other.role !== person.role) p.issues.push({ level: 'error', msg: `شماره‌ی ${person.phone.replace('+98', '0')} در ردیف ${other.line} ${ROLE_FA[other.role]} همین واحد است و اینجا ${ROLE_FA[person.role]}. یکی را درست کنید.` });
      seen.set(k, p.line);
      if (!other) phoneRole.set(kp, { role: person.role, line: p.line });
      if (existing.members.has(k)) person.action = 'exists';
      else if (existing.invites.has(k)) person.action = 'pending';
      else person.action = existing.users.has(person.phone) ? 'add' : 'invite';
    }
  }

  for (const p of rows) {
    if (p.status === 'skip') continue;
    p.status = p.issues.some((x) => x.level === 'error') ? 'error' : p.issues.some((x) => x.level === 'warn') ? 'warn' : 'ok';
    if (p.status === 'error') { p.unitAction = null; for (const x of p.persons) if (x.action === 'invite' || x.action === 'add') x.action = 'blocked'; }
  }
  // a unit whose first row failed but a later row passed must still be created by that later row
  const creating = new Set(rows.filter((p) => p.unitAction === 'create').map((p) => p.unit));
  for (const p of rows) if (p.status !== 'error' && p.status !== 'skip' && p.unit && !existing.units.has(p.unit) && !creating.has(p.unit) && p.floor !== null && p.area !== null) { p.unitAction = 'create'; creating.add(p.unit); }

  const live = rows.filter((p) => p.status === 'ok' || p.status === 'warn');
  const people = live.flatMap((p) => p.persons);
  return {
    rows,
    summary: {
      rows: rows.length,
      ok: rows.filter((p) => p.status === 'ok').length,
      warn: rows.filter((p) => p.status === 'warn').length,
      error: rows.filter((p) => p.status === 'error').length,
      skip: rows.filter((p) => p.status === 'skip').length,
      unitsNew: live.filter((p) => p.unitAction === 'create').length,
      unitsSame: new Set(live.filter((p) => p.unitAction === 'same').map((p) => p.unit)).size,
      unitsUpdate: live.filter((p) => p.unitAction === 'update').length,
      unitsKeep: live.filter((p) => p.unitAction === 'keep').length,
      peopleAdd: people.filter((x) => x.action === 'add').length,
      peopleInvite: people.filter((x) => x.action === 'invite').length,
      peopleExisting: people.filter((x) => x.action === 'exists' || x.action === 'pending').length,
      layout,
    },
  };
}

/** A mapping must name the unit column; and a person needs a phone column to be invited. */
export function mappingProblems(mapping: Mapping): string[] {
  const out: string[] = [];
  if (!mapping.includes('unit')) out.push('ستون «شماره واحد» مشخص نشده است.');
  const dup = FIELDS.filter((f) => mapping.filter((m) => m === f.key).length > 1);
  for (const f of dup) out.push(`«${f.fa}» به بیش از یک ستون نسبت داده شده است.`);
  if (mapping.includes('role') && !mapping.includes('phone')) out.push('ستون «نقش» هست ولی ستون «موبایل» مشخص نشده است.');
  return out;
}

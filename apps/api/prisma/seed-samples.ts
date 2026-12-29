/**
 * Four sample buildings for hands-on testing, one per plan: free trial, «پنجره», «تالار», «عمارت» (3 blocks, 500 units).
 * Run: pnpm --filter api prisma:seed:samples        (idempotent: a building whose slug exists is skipped)
 *      SAMPLES_ROSTER=roster.json …                  (also writes every sign-in account to a JSON file)
 *
 * Every sample building's slug starts with `demo-`, and every sample phone is in the 0999 test range:
 *   0999 B 0000NN  staff accounts of building B (manager, accountant, board, lobby, staff, technician)
 *   0999 B 1 KFFPP owner of unit (block K, floor FF, position PP); 2 = tenant, 3 = proxy, 4 = open invite
 *   0999 0 000001  the platform admin, ADMIN in all four buildings
 * With DEMO_MODE=true these (and only accounts of `demo-` buildings) sign in with OTP_DEV_CODE; see auth.service.ts.
 *
 * The ledger is append-only: once seeded, a building's journal cannot be deleted, only reversed.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { Prisma, Role, Fund, EntryKind, FacilityKind } from '../src/generated/prisma/client.js';
import { chainHash, sha256 } from '../src/common/hash.js';
import { statementDueDate, toGregorian } from '../src/common/jalali.js';
import { allocateByWeight } from '../src/common/money.js';
import { refreshUnitStatements } from '../src/statements/statement-status.js';
import { LEAK_JPG, PANEL_JPG, RECEIPT_JPG } from './sample-assets.js';

/** The sample documents kept beside the Example Tower seed (invoices, quotes, photos, a contract). */
const SEED_MIME: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' };
const fileCache = new Map<string, { mime: string; bytes: Buffer; sha256: string }>();
function seedFile(name: string) {
  if (!fileCache.has(name)) {
    const bytes = readFileSync(new URL(`./seed-files/${name}`, import.meta.url));
    fileCache.set(name, { mime: SEED_MIME[name.split('.').pop()!], bytes, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  return fileCache.get(name)!;
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: (process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL)! }, process.env.VERCEL_ENV === 'preview' && process.env.PLATFORM_QA === 'isolated' ? { schema: 'orosi_qa_26' } : undefined) });

// ---------------------------------------------------------------- helpers

const H = 3_600_000;
const DAY = 24 * H;
const now = Date.now();
const id = () => 'cs' + randomBytes(11).toString('hex');
const fa = (s: string | number) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const T = (toman: number | bigint) => (BigInt(toman) * 10n).toString(); // toman → rial string
const ago = (hours: number) => new Date(now - hours * H);
const ahead = (hours: number) => new Date(now + hours * H);
const local09 = (phone: string) => '0' + phone.slice(3); // +98999… → 0999…
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Tehran wall-clock time `days` from today at hh:mm. */
const OFF = 210 * 60_000;
const tDate = (t: number) => new Date(t + OFF).toISOString().slice(0, 10);
const tAt = (days: number, hh: number, mm = 0) => {
  const [y, m, d] = tDate(now + days * DAY).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + (hh * 60 + mm) * 60_000 - OFF);
};
const weekday = (days: number) => (new Date(tDate(now + days * DAY)).getUTCDay() + 1) % 7; // 0 = Saturday
const jDate = (jy: number, jm: number, jd: number, hh = 10) => new Date(toGregorian(jy, jm, jd).getTime() + hh * H - OFF);

const FIRST_M = ['علی', 'محمد', 'رضا', 'حسین', 'مهدی', 'امیر', 'سعید', 'حمید', 'مجید', 'بهروز', 'کامران', 'فرهاد', 'بابک', 'پیمان', 'آرش', 'کیوان', 'سینا', 'نیما', 'پویا', 'داریوش', 'شهرام', 'مسعود', 'جواد', 'هومن', 'سامان', 'رامین', 'کوروش', 'بهزاد', 'اردلان', 'مازیار'];
const FIRST_F = ['مریم', 'زهرا', 'فاطمه', 'سارا', 'نرگس', 'لیلا', 'شیرین', 'مینا', 'الهام', 'نسرین', 'پریسا', 'نازنین', 'سیما', 'آزاده', 'مهسا', 'ترانه', 'گلناز', 'رویا', 'شبنم', 'هدیه', 'نیلوفر', 'سپیده', 'بهاره', 'یاسمن', 'مهتاب', 'فرناز', 'ژاله', 'آتنا', 'سمیرا', 'هانیه'];
const LAST = ['احمدی', 'رضایی', 'محمدی', 'حسینی', 'کریمی', 'موسوی', 'جعفری', 'صادقی', 'رحیمی', 'نوری', 'کاظمی', 'طاهری', 'شریفی', 'اکبری', 'قاسمی', 'یزدانی', 'افشار', 'تهرانی', 'شیرازی', 'فراهانی', 'نیک‌نام', 'پارسا', 'سلطانی', 'بهرامی', 'وکیلی', 'امینی', 'زمانی', 'خسروی', 'میرزایی', 'فاضلی', 'ملکی', 'اصفهانی', 'دلاوری', 'کیانی', 'نادری', 'روحانی', 'سپهری', 'مقدم', 'فرهمند', 'آریان'];
function personName(r: () => number) {
  const female = r() < 0.48;
  const f = female ? FIRST_F[Math.floor(r() * FIRST_F.length)] : FIRST_M[Math.floor(r() * FIRST_M.length)];
  return `${f} ${LAST[Math.floor(r() * LAST.length)]}`;
}
const CARS = ['پژو ۲۰۶ سفید', 'پژو ۴۰۵ نقره‌ای', 'سمند مشکی', 'دنا پلاس سفید', 'تارا خاکستری', 'کوییک قرمز', 'تویوتا کمری مشکی', 'هیوندای توسان سفید', 'کیا اسپورتیج نوک‌مدادی', 'بنز C200 مشکی', 'BMW X3 سفید', 'هایما S7 آبی', 'لکسوس NX سفید', 'مزدا ۳ قرمز', 'رنو تلیسمان سفید'];
const PLATE_L = ['ب', 'ج', 'د', 'س', 'ص', 'ط', 'ق', 'ل', 'م', 'ن', 'و', 'هـ', 'ی'];
const plate = (r: () => number) => `${10 + Math.floor(r() * 89)}${PLATE_L[Math.floor(r() * PLATE_L.length)]}${100 + Math.floor(r() * 899)}-${10 + Math.floor(r() * 89)}`;

// ---------------------------------------------------------------- spec

type Plan = 'FREE' | 'PANJEREH' | 'TALAR' | 'EMARAT';
interface BlockSpec { code: string; floors: number; perFloor: number; areas: number[]; top?: number }
interface Staff { nn: number; role: Role; title: string; name: string; unit?: string; extra?: Role[]; note?: string }
interface FacilityDef { name: string; kind: FacilityKind; mode: 'SHARED' | 'EXCLUSIVE'; capacity: number; slotMinutes: number; advanceDays?: number; cancelHours?: number; weeklyCap?: number; maxGuests?: number; feeToman?: number; depositToman?: number; needsApproval?: boolean; debtGate?: boolean; checkIn?: boolean; hours: { day: number; from: string; to: string; audience: string }[]; rules?: string }
interface Spec {
  digit: number; slug: string; name: string; nameEn: string; plan: Plan; planFa: string; bank: string; iban: string;
  blocks: BlockSpec[]; rateToman: number; reserveToman: number; payRate: number; tenantShare: number;
  months: [number, number][]; // closed months, oldest first; the next one stays open
  openingToman: [number, number, number];
  staff: Staff[];
  facilities: FacilityDef[];
  parking?: { guest: number; levels: string[] };
  lobby: boolean; contracts: boolean; renovation: boolean; keys: boolean;
  summary: string;
}

const week = (from: string, to: string, audience = 'ALL', days = [0, 1, 2, 3, 4, 5, 6]) => days.map((day) => ({ day, from, to, audience }));
const POOL_RULES = 'دوش گرفتن پیش از ورود الزامی است.\nکودکان زیر ۱۲ سال فقط با همراه.\nخوردن و آشامیدن کنار استخر ممنوع است.\nهر واحد حداکثر یک مهمان همراه.';
const HALL_RULES = 'سالن تا پایان سانس تمیز تحویل شود.\nپخش موسیقی بعد از ساعت ۲۲ ممنوع است.\nخسارت احتمالی از ودیعه کم می‌شود.';

const SPECS: Spec[] = [
  {
    digit: 1, slug: 'demo-free-golha', name: 'ساختمان گل‌ها', nameEn: 'Golha Residence', plan: 'FREE', planFa: 'رایگان (دو ماه آزمایشی، همهٔ امکانات عمارت باز)',
    bank: 'بانک ملت', iban: 'IR•• •••• •••• •••• •••• 1201',
    blocks: [{ code: '', floors: 6, perFloor: 4, areas: [95, 120, 95, 140] }],
    rateToman: 28_000, reserveToman: 400_000, payRate: 0.83, tenantShare: 0.25,
    months: [[1405, 8]], openingToman: [120_000_000, 350_000_000, 0],
    staff: [
      { nn: 1, role: 'MANAGER', title: 'مدیر ساختمان (ساکن واحد ۰۳۰۲)', name: 'بهاره کریمی', unit: '0302' },
      { nn: 2, role: 'ACCOUNTANT', title: 'حسابدار داوطلب', name: 'حمید نوری' },
      { nn: 3, role: 'BOARD', title: 'هیئت مدیره (مالک ۰۵۰۱)', name: 'کیوان سلطانی', unit: '0501' },
      { nn: 4, role: 'BOARD', title: 'هیئت مدیره (مالک ۰۲۰۳)', name: 'آزاده فرهمند', unit: '0203' },
      { nn: 5, role: 'BOARD', title: 'هیئت مدیره (مالک ۰۶۰۴)', name: 'داریوش امینی', unit: '0604' },
      { nn: 6, role: 'STAFF', title: 'سرایدار (کار لابی هم با اوست)', name: 'غلامرضا محمدی' },
      { nn: 7, role: 'TECHNICIAN', title: 'تکنسین تأسیسات (پاره‌وقت)', name: 'یوسف قاسمی' },
    ],
    facilities: [
      { name: 'استخر کوچک', kind: 'POOL', mode: 'SHARED', capacity: 6, slotMinutes: 60, advanceDays: 5, cancelHours: 4, weeklyCap: 2, maxGuests: 1, debtGate: true, hours: [...week('09:00', '13:00', 'WOMEN', [0, 2, 4]), ...week('17:00', '22:00', 'MEN', [0, 1, 2, 3, 4]), ...week('10:00', '18:00', 'FAMILY', [5, 6])], rules: POOL_RULES },
      { name: 'سونای خشک', kind: 'SAUNA', mode: 'SHARED', capacity: 4, slotMinutes: 45, advanceDays: 3, cancelHours: 2, hours: week('16:00', '22:00') },
    ],
    parking: { guest: 2, levels: ['-1'] },
    lobby: true, contracts: true, renovation: true, keys: true,
    summary: 'ساختمان کوچک ۲۴ واحدی، تازه ثبت‌نام‌کرده، در دورهٔ رایگان. استخر کوچک و سونا، پارکینگ با ۲ جای مهمان. سرایدار کار لابی را هم انجام می‌دهد. فقط آبان بسته شده (نخستین گزارش ماهانه).',
  },
  {
    digit: 2, slug: 'demo-panjereh-sarv', name: 'برج سرو', nameEn: 'Sarv Tower', plan: 'PANJEREH', planFa: 'سطح ۱ · پنجره (حساب کامل ساختمان)',
    bank: 'بانک پاسارگاد', iban: 'IR•• •••• •••• •••• •••• 2290',
    blocks: [{ code: 'A', floors: 10, perFloor: 4, areas: [110, 135, 110, 160] }, { code: 'B', floors: 10, perFloor: 4, areas: [90, 125, 90, 150] }],
    rateToman: 32_000, reserveToman: 600_000, payRate: 0.78, tenantShare: 0.3,
    months: [[1405, 7], [1405, 8]], openingToman: [420_000_000, 1_250_000_000, 180_000_000],
    staff: [
      { nn: 1, role: 'MANAGER', title: 'مدیر ساختمان (حقوق‌بگیر)', name: 'مسعود طاهری' },
      { nn: 2, role: 'ACCOUNTANT', title: 'حسابدار', name: 'سپیده اکبری' },
      { nn: 3, role: 'BOARD', title: 'رئیس هیئت مدیره (مالک A-0904)', name: 'بهروز افشار', unit: 'A-0904' },
      { nn: 4, role: 'BOARD', title: 'هیئت مدیره (مالک B-0602)', name: 'نسرین شریفی', unit: 'B-0602' },
      { nn: 5, role: 'BOARD', title: 'هیئت مدیره (مالک A-0301)', name: 'پیمان یزدانی', unit: 'A-0301' },
      { nn: 6, role: 'STAFF', title: 'سرایدار', name: 'اصغر رحیمی' },
      { nn: 7, role: 'STAFF', title: 'نظافتچی مشاعات', name: 'زهرا جعفری' },
      { nn: 8, role: 'TECHNICIAN', title: 'تکنسین برق و آسانسور', name: 'مجید کاظمی' },
    ],
    facilities: [],
    lobby: false, contracts: false, renovation: false, keys: false,
    summary: 'برج ۸۰ واحدی در دو بلوک، فقط امکانات مالی و پایه: شارژ، دفتر، هزینهٔ چندامضایی، گزارش واریز، اطلاعیه، اعلام خرابی و رأی‌گیری. بدون استخر، رزرو، پارکینگ و لابی. مهر و آبان بسته شده‌اند.',
  },
  {
    digit: 3, slug: 'demo-talar-aseman', name: 'برج آسمان', nameEn: 'Aseman Tower', plan: 'TALAR', planFa: 'سطح ۲ · تالار (رزرو، پارکینگ، قرارداد، بازسازی)',
    bank: 'بانک سامان', iban: 'IR•• •••• •••• •••• •••• 3318',
    blocks: [{ code: 'A', floors: 14, perFloor: 4, areas: [140, 175, 140, 210], top: 320 }, { code: 'B', floors: 14, perFloor: 4, areas: [125, 160, 125, 190], top: 290 }],
    rateToman: 45_000, reserveToman: 1_000_000, payRate: 0.86, tenantShare: 0.3,
    months: [[1405, 7], [1405, 8]], openingToman: [900_000_000, 3_400_000_000, 250_000_000],
    staff: [
      { nn: 1, role: 'MANAGER', title: 'مدیر ساختمان', name: 'شیرین موسوی' },
      { nn: 2, role: 'ACCOUNTANT', title: 'حسابدار', name: 'رامین صادقی' },
      { nn: 3, role: 'BOARD', title: 'رئیس هیئت مدیره (مالک A-1404)', name: 'فرهاد تهرانی', unit: 'A-1404' },
      { nn: 4, role: 'BOARD', title: 'هیئت مدیره (مالک B-0703)', name: 'لیلا پارسا', unit: 'B-0703' },
      { nn: 5, role: 'BOARD', title: 'هیئت مدیره (مالک A-0502)', name: 'سعید خسروی', unit: 'A-0502' },
      { nn: 6, role: 'STAFF', title: 'سرایدار بلوک A', name: 'رحمان زمانی' },
      { nn: 7, role: 'STAFF', title: 'مسئول باشگاه و سالن‌ها', name: 'نرگس بهرامی' },
      { nn: 8, role: 'TECHNICIAN', title: 'تکنسین تأسیسات', name: 'جواد میرزایی' },
      { nn: 9, role: 'TECHNICIAN', title: 'تکنسین برق', name: 'هومن کیانی' },
    ],
    facilities: [
      { name: 'باشگاه بدنسازی', kind: 'GYM', mode: 'SHARED', capacity: 12, slotMinutes: 60, advanceDays: 3, cancelHours: 2, weeklyCap: 5, checkIn: true, hours: week('06:00', '23:00') },
      { name: 'سالن همایش بزرگ', kind: 'HALL', mode: 'EXCLUSIVE', capacity: 120, slotMinutes: 240, advanceDays: 45, cancelHours: 72, maxGuests: 119, feeToman: 3_000_000, depositToman: 15_000_000, needsApproval: true, debtGate: true, hours: week('10:00', '23:00'), rules: HALL_RULES },
      { name: 'سالن مهمانی کوچک', kind: 'HALL', mode: 'EXCLUSIVE', capacity: 35, slotMinutes: 180, advanceDays: 21, cancelHours: 24, maxGuests: 34, feeToman: 800_000, depositToman: 5_000_000, hours: week('12:00', '23:00'), rules: HALL_RULES },
      { name: 'باربیکیو پشت‌بام', kind: 'BBQ', mode: 'EXCLUSIVE', capacity: 15, slotMinutes: 180, advanceDays: 14, cancelHours: 24, maxGuests: 14, depositToman: 2_000_000, hours: week('16:00', '24:00', 'ALL', [3, 4, 5, 6]) },
    ],
    parking: { guest: 6, levels: ['-1', '-2'] },
    lobby: false, contracts: true, renovation: true, keys: false,
    summary: 'برج ۱۱۲ واحدی در دو بلوک با باشگاه، دو سالن اجتماعات (همایش بزرگ با تأیید مدیر و مهمانی کوچک بدون تأیید)، باربیکیو پشت‌بام و پارکینگ با ۶ جای مهمان. استخر و لابی ندارد. قرارداد نگهداری و مجوز بازسازی فعال.',
  },
  {
    digit: 4, slug: 'demo-emarat-almas', name: 'مجتمع مسکونی الماس', nameEn: 'Almas Residential Complex', plan: 'EMARAT', planFa: 'سطح ۳ · عمارت (همهٔ امکانات + لابی، کلید، دفتر شیفت)',
    bank: 'بانک تجارت', iban: 'IR•• •••• •••• •••• •••• 4500',
    blocks: [
      { code: 'A', floors: 20, perFloor: 8, areas: [120, 145, 95, 170, 120, 145, 95, 210] },
      { code: 'B', floors: 20, perFloor: 8, areas: [115, 140, 90, 165, 115, 140, 90, 200] },
      { code: 'C', floors: 18, perFloor: 10, areas: [85, 110, 130, 85, 150, 85, 110, 130, 85, 180] },
    ],
    rateToman: 55_000, reserveToman: 1_500_000, payRate: 0.88, tenantShare: 0.35,
    months: [[1405, 7], [1405, 8]], openingToman: [6_500_000_000, 24_000_000_000, 1_800_000_000],
    staff: [
      { nn: 1, role: 'MANAGER', title: 'مدیر مجتمع', name: 'کامران شیرازی' },
      { nn: 2, role: 'MANAGER', title: 'معاون مدیر (امور بلوک C)', name: 'الهام فراهانی' },
      { nn: 3, role: 'ACCOUNTANT', title: 'حسابدار ارشد', name: 'رضا وکیلی' },
      { nn: 4, role: 'ACCOUNTANT', title: 'کمک‌حسابدار', name: 'مهسا ملکی' },
      { nn: 5, role: 'BOARD', title: 'رئیس هیئت مدیره (مالک A-2008)', name: 'اردلان نادری', unit: 'A-2008' },
      { nn: 6, role: 'BOARD', title: 'هیئت مدیره (مالک A-1103)', name: 'ترانه سپهری', unit: 'A-1103' },
      { nn: 7, role: 'BOARD', title: 'هیئت مدیره (مالک B-1506)', name: 'مازیار مقدم', unit: 'B-1506' },
      { nn: 8, role: 'BOARD', title: 'هیئت مدیره (مالک B-0402)', name: 'گلناز دلاوری', unit: 'B-0402' },
      { nn: 9, role: 'BOARD', title: 'هیئت مدیره (مالک C-0910)', name: 'بابک روحانی', unit: 'C-0910' },
      { nn: 10, role: 'LOBBY', title: 'لابی‌من بلوک A (شیفت روز)', name: 'محمد فاضلی' },
      { nn: 11, role: 'LOBBY', title: 'لابی‌من بلوک B (شیفت روز)', name: 'سارا آریان' },
      { nn: 12, role: 'LOBBY', title: 'لابی‌من بلوک C (شیفت روز)', name: 'امیر اصفهانی' },
      { nn: 13, role: 'LOBBY', title: 'نگهبان شیفت شب (هر سه بلوک)', name: 'حسین دلاوری' },
      { nn: 14, role: 'STAFF', title: 'سرپرست خدمات و نظافت', name: 'علی نیک‌نام' },
      { nn: 15, role: 'STAFF', title: 'نظافتچی بلوک A و B', name: 'فاطمه کریمی' },
      { nn: 16, role: 'STAFF', title: 'باغبان و فضای سبز', name: 'کریم شریفی' },
      { nn: 17, role: 'STAFF', title: 'مسئول استخر و سونا', name: 'نیما رضایی' },
      { nn: 18, role: 'TECHNICIAN', title: 'تکنسین تأسیسات و موتورخانه', name: 'مهدی جعفری' },
      { nn: 19, role: 'TECHNICIAN', title: 'تکنسین برق و آسانسور', name: 'سامان طاهری' },
      { nn: 20, role: 'TECHNICIAN', title: 'تکنسین ساختمان (بنایی، کاشی، رنگ)', name: 'پویا قاسمی' },
    ],
    facilities: [
      { name: 'استخر سرپوشیده', kind: 'POOL', mode: 'SHARED', capacity: 20, slotMinutes: 90, advanceDays: 7, cancelHours: 6, weeklyCap: 3, maxGuests: 1, debtGate: true, checkIn: true, hours: [...week('07:00', '13:00', 'WOMEN', [0, 1, 2, 3, 4]), ...week('16:00', '23:00', 'MEN', [0, 1, 2, 3, 4]), ...week('09:00', '20:00', 'FAMILY', [5, 6])], rules: POOL_RULES },
      { name: 'سونا و جکوزی', kind: 'SAUNA', mode: 'SHARED', capacity: 8, slotMinutes: 45, advanceDays: 3, cancelHours: 2, debtGate: true, hours: [...week('08:00', '14:00', 'WOMEN', [0, 2, 4]), ...week('16:00', '23:00', 'MEN')] },
      { name: 'باشگاه بدنسازی', kind: 'GYM', mode: 'SHARED', capacity: 25, slotMinutes: 60, advanceDays: 3, cancelHours: 2, checkIn: true, hours: week('06:00', '24:00') },
      { name: 'سالن اجتماعات اصلی', kind: 'HALL', mode: 'EXCLUSIVE', capacity: 150, slotMinutes: 240, advanceDays: 60, cancelHours: 72, maxGuests: 149, feeToman: 5_000_000, depositToman: 25_000_000, needsApproval: true, debtGate: true, hours: week('10:00', '23:00'), rules: HALL_RULES },
      { name: 'سالن چندمنظورهٔ بلوک C', kind: 'HALL', mode: 'EXCLUSIVE', capacity: 50, slotMinutes: 180, advanceDays: 30, cancelHours: 24, maxGuests: 49, feeToman: 1_500_000, depositToman: 8_000_000, hours: week('09:00', '22:00'), rules: HALL_RULES },
      { name: 'باربیکیو و آلاچیق حیاط', kind: 'BBQ', mode: 'EXCLUSIVE', capacity: 20, slotMinutes: 180, advanceDays: 14, cancelHours: 24, maxGuests: 19, depositToman: 3_000_000, hours: week('16:00', '24:00', 'ALL', [3, 4, 5, 6]) },
      { name: 'روف‌گاردن بلوک A', kind: 'ROOF', mode: 'EXCLUSIVE', capacity: 30, slotMinutes: 180, advanceDays: 21, cancelHours: 24, maxGuests: 29, needsApproval: true, depositToman: 5_000_000, hours: week('17:00', '23:00') },
    ],
    parking: { guest: 20, levels: ['-1', '-2', '-3'] },
    lobby: true, contracts: true, renovation: true, keys: true,
    summary: 'مجتمع ۵۰۰ واحدی در سه بلوک (A و B هر کدام ۱۶۰ واحد، C ۱۸۰ واحد) با همهٔ امکانات: استخر با سانس بانوان/آقایان/خانوادگی، سونا و جکوزی، باشگاه، دو سالن اجتماعات، باربیکیو، روف‌گاردن، پارکینگ سه طبقه با ۲۰ جای مهمان، لابی در هر بلوک با نگهبان شب، کلید امانتی، دفتر شیفت، ۳ تکنسین و ۴ خدماتی.',
  },
];

// ---------------------------------------------------------------- roster (what the Excel is built from)

interface RosterRow { building: string; slug: string; plan: string; group: string; role: string; roleFa: string; title: string; name: string; phone: string; unit: string | null; block: string | null; access: string; tests: string; state: string }
const roster: RosterRow[] = [];
const buildingsOut: Record<string, unknown>[] = [];
const directory: Record<string, unknown>[] = [];

const ROLE_FA: Record<string, string> = { OWNER: 'مالک', TENANT: 'مستأجر', PROXY: 'وکیل/نمایندهٔ مالک', BOARD: 'هیئت مدیره', MANAGER: 'مدیر', ACCOUNTANT: 'حسابدار', STAFF: 'خدماتی/سرایدار', ADMIN: 'ادمین', LOBBY: 'لابی‌من/نگهبان', TECHNICIAN: 'تکنسین' };

// ---------------------------------------------------------------- one building

interface UnitRow { id: string; number: string; floor: number; areaM2: number; block: string | null; code5: string }

async function seedBuilding(s: Spec, adminId: string) {
  const exists = await prisma.building.findUnique({ where: { slug: s.slug } });
  if (exists) {
    console.log(`samples: ${s.slug} already exists, skipping`);
    return false;
  }
  const r = rng(s.digit * 7919);
  const building = await prisma.building.create({ data: { slug: s.slug, name: s.name, nameEn: s.nameEn, bankName: s.bank, ibanMasked: s.iban, orosiHourDay: 6 } });
  const B = building.id;
  await prisma.membership.create({ data: { userId: adminId, buildingId: B, role: 'ADMIN' } });

  // ---- units
  const units: UnitRow[] = [];
  s.blocks.forEach((bl, bi) => {
    for (let f = 1; f <= bl.floors; f++)
      for (let p = 1; p <= bl.perFloor; p++) {
        const n = `${String(f).padStart(2, '0')}${String(p).padStart(2, '0')}`;
        const area = f === bl.floors && bl.top && p === bl.perFloor ? bl.top : bl.areas[p - 1];
        units.push({ id: id(), number: bl.code ? `${bl.code}-${n}` : n, floor: f, areaM2: area, block: bl.code || null, code5: `${bl.code ? bi + 1 : 0}${n}` });
      }
  });
  await prisma.unit.createMany({ data: units.map((u) => ({ id: u.id, buildingId: B, number: u.number, floor: u.floor, areaM2: u.areaM2.toFixed(2), block: u.block })) });
  const U = new Map(units.map((u) => [u.number, u]));
  const unitOf = (n: string) => U.get(n)!;

  // ---- people
  const users: { id: string; phone: string; displayName: string }[] = [];
  const members: { userId: string; buildingId: string; unitId: string | null; role: Role }[] = [];
  const staffIds = new Map<number, string>();
  const ownerOf = new Map<string, string>(); // unitId → userId
  const tenantOf = new Map<string, string>();
  const proxyOf = new Map<string, string>();
  const nameOf = new Map<string, string>();
  const phoneOf = new Map<string, string>();
  const addUser = (phone: string, displayName: string) => {
    const uid = id();
    users.push({ id: uid, phone, displayName });
    nameOf.set(uid, displayName);
    phoneOf.set(uid, phone);
    return uid;
  };
  for (const st of s.staff) {
    const uid = addUser(`+98999${s.digit}0000${String(st.nn).padStart(2, '0')}`, st.name);
    staffIds.set(st.nn, uid);
    members.push({ userId: uid, buildingId: B, unitId: null, role: st.role });
    for (const x of st.extra ?? []) members.push({ userId: uid, buildingId: B, unitId: null, role: x });
    if (st.unit) {
      const u = unitOf(st.unit);
      ownerOf.set(u.id, uid);
      members.push({ userId: uid, buildingId: B, unitId: u.id, role: 'OWNER' });
    }
  }
  const proxyUnits = new Set<string>();
  units.forEach((u, i) => { if (i % Math.max(7, Math.floor(units.length / 4)) === 5) proxyUnits.add(u.id); });
  for (const u of units) {
    if (!ownerOf.has(u.id)) {
      const uid = addUser(`+98999${s.digit}1${u.code5}`, personName(r));
      ownerOf.set(u.id, uid);
      members.push({ userId: uid, buildingId: B, unitId: u.id, role: 'OWNER' });
    }
    const staffOwned = [...staffIds.values()].includes(ownerOf.get(u.id)!);
    if (!staffOwned && r() < s.tenantShare) {
      const uid = addUser(`+98999${s.digit}2${u.code5}`, personName(r));
      tenantOf.set(u.id, uid);
      members.push({ userId: uid, buildingId: B, unitId: u.id, role: 'TENANT' });
    }
    if (!staffOwned && proxyUnits.has(u.id)) {
      const uid = addUser(`+98999${s.digit}3${u.code5}`, personName(r));
      proxyOf.set(u.id, uid);
      members.push({ userId: uid, buildingId: B, unitId: u.id, role: 'PROXY' });
    }
  }
  // a few people sign in now and then (presence lights), most recently
  const seen = (i: number) => (i % 5 === 4 ? null : ago((i % 17) * 7 + 1));
  for (let i = 0; i < users.length; i += 2000) await prisma.user.createMany({ data: users.slice(i, i + 2000).map((u, k) => ({ ...u, lastSeenAt: seen(i + k) })) });
  for (let i = 0; i < members.length; i += 2000) await prisma.membership.createMany({ data: members.slice(i, i + 2000) });

  const S = (nn: number) => staffIds.get(nn)!;
  const byRole = (role: Role) => s.staff.filter((x) => x.role === role).map((x) => staffIds.get(x.nn)!);
  const manager = byRole('MANAGER')[0];
  const accountant = byRole('ACCOUNTANT')[0];
  const board = byRole('BOARD');
  const desk = byRole('LOBBY')[0] ?? byRole('STAFF')[0];
  const crew = byRole('STAFF');
  const techs = byRole('TECHNICIAN');
  const residentOf = (u: UnitRow) => tenantOf.get(u.id) ?? ownerOf.get(u.id)!;

  // ---- ledger: build every entry in memory (hash chain), then insert in bulk
  const allMonths: [number, number][] = [...s.months];
  const [ly, lm] = s.months[s.months.length - 1];
  const openMonth: [number, number] = lm === 12 ? [ly + 1, 1] : [ly, lm + 1];
  const periods = new Map<string, string>();
  for (const [y, m] of [...allMonths, openMonth]) {
    const p = await prisma.fiscalPeriod.create({ data: { buildingId: B, year: y, month: m, dueDay: 15 } });
    periods.set(`${y}-${m}`, p.id);
  }
  type L = { fund: Fund; account: string; unitId?: string | null; debitRial?: bigint; creditRial?: bigint };
  const entries: { id: string; periodId: string; seq: number; kind: EntryKind; memo: string; createdById: string; prevHash: string | null; hash: string; createdAt: Date; lines: ReturnType<typeof norm> }[] = [];
  const norm = (lines: L[]) => lines.map((x) => ({ fund: x.fund, account: x.account, unitId: x.unitId ?? null, debitRial: (x.debitRial ?? 0n).toString(), creditRial: (x.creditRial ?? 0n).toString() }));
  let prevHash: string | null = null;
  const post = (periodId: string, kind: EntryKind, memo: string, lines: L[], by: string, at: Date) => {
    const seq = entries.length + 1;
    const l = norm(lines);
    const hash = chainHash(prevHash, { buildingId: B, periodId, seq, kind, memo, lines: l, reversesId: null });
    const e = { id: id(), periodId, seq, kind, memo, createdById: by, prevHash, hash, createdAt: at, lines: l };
    entries.push(e);
    prevHash = hash;
    return e;
  };
  const [oy, om] = allMonths[0];
  const [op, rs, sp] = s.openingToman.map((x) => BigInt(x) * 10n);
  post(periods.get(`${oy}-${om}`)!, 'OPENING', `مانده‌ی آغاز · تحویل از مدیریت قبلی`, [
    { fund: 'OPERATING', account: 'bank', debitRial: op }, { fund: 'OPERATING', account: 'equity:opening', creditRial: op },
    { fund: 'RESERVE', account: 'bank', debitRial: rs }, { fund: 'RESERVE', account: 'equity:opening', creditRial: rs },
    ...(sp > 0n ? [{ fund: 'SPECIAL' as Fund, account: 'bank', debitRial: sp }, { fund: 'SPECIAL' as Fund, account: 'equity:opening', creditRial: sp }] : []),
  ], accountant, jDate(oy, om, 1, 9));

  const totalArea = units.reduce((a, u) => a + u.areaM2, 0);
  const weights = units.map((u) => BigInt(Math.round(u.areaM2 * 100)));
  const opShares = allocateByWeight(BigInt(Math.round(totalArea * s.rateToman)), weights).map((t) => t * 10n);
  const reserve = BigInt(s.reserveToman) * 10n;
  // payer profile per unit: 0 always pays on time, 1 pays late (next month), 2 chronic debtor
  const profile = units.map(() => { const x = r(); return x < s.payRate ? 0 : x < s.payRate + (1 - s.payRate) * 0.6 ? 1 : 2; });
  // small buildings still get a few of each kind, so every scenario has a unit to test with
  const atLeast = (kind: 1 | 2, n: number, from: number) => { for (let i = from; profile.filter((x) => x === kind).length < n && i < units.length; i += 5) if (profile[i] === 0 && ![...staffIds.values()].includes(ownerOf.get(units[i].id)!)) profile[i] = kind; };
  atLeast(2, Math.max(2, Math.round(units.length * 0.03)), 7);
  atLeast(1, Math.max(4, Math.round(units.length * 0.05)), 9);
  const payments: Prisma.PaymentCreateManyInput[] = [];
  const pay = (periodId: string, u: UnitRow, amount: bigint, at: Date, ref: string, by: string, source: 'STAFF' | 'RESIDENT' = 'STAFF') => {
    // oldest receivable first, operating then reserve (as ChargesService does for one statement)
    const share = (fund: Fund) => (fund === 'OPERATING' ? opShares[units.indexOf(u)] : reserve);
    const opPart = amount * share('OPERATING') / (share('OPERATING') + reserve);
    const rsPart = amount - opPart;
    const memo = `${source === 'RESIDENT' ? 'گزارش واریز ساکن' : 'واریز به حساب ساختمان'} · واحد ${u.number} · ${ref} · ${source === 'RESIDENT' ? 'تأیید حسابدار' : 'ثبت حسابدار'}`;
    const e = post(periodId, 'PAYMENT', memo, [
      { fund: 'OPERATING', account: 'bank', debitRial: opPart }, { fund: 'OPERATING', account: 'receivable', unitId: u.id, creditRial: opPart },
      ...(rsPart > 0n ? [{ fund: 'RESERVE' as Fund, account: 'bank', debitRial: rsPart }, { fund: 'RESERVE' as Fund, account: 'receivable', unitId: u.id, creditRial: rsPart }] : []),
    ], by, at);
    payments.push({ id: id(), buildingId: B, unitId: u.id, amountRial: amount.toString(), bankReference: ref, memo: source === 'RESIDENT' ? 'کارت‌به‌کارت' : 'واریز به حساب', status: 'POSTED', makerId: source === 'RESIDENT' ? residentOf(u) : by, checkerId: source === 'RESIDENT' ? accountant : null, entryId: e.id, createdAt: at, decidedAt: at, source, paidOn: at });
  };
  const expensesPosted: { title: string; vendor: string; category: string; fund: Fund; toman: number; band: 'A' | 'B' | 'C'; entryId: string; at: Date }[] = [];
  const expense = (periodId: string, title: string, vendor: string, category: string, toman: number, at: Date, fund: Fund = 'OPERATING') => {
    const amt = BigInt(toman) * 10n;
    const e = post(periodId, 'EXPENSE', `${title} · ${vendor}`, [{ fund, account: `expense:${category}`, debitRial: amt }, { fund, account: 'bank', creditRial: amt }], manager, at);
    expensesPosted.push({ title, vendor, category, fund, toman, band: toman <= 20_000_000 ? 'A' : toman <= 100_000_000 ? 'B' : 'C', entryId: e.id, at });
  };
  const scale = units.length / 80;
  const monthExpenses: [string, string, string, number][] = [
    ['حقوق سرایدار و خدمات', 'کارکنان ساختمان', 'payroll', 38_000_000],
    ['قبض برق مشاعات', 'توزیع برق', 'utilities', 21_000_000],
    ['قبض آب و فاضلاب مشاعات', 'آبفا', 'utilities', 9_500_000],
    ['قبض گاز موتورخانه', 'شرکت گاز', 'utilities', 14_000_000],
    ['سرویس ماهانهٔ آسانسورها', 'آسانسور ایمن‌رو', 'elevator', 12_000_000],
    ['مواد شوینده و بهداشتی', 'فروشگاه پاکیزه', 'cleaning', 4_200_000],
  ];
  allMonths.forEach(([y, m], mi) => {
    const pid = periods.get(`${y}-${m}`)!;
    units.forEach((u, i) => post(pid, 'CHARGE', `شارژ واحد ${u.number}`, [
      { fund: 'OPERATING', account: 'receivable', unitId: u.id, debitRial: opShares[i] }, { fund: 'OPERATING', account: 'charges', creditRial: opShares[i] },
      { fund: 'RESERVE', account: 'receivable', unitId: u.id, debitRial: reserve }, { fund: 'RESERVE', account: 'contributions', creditRial: reserve },
    ], manager, jDate(y, m, 2, 8 + (i % 3))));
    for (const [t, v, c, toman] of monthExpenses) expense(pid, t, v, c, Math.round((toman * Math.max(0.35, scale)) / 1000) * 1000, jDate(y, m, 10 + (mi % 3), 12));
    // payments: on-time payers pay this month; late payers pay the previous month's charge now
    units.forEach((u, i) => {
      const amt = opShares[i] + reserve;
      const ref = String(400000 + ((i * 7919 + m * 131) % 599999));
      if (profile[i] === 0) pay(pid, u, amt, jDate(y, m, 5 + (i % 20), 9 + (i % 10)), ref, accountant, i % 9 === 0 ? 'RESIDENT' : 'STAFF');
      else if (profile[i] === 1 && mi > 0) pay(pid, u, amt, jDate(y, m, 18 + (i % 10), 11), ref, accountant);
    });
  });
  // the open month: late payers settle the last closed month's charge; a few early birds
  const opid = periods.get(`${openMonth[0]}-${openMonth[1]}`)!;
  // late payers: a third already settled last month this month, a few reported a transfer that waits for the accountant, the rest still owe
  const lateUnits = units.filter((_, i) => profile[i] === 1);
  const lateSettled = new Set(lateUnits.filter((_, k) => k % 3 === 0).map((u) => u.id));
  const lateReported = lateUnits.filter((u) => !lateSettled.has(u.id)).slice(0, Math.max(2, Math.round(3 * scale)));
  units.forEach((u, i) => {
    const amt = opShares[i] + reserve;
    if (profile[i] === 1 && lateSettled.has(u.id)) pay(opid, u, amt, ago(24 * (2 + (i % 12))), String(700000 + i), accountant);
  });
  expense(opid, 'تعویض لامپ‌های راه‌پله با LED', 'الکتریکی روشنا', 'electrical', 6_800_000, ago(24 * 9));
  const bigToman = Math.round(40_000_000 * Math.max(1, scale) / 1_000_000) * 1_000_000;
  expense(opid, 'لایروبی و تعمیر چاه فاضلاب', 'تأسیسات آب‌راه', 'plumbing', bigToman, ago(24 * 6));

  // insert entries and lines (lines of one entry always in the same statement: the balance check is per entry)
  for (let i = 0; i < entries.length; i += 400) {
    const chunk = entries.slice(i, i + 400);
    await prisma.journalEntry.createMany({ data: chunk.map(({ lines: _l, ...e }) => ({ ...e, buildingId: B })) });
    await prisma.journalLine.createMany({ data: chunk.flatMap((e) => e.lines.map((l) => ({ id: id(), entryId: e.id, ...l }))) });
  }
  for (let i = 0; i < payments.length; i += 1000) await prisma.payment.createMany({ data: payments.slice(i, i + 1000) });
  // receipts on a few resident reports so the image preview has something to show
  const withReceipt = payments.filter((p) => p.source === 'RESIDENT').slice(0, 3);
  for (const p of withReceipt) await prisma.payment.update({ where: { id: p.id! }, data: { receiptMime: 'image/jpeg', receipt: new Uint8Array(RECEIPT_JPG), receiptSha256: sha256(RECEIPT_JPG.toString('base64')) } });
  // evidence with the real file behind it (its SHA-256 is the declared fingerprint)
  const attach = async (expenseId: string, papers: [('INVOICE' | 'QUOTE' | 'PHOTO' | 'MINUTES'), string][], at: Date) => {
    for (const [kind, name] of papers) {
      const f = seedFile(name);
      const v = await prisma.evidence.create({ data: { expenseId, kind, fileKey: `seed/${name}`, sha256: f.sha256, createdAt: at } });
      await prisma.evidenceFile.create({ data: { evidenceId: v.id, mime: f.mime, bytes: new Uint8Array(f.bytes), size: f.bytes.length, uploadedById: manager, createdAt: at } });
    }
  };
  // posted expenses with their approvals and evidence files
  for (const x of expensesPosted) {
    const ex = await prisma.expense.create({ data: { buildingId: B, title: x.title, vendor: x.vendor, category: x.category, fund: x.fund, amountRial: T(x.toman), band: x.band, status: 'POSTED', makerId: manager, entryId: x.entryId, createdAt: new Date(x.at.getTime() - 2 * DAY),
      } });
    const papers: ['INVOICE' | 'QUOTE', string][] = [['INVOICE', x.category === 'elevator' ? 'lift-aban-invoice.jpg' : x.category === 'cleaning' ? 'cleaning-aban-invoice.pdf' : x.category === 'plumbing' ? 'pump-invoice.pdf' : 'lobby-paint-invoice.jpg'], ...(x.band !== 'A' ? [['QUOTE', 'quote-azmoon.jpg'] as ['QUOTE', string]] : []), ...(x.band === 'C' ? [['QUOTE', 'quote-nemooneh.pdf'] as ['QUOTE', string]] : [])];
    await attach(ex.id, papers, x.at);
    const approvers = x.band === 'C' ? board.slice(0, 2) : [board[0]];
    for (const a of approvers) await prisma.approval.create({ data: { expenseId: ex.id, approverId: a, decision: 'APPROVED', createdAt: new Date(x.at.getTime() - DAY) } });
  }

  // close the months: statements from the CHARGE entries, period hash, publish at Orosi Hour
  for (const [y, m] of allMonths) {
    const pid = periods.get(`${y}-${m}`)!;
    const pe = entries.filter((e) => e.periodId === pid);
    const hash = sha256(pe.map((e) => e.hash).join('|'));
    const dueDate = statementDueDate(y, m, 15);
    const sts = units.map((u, i) => {
      const lines = [
        { label: 'سهم هزینه‌های جاری', basis: `بر اساس متراژ ${u.areaM2.toFixed(2)} م²`, amountRial: opShares[i].toString(), fund: 'OPERATING' },
        { label: 'سهم صندوق ذخیره', basis: 'طبق مصوبه‌ی مجمع', amountRial: reserve.toString(), fund: 'RESERVE' },
      ];
      const total = opShares[i] + reserve;
      return { id: id(), buildingId: B, periodId: pid, unitId: u.id, amountRial: total.toString(), dueDate, lines, hash: chainHash(hash, { periodId: pid, unitId: u.id, total: total.toString(), lines }), issuedAt: jDate(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 3, 9) };
    });
    for (let i = 0; i < sts.length; i += 1000) await prisma.statement.createMany({ data: sts.slice(i, i + 1000) });
    await prisma.fiscalPeriod.update({ where: { id: pid }, data: { status: 'CLOSED', closedAt: jDate(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 3, 9), closedById: accountant, hash, publishedAt: jDate(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 6, 9) } });
  }
  for (let i = 0; i < units.length; i += 200) await refreshUnitStatements(prisma as unknown as Prisma.TransactionClient, units.slice(i, i + 200).map((u) => u.id));

  // ---- pending money work for the accountant and the board
  const debtors = units.filter((_, i) => profile[i] === 2);
  const pendingPays: Prisma.PaymentCreateManyInput[] = [];
  lateReported.forEach((u, k) => {
    const amt = opShares[units.indexOf(u)] + reserve;
    pendingPays.push({ buildingId: B, unitId: u.id, amountRial: amt.toString(), bankReference: `6037-99${String(1000 + k * 37).slice(-4)}`, memo: 'کارت‌به‌کارت از بانک ملی', status: 'PENDING', makerId: residentOf(u), source: 'RESIDENT', paidOn: ago(20 + k * 6), createdAt: ago(18 + k * 6), receiptMime: 'image/jpeg', receipt: new Uint8Array(RECEIPT_JPG), receiptSha256: sha256(RECEIPT_JPG.toString('base64')) });
  });
  debtors.slice(0, 2).forEach((u, k) => {
    const amt = (opShares[units.indexOf(u)] + reserve) * 2n;
    pendingPays.push({ buildingId: B, unitId: u.id, amountRial: amt.toString(), bankReference: `POS-${88100 + k}`, memo: 'پرداخت نقدی دو ماه به مدیر (کارتخوان دفتر)', status: 'PENDING', makerId: manager, source: 'STAFF', createdAt: ago(5 + k) });
  });
  if (debtors[2]) pendingPays.push({ buildingId: B, unitId: debtors[2].id, amountRial: T(1_000_000), bankReference: '1111', memo: 'کارت‌به‌کارت', status: 'REJECTED', reason: 'مبلغ و شمارهٔ پیگیری با صورت‌حساب بانک نمی‌خواند؛ لطفاً رسید را دوباره بفرستید', makerId: residentOf(debtors[2]), checkerId: accountant, source: 'RESIDENT', createdAt: ago(60), decidedAt: ago(40) });
  for (const p of pendingPays) await prisma.payment.create({ data: p });

  const pendA = await prisma.expense.create({ data: { buildingId: B, title: 'خرید سطل‌های تفکیک زباله', vendor: 'فروشگاه سبزینه', category: 'cleaning', amountRial: T(9_800_000), band: 'A', makerId: manager } });
  await attach(pendA.id, [['INVOICE', 'cleaning-aban-invoice.pdf']], ago(30));
  const pendB = await prisma.expense.create({ data: { buildingId: B, title: 'تعمیر درِ اتوماتیک پارکینگ', vendor: 'درب‌های برقی پارس', category: 'maintenance', amountRial: T(68_000_000), band: 'B', makerId: manager, } });
  await attach(pendB.id, [['INVOICE', 'lift-aban-invoice.jpg'], ['QUOTE', 'quote-azmoon.jpg']], ago(20));
  const cToman = s.plan === 'EMARAT' ? 1_450_000_000 : s.plan === 'TALAR' ? 420_000_000 : 185_000_000;
  const pendC = await prisma.expense.create({ data: { buildingId: B, title: s.plan === 'EMARAT' ? 'نوسازی موتورخانه و تعویض دو دیگ' : 'تعویض پمپ‌های آب‌رسانی', vendor: 'تأسیسات نوین گرما', category: 'maintenance', fund: 'RESERVE', amountRial: T(cToman), band: 'C', makerId: manager, } });
  await attach(pendC.id, [['INVOICE', 'pump-invoice.pdf'], ['QUOTE', 'quote-nemooneh.pdf'], ['QUOTE', 'quote-azmoon.jpg'], ['PHOTO', 'pump-1.jpg'], ['PHOTO', 'pump-2.jpg']], ago(10));
  await prisma.approval.create({ data: { expenseId: pendC.id, approverId: board[0], decision: 'APPROVED' } });
  const rej = await prisma.expense.create({ data: { buildingId: B, title: 'خرید مبلمان لابی', vendor: 'مبل آرا', category: 'other', amountRial: T(55_000_000), band: 'B', status: 'REJECTED', makerId: manager, createdAt: ago(24 * 12), } });
  await attach(rej.id, [['INVOICE', 'lobby-paint-invoice.jpg'], ['QUOTE', 'quote-azmoon.jpg']], ago(24 * 12));
  await prisma.approval.create({ data: { expenseId: rej.id, approverId: board[1] ?? board[0], decision: 'REJECTED', reason: 'اولویت امسال تعمیرات موتورخانه است؛ خرید مبلمان به سال بعد موکول شود.', createdAt: ago(24 * 11) } });

  // ---- notifications helpers
  const notes: Prisma.NotificationCreateManyInput[] = [];
  const note = (userId: string, n: { kind: string; title: string; body?: string; link?: string; urgent?: boolean; refType?: string; refId?: string; minsAgo: number; read?: boolean }) =>
    notes.push({ buildingId: B, userId, kind: n.kind, title: n.title, body: n.body ?? null, link: n.link ?? null, urgent: !!n.urgent, refType: n.refType ?? null, refId: n.refId ?? null, createdAt: new Date(now - n.minsAgo * 60_000), readAt: n.read ? new Date(now - n.minsAgo * 60_000 + 60_000) : null });
  const residents = units.flatMap((u) => [ownerOf.get(u.id)!, tenantOf.get(u.id), proxyOf.get(u.id)].filter(Boolean) as string[]);
  const lastLabel = `${['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'][lm - 1]} ${fa(ly)}`;
  const lastPid = periods.get(`${ly}-${lm}`)!;
  for (const [i, uid] of [...new Set([...residents, ...board, manager, accountant])].entries())
    note(uid, { kind: 'report', title: `گزارش ماهانهٔ ${lastLabel} منتشر شد`, body: 'ورودی‌ها، هزینه‌ها و موجودی صندوق‌ها با سند.', link: '/building', refType: 'period', refId: lastPid, minsAgo: 60 * 24 * 16, read: i % 3 !== 0 });
  note(accountant, { kind: 'payment', title: `${fa(pendingPays.filter((p) => p.status === 'PENDING').length)} واریز منتظر تأیید شماست`, body: 'گزارش‌های ساکنان و پرداخت‌های ثبت‌شده به دست مدیر', link: '/console/payments', minsAgo: 30 });
  for (const b of board) note(b, { kind: 'expense', title: `هزینهٔ «${pendC.title}» منتظر امضای شماست`, body: `${fa((cToman).toLocaleString('en'))} تومان · بند C · یک امضا از دو امضا`, link: '/console/expenses', refType: 'expense', refId: pendC.id, urgent: true, minsAgo: 60 * 5 });
  note(manager, { kind: 'expense', title: 'هزینهٔ «خرید مبلمان لابی» رد شد', body: 'اولویت امسال تعمیرات موتورخانه است', link: '/console/expenses', refType: 'expense', refId: rej.id, minsAgo: 60 * 24 * 11, read: true });

  // ---- care desk: requests in every state, photos, plans
  let reqNo = 1000;
  const sla = { URGENT: 4, HIGH: 24, NORMAL: 72, LOW: 168 } as const;
  const req = async (d: { kind: 'REPAIR' | 'CLEANING' | 'OTHER'; category: string; unit?: UnitRow; location?: string; title: string; body?: string; priority: keyof typeof sla; hoursAgo: number; by: string; photo?: Buffer },
    steps: { kind: string; status?: 'REVIEWING' | 'ASSIGNED' | 'DONE' | 'CLOSED' | 'CANCELED'; note?: string; by?: string; hoursAgo: number; internal?: boolean }[] = [], extra: Record<string, unknown> = {}) => {
    reqNo += 1;
    const created = ago(d.hoursAgo);
    const last = [...steps].reverse().find((x) => x.status)?.status ?? 'RECEIVED';
    const q = await prisma.serviceRequest.create({ data: { buildingId: B, number: reqNo, kind: d.kind, category: d.category, scope: d.unit ? 'UNIT' : 'COMMON', unitId: d.unit?.id ?? null, location: d.location ?? null, title: d.title, body: d.body ?? null, priority: d.priority, status: last, dueAt: new Date(created.getTime() + sla[d.priority] * H), requesterId: d.by, createdAt: created, ...extra } });
    await prisma.requestEvent.create({ data: { requestId: q.id, actorId: d.by, kind: 'created', status: 'RECEIVED', createdAt: created } });
    for (const st of steps) await prisma.requestEvent.create({ data: { requestId: q.id, actorId: st.by ?? manager, kind: st.kind, status: st.status ?? null, note: st.note ?? null, internal: !!st.internal, createdAt: ago(st.hoursAgo) } });
    if (d.photo) await prisma.requestPhoto.create({ data: { requestId: q.id, mime: 'image/jpeg', bytes: new Uint8Array(d.photo), sha256: sha256(d.photo.toString('base64') + q.id), uploadedById: d.by, createdAt: created } });
    return q;
  };
  const pick = (k: number) => units[Math.floor((k * 7.3) % units.length)];
  const tech = techs[0] ?? crew[0];
  const cleaner = crew[crew.length > 1 ? 1 : 0] ?? crew[0];
  const u1 = pick(3), u2 = pick(11), u3 = pick(19), u4 = pick(27), u5 = pick(35);
  const r1 = await req({ kind: 'REPAIR', category: 'plumbing', unit: u1, title: 'نشت آب از لولهٔ زیر سینک', body: 'از دیشب آب زیر کابینت جمع می‌شود و کف خیس است.', priority: 'HIGH', hoursAgo: 26, by: residentOf(u1), photo: LEAK_JPG },
    [{ kind: 'status', status: 'REVIEWING', hoursAgo: 25 }, { kind: 'assign', status: 'ASSIGNED', note: `${nameOf.get(tech)} · فردا ساعت ۱۰`, hoursAgo: 24 }], { assigneeId: tech, entryAllowed: true, visitWindow: 'صبح‌ها تا ساعت ۱۲' });
  const r2 = await req({ kind: 'REPAIR', category: 'elevator', location: s.blocks.length > 1 ? `آسانسور بلوک ${s.blocks[0].code}` : 'آسانسور', title: 'دکمهٔ طبقهٔ ۴ آسانسور کار نمی‌کند و درب دیر بسته می‌شود', priority: 'URGENT', hoursAgo: 3, by: residentOf(u2), photo: PANEL_JPG },
    [{ kind: 'status', status: 'REVIEWING', hoursAgo: 2.5 }, { kind: 'note', note: 'با شرکت آسانسور تماس گرفته شد، تا ۲ ساعت دیگر می‌رسند.', hoursAgo: 2, internal: true }], { contractor: 'آسانسور ایمن‌رو', contractorPhone: '02188776655' });
  const r3 = await req({ kind: 'CLEANING', category: 'common', location: 'راه‌پلهٔ طبقات ۳ تا ۶', title: 'راه‌پله بعد از اسباب‌کشی کثیف شده', priority: 'NORMAL', hoursAgo: 30, by: residentOf(u3) },
    [{ kind: 'assign', status: 'ASSIGNED', note: nameOf.get(cleaner), hoursAgo: 29 }, { kind: 'status', status: 'DONE', note: 'شسته و ضدعفونی شد', by: cleaner, hoursAgo: 8 }], { assigneeId: cleaner, doneAt: ago(8) });
  await req({ kind: 'REPAIR', category: 'electrical', location: 'لابی', title: 'دو چراغ سقفی لابی سوخته', priority: 'LOW', hoursAgo: 140, by: residentOf(u4) },
    [{ kind: 'assign', status: 'ASSIGNED', note: nameOf.get(techs[1] ?? tech), hoursAgo: 130 }, { kind: 'status', status: 'DONE', by: techs[1] ?? tech, hoursAgo: 110 }, { kind: 'rate', status: 'CLOSED', note: '5/5 · عالی و سریع', by: residentOf(u4), hoursAgo: 100 }],
    { assigneeId: techs[1] ?? tech, doneAt: ago(110), closedAt: ago(100), rating: 5, feedback: 'عالی و سریع' });
  await req({ kind: 'OTHER', category: 'noise', location: 'حیاط', title: 'سروصدای مهمانی همسایه بعد از نیمه‌شب', priority: 'NORMAL', hoursAgo: 14, by: residentOf(u5) });
  await req({ kind: 'REPAIR', category: 'hvac', unit: u5, title: 'رادیاتور اتاق خواب گرم نمی‌شود', priority: 'NORMAL', hoursAgo: 90, by: residentOf(u5) },
    [{ kind: 'status', status: 'REVIEWING', hoursAgo: 88 }], {});
  await req({ kind: 'REPAIR', category: 'plumbing', location: 'پشت‌بام', title: 'چکهٔ آب از سقف طبقهٔ آخر بعد از باران', priority: 'HIGH', hoursAgo: 200, by: residentOf(pick(50)) },
    [{ kind: 'assign', status: 'ASSIGNED', hoursAgo: 190, note: 'ایزوگام‌کار' }, { kind: 'status', status: 'DONE', hoursAgo: 150, by: tech }, { kind: 'reopen', status: 'ASSIGNED', note: 'باز هم چکه می‌کند', by: residentOf(pick(50)), hoursAgo: 60 }],
    { assigneeId: tech, reopenCount: 1, contractor: 'ایزوگام البرز' });
  await prisma.requestFollower.create({ data: { requestId: r2.id, userId: residentOf(u3), unitId: u3.id } });
  await prisma.maintenancePlan.createMany({ data: [
    { buildingId: B, title: 'نظافت هفتگی لابی و آسانسورها', kind: 'CLEANING', category: 'common', location: 'لابی', everyDays: 7, nextDueAt: ahead(48), assigneeId: cleaner, createdById: manager },
    { buildingId: B, title: 'سرویس ماهانهٔ آسانسورها', kind: 'REPAIR', category: 'elevator', location: 'آسانسورها', everyDays: 30, nextDueAt: ahead(24 * 11), contractor: 'آسانسور ایمن‌رو', createdById: manager },
    { buildingId: B, title: 'بازدید فصلی موتورخانه و فشار مخزن', kind: 'REPAIR', category: 'hvac', location: 'موتورخانه', everyDays: 90, nextDueAt: ahead(24 * 20), assigneeId: tech, createdById: manager },
  ] });
  note(tech, { kind: 'job', title: `کار تازه برای شما: ${r1.title}`, body: `#${r1.number} · واحد ${u1.number} · اجازهٔ ورود دارد`, link: `/requests/${r1.id}`, refType: 'request', refId: r1.id, minsAgo: 24 * 60 });
  note(manager, { kind: 'request', title: `فوری: ${r2.title}`, body: `#${r2.number}`, link: `/requests/${r2.id}`, refType: 'request', refId: r2.id, urgent: true, minsAgo: 180 });
  note(residentOf(u3), { kind: 'request', title: `کار انجام شد: ${r3.title}`, body: 'اگر راضی هستید، درخواست را ببندید و امتیاز بدهید.', link: `/requests/${r3.id}`, refType: 'request', refId: r3.id, minsAgo: 8 * 60 });

  // ---- notices
  const audBlock = s.blocks.length > 1 ? s.blocks[0].code : null;
  const nt = await prisma.notice.create({ data: { buildingId: B, authorId: manager, title: audBlock ? `قطعی آب بلوک ${audBlock}، فردا ۹ تا ۱۲` : 'قطعی آب، فردا ۹ تا ۱۲', body: 'برای تعویض شیر اصلی، آب فردا از ساعت ۹ تا ۱۲ قطع است. لطفاً آب مورد نیاز را ذخیره کنید.', audience: audBlock ? { blocks: [audBlock] } : { all: true }, recipients: 0, createdAt: ago(6) } });
  const ntUsers = units.filter((u) => !audBlock || u.block === audBlock).flatMap((u) => [ownerOf.get(u.id)!, tenantOf.get(u.id)].filter(Boolean) as string[]);
  ntUsers.forEach((uid, i) => note(uid, { kind: 'notice', title: nt.title, body: nt.body!, link: '/inbox', refType: 'notice', refId: nt.id, minsAgo: 360, read: i % 3 !== 0 }));
  await prisma.notice.update({ where: { id: nt.id }, data: { recipients: ntUsers.length } });
  await prisma.notice.create({ data: { buildingId: B, authorId: manager, title: 'زمان مجمع عمومی سالانه', body: 'مجمع عمومی سالانه پنجشنبه ساعت ۱۸ برگزار می‌شود. حضور مالکان یا وکلای آن‌ها الزامی است.', audience: { all: true }, recipients: residents.length, createdAt: ago(24 * 4) } });

  // ---- polls
  const ownersList = units.map((u) => ({ unitId: u.id, userId: ownerOf.get(u.id)! }));
  const poll1 = await prisma.poll.create({ data: { buildingId: B, number: 1, title: s.plan === 'PANJEREH' ? 'نصب پنل خورشیدی روی پشت‌بام' : 'تعویض درِ پارکینگ با درِ برقی ریموت‌دار', body: 'دو پیش‌فاکتور گرفته شده و هزینه از صندوق ذخیره برداشته می‌شود؛ شارژ ماهانه تغییر نمی‌کند.', options: ['موافقم', 'مخالفم', 'ممتنع'], voters: 'OWNERS', weight: 'AREA', audience: { all: true }, quorumPct: 50, closesAt: ahead(24 * 4), createdById: manager, createdAt: ago(48) } });
  const voteN = Math.round(ownersList.length * 0.38);
  await prisma.pollVote.createMany({ data: ownersList.slice(0, voteN).filter((o) => o.userId !== board[0]).map((o, i) => ({ pollId: poll1.id, unitId: o.unitId, voterId: o.userId, choice: i % 5 === 3 ? 1 : i % 11 === 0 ? 2 : 0, createdAt: ago(40 - (i % 30)) })) });
  const poll2 = await prisma.poll.create({ data: { buildingId: B, number: 2, title: audBlock ? `ساعت آرامش بلوک ${audBlock} از ۲۲ به ۲۳ برود؟` : 'ساعت آرامش از ۲۲ به ۲۳ برود؟', options: ['بله، ساعت ۲۳', 'نه، همان ۲۲', 'فرقی نمی‌کند'], voters: 'RESIDENTS', weight: 'UNIT', audience: audBlock ? { blocks: [audBlock] } : { all: true }, closesAt: ago(24 * 3), closedAt: ago(24 * 3), liveResults: true, createdById: board[0], createdAt: ago(24 * 10) } });
  await prisma.pollVote.createMany({ data: units.filter((u) => !audBlock || u.block === audBlock).filter((_, i) => i % 3 !== 2).map((u, i) => ({ pollId: poll2.id, unitId: u.id, voterId: residentOf(u), choice: [0, 1, 0, 2][i % 4], createdAt: ago(24 * 5) })) });
  residents.slice(0, 400).forEach((uid, i) => note(uid, { kind: 'poll', title: `رأی‌گیری: ${poll1.title}`, body: 'تا چهار روز دیگر فرصت رأی دادن دارید.', link: `/polls/${poll1.id}`, refType: 'poll', refId: poll1.id, minsAgo: 48 * 60, read: i % 2 === 0 }));

  // ---- a no-debt certificate for a paid-up owner
  const clean = units.find((_, i) => profile[i] === 0 && !tenantOf.has(units[i].id))!;
  const cl = await prisma.clearance.create({ data: { buildingId: B, unitId: clean.id, number: 1, code: `D${s.digit}K7M2Q9`, balanceRial: '0', ledgerHash: prevHash, purpose: 'برای دفترخانه، فروش واحد', issuedToId: ownerOf.get(clean.id)!, issuedAt: ago(24 * 3), validUntil: ahead(24 * 27) } });
  note(manager, { kind: 'clearance', title: `گواهی عدم بدهی واحد ${clean.number} صادر شد`, body: cl.purpose!, link: `/c/${cl.code}`, refType: 'clearance', refId: cl.id, minsAgo: 3 * 24 * 60, read: true });

  // ---- facilities and bookings
  const facilityIds: string[] = [];
  for (const f of s.facilities) {
    const fac = await prisma.facility.create({ data: { buildingId: B, name: f.name, kind: f.kind, mode: f.mode, capacity: f.capacity, slotMinutes: f.slotMinutes, advanceDays: f.advanceDays ?? 7, cancelHours: f.cancelHours ?? 12, weeklyCap: f.weeklyCap ?? 0, maxGuests: f.maxGuests ?? 0, feeRial: T(f.feeToman ?? 0), depositRial: T(f.depositToman ?? 0), needsApproval: !!f.needsApproval, debtGate: !!f.debtGate, checkIn: !!f.checkIn, hours: f.hours, rules: f.rules ?? null } });
    facilityIds.push(fac.id);
    const bookings: Prisma.BookingCreateManyInput[] = [];
    const resUnits = units.filter((_, i) => profile[i] !== 2);
    const slotAt = (d: number, k: number) => {
      const wd = weekday(d);
      const open = f.hours.filter((h) => h.day === wd);
      if (!open.length) return null;
      const h = open[k % open.length];
      const [fh] = h.from.split(':').map(Number);
      const [th] = h.to.split(':').map(Number);
      const span = Math.max(1, Math.floor(((th === 0 ? 24 : th) - fh) * 60 / f.slotMinutes));
      const slot = k % span;
      const start = tAt(d, fh, 0).getTime() + slot * f.slotMinutes * 60_000;
      return { start: new Date(start), audience: h.audience };
    };
    if (f.mode === 'SHARED') {
      const perDay = Math.min(f.capacity, Math.max(3, Math.round(4 * Math.sqrt(scale))));
      for (let d = -30; d <= 5; d++) for (let k = 0; k < perDay; k++) {
        const at = slotAt(d, k);
        if (!at) continue;
        const u = resUnits[(d * 13 + k * 7 + 1000) % resUnits.length];
        const status = d < 0 ? ((d + k) % 9 === 0 ? 'NO_SHOW' : 'ATTENDED') : 'CONFIRMED';
        bookings.push({ id: id(), buildingId: B, facilityId: fac.id, unitId: u.id, userId: residentOf(u), startAt: at.start, endAt: new Date(at.start.getTime() + f.slotMinutes * 60_000), status, rulesVersion: 1, people: 1 + (k % 2), audience: at.audience, checkedInAt: status === 'ATTENDED' && f.checkIn ? at.start : null, createdAt: new Date(at.start.getTime() - 2 * DAY) });
      }
    } else {
      const plan: [number, 'ATTENDED' | 'CONFIRMED' | 'PENDING' | 'REJECTED' | 'CANCELED' | 'WAITLIST', string?][] = [[-20, 'ATTENDED'], [-9, 'ATTENDED'], [-3, 'ATTENDED'], [4, 'CONFIRMED', 'جشن تولد'], [9, f.needsApproval ? 'PENDING' : 'CONFIRMED', 'مراسم نامزدی'], [12, f.needsApproval ? 'PENDING' : 'CONFIRMED', 'دورهمی خانوادگی'], [15, 'CANCELED'], [6, 'REJECTED', 'جلسهٔ کاری']];
      plan.forEach(([d, status, why], k) => {
        let at = slotAt(d, 0);
        for (let x = 1; !at && x < 7; x++) at = slotAt(d + x, 0);
        if (!at) return;
        const u = resUnits[(k * 17 + d + 500) % resUnits.length];
        bookings.push({ id: id(), buildingId: B, facilityId: fac.id, unitId: u.id, userId: residentOf(u), startAt: at.start, endAt: new Date(at.start.getTime() + f.slotMinutes * 60_000), status, rulesVersion: 1, people: Math.min(f.capacity, 10 + k * 4), feeRial: T(f.feeToman ?? 0), depositRial: T(f.depositToman ?? 0), note: why ?? null, reason: status === 'REJECTED' ? 'در این تاریخ سالن برای مجمع عمومی رزرو شده است' : null, decidedById: status === 'REJECTED' || (status === 'CONFIRMED' && f.needsApproval) ? manager : null, inspection: status === 'ATTENDED' && f.depositToman ? 'OK' : null, createdAt: new Date(at.start.getTime() - 10 * DAY) });
      });
    }
    for (let i = 0; i < bookings.length; i += 1000) await prisma.booking.createMany({ data: bookings.slice(i, i + 1000) });
    await prisma.bookingEvent.createMany({ data: bookings.map((b) => ({ bookingId: b.id!, actorId: b.userId, kind: 'created', status: b.status, createdAt: b.createdAt as Date })) });
    const pending = bookings.find((b) => b.status === 'PENDING');
    if (pending) note(manager, { kind: 'booking', title: `درخواست رزرو «${f.name}» منتظر تأیید شماست`, body: pending.note ?? undefined, link: '/booking', refType: 'booking', refId: pending.id!, minsAgo: 90 });
  }
  if (facilityIds[0] && s.facilities[0].kind !== 'HALL') await prisma.facilityClosure.create({ data: { facilityId: facilityIds[0], startAt: tAt(3, 0), endAt: tAt(4, 0), reason: 'سرویس و تعویض آب', createdById: manager } });

  // ---- parking
  if (s.parking) {
    const spots: Prisma.ParkingSpotCreateManyInput[] = [];
    const lv = s.parking.levels;
    units.forEach((u, i) => {
      spots.push({ buildingId: B, code: `P-${i + 1}`, level: lv[Math.floor((i / units.length) * lv.length)], kind: 'UNIT', unitId: u.id });
      if (u.areaM2 >= 170) spots.push({ buildingId: B, code: `P-${i + 1}B`, level: lv[Math.floor((i / units.length) * lv.length)], kind: 'UNIT', unitId: u.id, note: 'جای دوم (واحد بزرگ)' });
    });
    for (let g = 1; g <= s.parking.guest; g++) spots.push({ buildingId: B, code: `G-${g}`, level: lv[0], kind: 'GUEST', note: g === 1 ? 'نزدیک آسانسور، برای سالمندان' : null });
    await prisma.parkingSpot.createMany({ data: spots });
    const vehicles: Prisma.VehicleCreateManyInput[] = [];
    const plates = new Set<string>();
    units.forEach((u) => {
      if (r() < 0.7) {
        let p = plate(r);
        while (plates.has(p)) p = plate(r);
        plates.add(p);
        vehicles.push({ buildingId: B, unitId: u.id, plate: p, label: CARS[Math.floor(r() * CARS.length)], createdById: residentOf(u) });
      }
    });
    await prisma.vehicle.createMany({ data: vehicles });
    const guest = await prisma.parkingSpot.findMany({ where: { buildingId: B, kind: 'GUEST' }, orderBy: { code: 'asc' } });
    const hourT = (plusDays: number, h: number) => tAt(plusDays, h);
    await prisma.parkingHold.createMany({ data: [
      { buildingId: B, spotId: guest[0].id, unitId: u1.id, guestName: 'خانم رضایی', plate: '33ج111-44', startsAt: hourT(0, 17), endsAt: hourT(0, 21), createdById: residentOf(u1) },
      { buildingId: B, spotId: guest[1].id, unitId: u2.id, guestName: 'تعمیرکار کولر', startsAt: hourT(0, 10), endsAt: hourT(0, 13), createdById: manager },
      { buildingId: B, spotId: guest[0].id, unitId: u3.id, guestName: 'پدر و مادر', plate: '44د222-10', startsAt: hourT(1, 19), endsAt: hourT(1, 23), createdById: residentOf(u3) },
    ] });
    const blocked = vehicles[3];
    if (blocked) {
      const al = await prisma.parkingAlert.create({ data: { buildingId: B, plate: blocked.plate, note: 'جلوی جای من پارک شده و نمی‌توانم بیرون بروم', reporterId: residentOf(u4), unitId: blocked.unitId, createdAt: ago(0.1) } });
      note(residentOf(units.find((u) => u.id === blocked.unitId)!), { kind: 'parking', title: `خودروی شما (${blocked.plate}) راه یک خودرو را بسته است`, body: al.note!, link: `/parking#alert-${al.id}`, refType: 'alert', refId: al.id, urgent: true, minsAgo: 6 });
    }
  }

  // ---- front desk (lobby, or the caretaker in a small building)
  if (s.lobby) {
    const deskFor = (u: UnitRow) => (s.plan === 'EMARAT' ? S(10 + ['A', 'B', 'C'].indexOf(u.block ?? 'A')) : desk);
    const carriers: [string, string, string, boolean][] = [['دیجی‌کالا', 'کارتن متوسط', 'A3', false], ['پیک رستوران', 'غذا', 'یخچال', true], ['پست', 'پاکت نامه', 'B1', false], ['تیپاکس', 'کارتن بزرگ', 'کف انبار', false], ['اسنپ‌باکس', 'بستهٔ کوچک', 'A1', false], ['دیجی‌کالا', 'کارتن کوچک', 'A2', false], ['اسنپ‌فود', 'نوشیدنی و کیک', 'یخچال', true]];
    const nPk = Math.max(6, Math.round(12 * Math.sqrt(scale)));
    for (let i = 1; i <= nPk + 8; i++) {
      const u = pick(i * 3 + 1);
      const [carrier, description, shelf, perishable] = carriers[i % carriers.length];
      const picked = i > nPk;
      const code = String(1000 + ((i * 7919 + s.digit) % 9000));
      const pk = await prisma.package.create({ data: { buildingId: B, unitId: u.id, number: 100 + i, code, carrier, description, shelf, perishable, receivedById: deskFor(u), createdAt: ago(picked ? 30 + i : 0.3 + i * 1.7), remindedAt: !picked && i % 4 === 0 ? ago(2) : null, ...(picked ? { status: 'PICKED_UP' as const, pickedUpAt: ago(26 + i), pickedUpBy: nameOf.get(residentOf(u)), handedById: deskFor(u) } : {}) } });
      if (!picked) note(residentOf(u), { kind: 'package', title: perishable ? 'مرسولهٔ فاسدشدنی برایتان رسید' : 'مرسولهٔ شما در لابی است', body: `${carrier} · ${description} · کد تحویل: ${fa(code)} · قفسهٔ ${shelf}`, link: '/concierge', refType: 'package', refId: pk.id, urgent: perishable, minsAgo: Math.round((0.3 + i * 1.7) * 60) });
    }
    const vu = [pick(5), pick(9), pick(14), pick(21), pick(33)];
    await prisma.visit.createMany({ data: [
      { buildingId: B, unitId: vu[0].id, name: 'آقای کریمی', kind: 'GUEST', status: 'ASKING', createdById: deskFor(vu[0]), askedAt: ago(0.04), createdAt: ago(0.04) },
      { buildingId: B, unitId: vu[1].id, name: 'خاله مریم', phone: '09121112233', kind: 'GUEST', status: 'EXPECTED', expectedOn: tDate(now), note: 'با ماشین می‌آید؛ پارکینگ مهمان', createdById: residentOf(vu[1]) },
      { buildingId: B, unitId: vu[2].id, name: 'تعمیرکار کولر', kind: 'SERVICE', status: 'ADMITTED', createdById: deskFor(vu[2]), askedAt: ago(1.5), answer: 'ADMIT', answeredAt: ago(1.45), arrivedAt: ago(1.45), createdAt: ago(1.5) },
      { buildingId: B, unitId: vu[3].id, name: 'پیک فروشگاه', kind: 'DELIVERY', status: 'TURNED_AWAY', createdById: deskFor(vu[3]), askedAt: ago(3), answer: 'DECLINE', answerNote: 'سفارشی نداشتیم', answeredAt: ago(3), createdAt: ago(3) },
      { buildingId: B, unitId: vu[4].id, name: 'دکتر صالحی (پزشک خانواده)', kind: 'GUEST', status: 'LEFT', createdById: deskFor(vu[4]), askedAt: ago(5), answer: 'ADMIT', answeredAt: ago(5), arrivedAt: ago(5), leftAt: ago(4), createdAt: ago(5) },
    ] });
    const asking = await prisma.visit.findFirstOrThrow({ where: { buildingId: B, status: 'ASKING' } });
    note(residentOf(vu[0]), { kind: 'visit-ask', title: 'مهمان در لابی منتظر شماست', body: 'آقای کریمی', link: `/concierge#visit-${asking.id}`, urgent: true, refType: 'visit', refId: asking.id, minsAgo: 2 });
    const wd0 = weekday(0);
    await prisma.visitorPass.createMany({ data: [
      { buildingId: B, unitId: vu[1].id, name: 'فاطمه خانم (نظافت منزل)', days: [wd0, (wd0 + 3) % 7], from: '09:00', to: '14:00', note: 'کلید را از لابی بگیرد', createdById: residentOf(vu[1]) },
      { buildingId: B, unitId: vu[1].id, name: 'معلم پیانو', days: [(wd0 + 1) % 7], from: '17:00', to: '19:00', createdById: residentOf(vu[1]) },
      { buildingId: B, unitId: vu[2].id, name: 'پرستار سالمند', days: [0, 1, 2, 3, 4], from: '08:00', to: '20:00', createdById: residentOf(vu[2]) },
    ] as never });
    await prisma.deskNote.create({ data: { unitId: vu[1].id, text: 'مرسوله‌ها را نگه دارید، شب‌ها خودم می‌گیرم.', quietFrom: '14:00', quietTo: '16:00', holdPackages: true, updatedById: residentOf(vu[1]) } });
    await prisma.deskNote.create({ data: { unitId: vu[0].id, text: 'زنگ واحد خراب است؛ فقط از اپ خبر دهید.', holdPackages: true, updatedById: residentOf(vu[0]) } });
    const night = s.plan === 'EMARAT' ? S(13) : desk;
    await prisma.shiftNote.createMany({ data: [
      { buildingId: B, authorId: night, kind: 'handover', text: 'تحویل شیفت شب: کلید موتورخانه پیش نگهبانی است. درِ پارکینگ ۲- کمی دیر بسته می‌شود.', createdAt: ago(9) },
      { buildingId: B, authorId: desk, kind: 'incident', text: 'آب از سقف پارکینگ کنار ستون ۸ چکه می‌کند؛ به مدیر خبر دادم.', createdAt: ago(4) },
      { buildingId: B, authorId: desk, kind: 'note', text: 'کارتن بزرگ تیپاکس کف انبار گذاشته شد.', createdAt: ago(5) },
    ] });
    note(manager, { kind: 'incident', title: 'گزارش رویداد از لابی', body: 'آب از سقف پارکینگ کنار ستون ۸ چکه می‌کند؛ به مدیر خبر دادم.', link: '/lobby', urgent: true, refType: 'shift', minsAgo: 240 });
  }

  // ---- contracts
  if (s.contracts) {
    const ct = async (number: number, d: Record<string, unknown>) => prisma.contract.create({ data: { buildingId: B, number, createdById: manager, ...d } as never });
    const pdf = seedFile('contract-lift.pdf').bytes;
    const lift = await ct(1, { kind: 'SERVICE', category: 'elevator', title: 'سرویس ماهانهٔ آسانسورها', vendor: 'آسانسور ایمن‌رو', vendorPhone: '02188776655', startsOn: ago(24 * 353), endsOn: ahead(24 * 12), amountRial: T(Math.round(12_000_000 * Math.max(1, scale))), cycle: 'MONTH', noticeDays: 30, note: 'دو بازدید در ماه، پاسخ اضطراری زیر ۲ ساعت.', docMime: 'application/pdf', doc: new Uint8Array(pdf), docSha256: createHash('sha256').update(pdf).digest('hex'), warnedAt: ago(24 * 18) });
    await ct(2, { kind: 'INSURANCE', category: 'building', title: 'بیمهٔ آتش‌سوزی و مسئولیت مشاعات', vendor: 'بیمهٔ پارسیان', vendorPhone: '02161000000', startsOn: ago(24 * 120), endsOn: ahead(24 * 245), amountRial: T(Math.round(42_000_000 * Math.max(1, scale))), cycle: 'YEAR', noticeDays: 45 });
    if (s.plan !== 'FREE') {
      const permit = await ct(3, { kind: 'LICENSE', category: 'elevator', title: 'گواهی استاندارد آسانسور', vendor: 'شرکت بازرسی ایمن', endsOn: ago(24 * 3), noticeDays: 60, warnedAt: ago(24 * 63), lapsedAt: ago(48) });
      await ct(4, { kind: 'SERVICE', category: 'pump', title: 'نگهداری موتورخانه و پمپ‌ها', vendor: 'تأسیسات نوین گرما', vendorPhone: '09125550000', startsOn: ago(24 * 34), endsOn: ahead(24 * 331), amountRial: T(11_000_000), cycle: 'MONTH', noticeDays: 30 });
      for (const u of [manager, ...board]) note(u, { kind: 'contract', title: 'پروانهٔ «گواهی استاندارد آسانسور» تمام شده و تمدید نشده است', body: '۲ روز از پایانش گذشته', link: `/console/contracts/${permit.id}`, refType: 'contract', refId: permit.id, urgent: true, minsAgo: 2 * 24 * 60 });
    }
    if (s.plan === 'EMARAT') {
      await ct(5, { kind: 'SERVICE', category: 'pool', title: 'تصفیه و نگهداری استخر', vendor: 'آب‌آرا', startsOn: ago(24 * 200), endsOn: ahead(24 * 25), amountRial: T(35_000_000), cycle: 'MONTH', noticeDays: 30 });
      await ct(6, { kind: 'SERVICE', category: 'security', title: 'نگهبانی شبانه (پیمانکار)', vendor: 'شرکت حفاظتی آرمان', startsOn: ago(24 * 90), endsOn: ahead(24 * 275), amountRial: T(180_000_000), cycle: 'MONTH', noticeDays: 30 });
      await ct(7, { kind: 'SERVICE', category: 'fire', title: 'شارژ کپسول‌ها و بازدید سامانهٔ اطفا', vendor: 'ایمن‌سازان', endsOn: ahead(24 * 70), amountRial: T(85_000_000), cycle: 'YEAR', noticeDays: 30 });
    }
    for (const u of [manager, ...board]) note(u, { kind: 'contract', title: 'قرارداد «سرویس ماهانهٔ آسانسورها» ۱۲ روز دیگر تمام می‌شود', body: 'برای تمدید یا عوض کردن پیمانکار وقت هست · آسانسور ایمن‌رو', link: `/console/contracts/${lift.id}`, refType: 'contract', refId: lift.id, minsAgo: 18 * 24 * 60, read: true });
  }

  // ---- renovation permits
  if (s.renovation) {
    const dayT = (d: number) => tAt(d, 0);
    const ru = [pick(41), pick(57), pick(63), pick(77)];
    await prisma.renovationPermit.create({ data: { buildingId: B, unitId: ru[0].id, number: 1, scope: ['FLOORING', 'PAINT'], description: 'برداشتن سرامیک کف پذیرایی و اجرای پارکت؛ نقاشی دیوارها', contractor: 'کارگاه پارکت آرین', contractorPhone: '02100000000', crew: 3, startsOn: dayT(-3), endsOn: dayT(9), hoursFrom: '08:00', hoursTo: '17:00', status: 'APPROVED', conditions: 'نخاله تا ساعت ۱۷ با کیسه بیرون برود؛ کف و دیوارهٔ آسانسور پوشانده شود', requestedById: ownerOf.get(ru[0].id)!, decidedById: manager, decidedAt: ago(24 * 5) } as never });
    const p2 = await prisma.renovationPermit.create({ data: { buildingId: B, unitId: ru[1].id, number: 2, scope: ['PAINT'], description: 'نقاشی اتاق‌خواب‌ها و راهرو؛ بدون تخریب', contractor: 'آقای نقاش', crew: 2, startsOn: dayT(5), endsOn: dayT(8), hoursFrom: '09:00', hoursTo: '16:00', requestedById: ownerOf.get(ru[1].id)! } as never });
    note(manager, { kind: 'renovation', title: `درخواست مجوز بازسازی واحد ${ru[1].number}`, body: 'نقاشی اتاق‌خواب‌ها و راهرو', link: `/renovation/${p2.id}`, refType: 'renovation', refId: p2.id, minsAgo: 300 });
    if (s.plan === 'EMARAT') {
      await prisma.renovationPermit.create({ data: { buildingId: B, unitId: ru[2].id, number: 3, scope: ['KITCHEN', 'PLUMBING'], description: 'بازسازی کامل آشپزخانه و تعویض لوله‌کشی', contractor: 'بازسازی نوین', crew: 4, startsOn: dayT(-40), endsOn: dayT(-10), hoursFrom: '08:00', hoursTo: '17:00', status: 'DONE', requestedById: ownerOf.get(ru[2].id)!, decidedById: manager, decidedAt: ago(24 * 45), doneAt: ago(24 * 10) } as never });
      await prisma.renovationPermit.create({ data: { buildingId: B, unitId: ru[3].id, number: 4, scope: ['WALLS'], description: 'برداشتن دیوار بین آشپزخانه و پذیرایی', crew: 3, startsOn: dayT(-5), endsOn: dayT(10), hoursFrom: '08:00', hoursTo: '18:00', status: 'REJECTED', reason: 'دیوار باربر است؛ نظر مهندس ناظر لازم است.', requestedById: ownerOf.get(ru[3].id)!, decidedById: manager, decidedAt: ago(24 * 6) } as never });
    }
  }

  // ---- keys left at the desk
  if (s.keys) {
    const ku = [pick(6), pick(16), pick(26), pick(36)];
    const kDesk = s.plan === 'EMARAT' ? S(10) : desk;
    await prisma.keyDeposit.create({ data: { buildingId: B, unitId: ku[0].id, number: 1, kind: 'HANDOFF', label: 'در اصلی واحد', forName: 'خانم احمدی (نظافت)', validUntil: ahead(72), code: '482915', slot: 'A-3', status: 'HELD', createdById: residentOf(ku[0]), receivedAt: ago(2), handledById: kDesk } });
    await prisma.keyDeposit.create({ data: { buildingId: B, unitId: ku[1].id, number: 2, kind: 'SPARE', label: 'یدک در اصلی', code: '730264', status: 'EXPECTED', createdById: residentOf(ku[1]), createdAt: ago(0.3) } });
    if (s.plan === 'EMARAT') {
      await prisma.keyDeposit.create({ data: { buildingId: B, unitId: ku[2].id, number: 3, kind: 'HANDOFF', label: 'کلید واحد برای لوله‌کش', forName: 'آقای حیدری', code: '119305', slot: 'B-1', status: 'GIVEN', createdById: residentOf(ku[2]), receivedAt: ago(30), givenAt: ago(26), givenTo: 'آقای حیدری', handledById: S(11) } });
      await prisma.keyDeposit.create({ data: { buildingId: B, unitId: ku[3].id, number: 4, kind: 'SPARE', label: 'یدک در اصلی و انباری', code: '664120', slot: 'C-7', status: 'HELD', createdById: residentOf(ku[3]), receivedAt: ago(24 * 20), handledById: S(12) } });
    }
  }

  // ---- open invites: people the manager added who have not signed in yet
  const inviteUnits = [pick(13), pick(23)];
  const inviteRows = inviteUnits.map((u, k) => ({ buildingId: B, unitId: u.id, phone: `+98999${s.digit}4${u.code5}`, role: (k === 0 ? 'TENANT' : 'OWNER') as Role, code: `INV${s.digit}${u.code5}${k}`, invitedById: manager, displayName: k === 0 ? 'مستأجر تازه (دعوت‌شده)' : 'خریدار تازهٔ واحد (دعوت‌شده)', expiresAt: ahead(24 * 14) }));
  await prisma.invite.createMany({ data: inviteRows });

  for (let i = 0; i < notes.length; i += 2000) await prisma.notification.createMany({ data: notes.slice(i, i + 2000) });

  // ---- roster
  const accessOf: Record<string, string> = {
    MANAGER: 'کنسول مدیر: شارژ، ثبت پرداخت (منتظر تأیید حسابدار)، ثبت هزینه، دعوت، اطلاعیه، درخواست‌ها، رزرو، پارکینگ، قرارداد، بازسازی، رأی‌گیری، چراغ‌ها',
    ACCOUNTANT: 'تأیید/رد واریزها، ثبت پرداخت، بستن ماه و انتشار گزارش، دفتر کامل',
    BOARD: 'امضای هزینه‌ها (بند B و C)، دیدن دفتر و گزارش، رأی‌گیری، قراردادها، اطلاعیه',
    STAFF: 'کارهای ارجاعی (نظافت/تعمیر)، اعلام انجام کار' + (s.lobby && s.plan !== 'EMARAT' ? '، میز لابی: مرسوله، مهمان، دفتر شیفت' : ''),
    LOBBY: 'میز لابی: ثبت مرسوله و تحویل با کد، مهمان و پرسش از واحد، کلید امانتی، دفتر شیفت، اطلاعیه به بلوک/واحد',
    TECHNICIAN: 'فقط کارهای ارجاع‌شده به خودش: دیدن، یادداشت، اعلام انجام',
  };
  const testsOf: Record<string, string> = {
    MANAGER: 'صدور شارژ ماه باز · ثبت پرداخت نقدی و دیدن انتظار تأیید حسابدار · ثبت هزینهٔ بند A/B/C · ارجاع درخواست فوری · تأیید/رد رزرو سالن · چراغ‌های حضور و پرداخت · دعوت ساکن · بارگذاری اکسل',
    ACCOUNTANT: 'تأیید گزارش واریز با رسید (پیش‌نمایش تصویر) · رد واریز با دلیل · بستن ماه باز و انتشار گزارش · بررسی مانده‌ی صندوق‌ها',
    BOARD: 'امضای دوم هزینهٔ بند C · رد هزینه با دلیل · دیدن گزارش ماهانه · ساخت رأی‌گیری',
    STAFF: 'دیدن کار ارجاعی و اعلام «انجام شد»' + (s.lobby && s.plan !== 'EMARAT' ? ' · ثبت مرسوله و تحویل با کد' : ''),
    LOBBY: 'ثبت مرسوله برای یک واحد و تحویل با کد ۴ رقمی · پرسش «مهمان آمده» از واحد · تحویل کلید امانتی با کد · اطلاعیه به یک بلوک · ثبت رویداد در دفتر شیفت',
    TECHNICIAN: 'باز کردن اعلان کار تازه · افزودن یادداشت · اعلام انجام کار · اطمینان از اینکه کارهای دیگران را نمی‌بیند',
  };
  const base = { building: s.name, slug: s.slug, plan: s.planFa };
  for (const st of s.staff) {
    const uid = staffIds.get(st.nn)!;
    roster.push({ ...base, group: 'کادر ساختمان', role: st.role, roleFa: ROLE_FA[st.role], title: st.title, name: st.name, phone: local09(phoneOf.get(uid)!), unit: st.unit ?? null, block: st.unit ? unitOf(st.unit).block : null, access: accessOf[st.role] + (st.unit ? ' + پنل مالک واحد خودش' : ''), tests: testsOf[st.role], state: '' });
  }
  const highlight: { u: UnitRow; who: 'OWNER' | 'TENANT' | 'PROXY'; state: string; tests: string }[] = [];
  const firstWith = (pred: (u: UnitRow, i: number) => boolean) => units.find((u, i) => pred(u, i) && ![...staffIds.values()].includes(ownerOf.get(u.id)!));
  const paidOwner = firstWith((u, i) => profile[i] === 0 && !tenantOf.has(u.id) && u.id !== clean.id);
  const debtor = firstWith((_, i) => profile[i] === 2);
  const lateOne = firstWith((u, i) => profile[i] === 1 && pendingPays.some((p) => p.unitId === u.id && p.status === 'PENDING'));
  const tenanted = firstWith((u, i) => tenantOf.has(u.id) && profile[i] === 0);
  const proxied = units.find((u) => proxyOf.has(u.id));
  if (paidOwner) highlight.push({ u: paidOwner, who: 'OWNER', state: 'بی‌بدهی، ساکن خودش', tests: 'دیدن صورت‌حساب‌ها (پرداخت‌شده) · درخواست گواهی عدم بدهی · ثبت اعلام خرابی با عکس · رزرو' });
  if (clean) highlight.push({ u: clean, who: 'OWNER', state: 'گواهی عدم بدهی گرفته', tests: `باز کردن گواهی ${cl.code} در صفحهٔ عمومی /c/${cl.code}` });
  if (debtor) highlight.push({ u: debtor, who: 'OWNER', state: 'بدهکار دو ماه (سررسیدگذشته)', tests: 'دیدن وضعیت «سررسیدگذشته» · گزارش واریز با عکس رسید · رزرو باید به خاطر بدهی رد شود (اگر فضا دروازهٔ بدهی دارد)' });
  if (lateOne) highlight.push({ u: lateOne, who: tenantOf.has(lateOne.id) ? 'TENANT' : 'OWNER', state: 'گزارش واریزش منتظر تأیید حسابدار است', tests: 'دیدن وضعیت «در انتظار تأیید» · بعد از تأیید حسابدار، صورت‌حساب پرداخت‌شده شود' });
  if (tenanted) { highlight.push({ u: tenanted, who: 'TENANT', state: 'مستأجر', tests: 'رزرو، اعلام خرابی، مرسوله و مهمان · نباید رأی مالکان را ببیند' }); highlight.push({ u: tenanted, who: 'OWNER', state: 'مالک غیرساکن (واحد اجاره داده‌شده)', tests: 'دیدن صورت‌حساب و رأی دادن در رأی‌گیری مالکان' }); }
  if (proxied) highlight.push({ u: proxied, who: 'PROXY', state: 'وکیل مالک (مالک خارج از کشور)', tests: 'رأی دادن و گزارش واریز به جای مالک · درخواست مجوز بازسازی' });
  highlight.push({ u: u1, who: tenantOf.has(u1.id) ? 'TENANT' : 'OWNER', state: 'درخواست تعمیر باز (نشت آب) با عکس', tests: 'دیدن پیشرفت درخواست و عکس آن · بعد از «انجام شد» بستن و امتیاز دادن' });
  highlight.push({ u: u3, who: tenantOf.has(u3.id) ? 'TENANT' : 'OWNER', state: 'درخواست نظافتش انجام شده، منتظر بستن', tests: 'بستن درخواست با امتیاز · یا بازگشایی' });
  if (s.lobby) { const vu0 = await prisma.visit.findFirstOrThrow({ where: { buildingId: B, status: 'ASKING' }, include: { unit: true } }); const uu = U.get(vu0.unit.number)!; highlight.push({ u: uu, who: tenantOf.has(uu.id) ? 'TENANT' : 'OWNER', state: 'مهمان در لابی منتظر پاسخ اوست', tests: 'باز کردن اعلان فوری و پاسخ «بفرستید بالا / صبر کنند / راه ندهید»' }); }
  const seenKey = new Set<string>();
  for (const h of highlight) {
    const uid = h.who === 'OWNER' ? ownerOf.get(h.u.id)! : h.who === 'TENANT' ? tenantOf.get(h.u.id)! : proxyOf.get(h.u.id)!;
    if (!uid || seenKey.has(uid)) continue;
    seenKey.add(uid);
    roster.push({ ...base, group: 'ساکن/مالک نمونه', role: h.who, roleFa: ROLE_FA[h.who], title: `${ROLE_FA[h.who]} واحد ${h.u.number}`, name: nameOf.get(uid)!, phone: local09(phoneOf.get(uid)!), unit: h.u.number, block: h.u.block, access: h.who === 'TENANT' ? 'خانه، صورت‌حساب واحد، درخواست‌ها، رزرو، مرسوله و مهمان، رأی‌گیری ساکنان' : 'خانه، صورت‌حساب و دفتر (با درصد، بی‌نام دیگران)، گواهی عدم بدهی، درخواست‌ها، رزرو، رأی‌گیری مالکان', tests: h.tests, state: h.state });
  }
  for (const inv of inviteRows) roster.push({ ...base, group: 'دعوت‌شده (هنوز وارد نشده)', role: inv.role, roleFa: ROLE_FA[inv.role], title: `${inv.displayName} · واحد ${units.find((u) => u.id === inv.unitId)!.number}`, name: inv.displayName, phone: local09(inv.phone), unit: units.find((u) => u.id === inv.unitId)!.number, block: units.find((u) => u.id === inv.unitId)!.block, access: 'نخستین ورود با دعوت: عضویت ساخته می‌شود', tests: 'ورود برای بار اول؛ باید مستقیم به واحد خودش برسد و نام از دعوت بیاید', state: 'دعوت باز ۱۴ روزه' });

  const statusOf = new Map((await prisma.statement.findMany({ where: { buildingId: B, periodId: lastPid }, select: { unitId: true, status: true } })).map((x) => [x.unitId, x.status]));
  for (const [i, u] of units.entries()) {
    const o = ownerOf.get(u.id)!, t = tenantOf.get(u.id), p = proxyOf.get(u.id);
    directory.push({ slug: s.slug, building: s.name, unit: u.number, block: u.block, floor: u.floor, area: u.areaM2, ownerName: nameOf.get(o), ownerPhone: local09(phoneOf.get(o)!), tenantName: t ? nameOf.get(t) : null, tenantPhone: t ? local09(phoneOf.get(t)!) : null, proxyName: p ? nameOf.get(p) : null, proxyPhone: p ? local09(phoneOf.get(p)!) : null, payer: ['خوش‌حساب', 'دیرپرداز', 'بدهکار'][profile[i]], lastStatement: statusOf.get(u.id) ?? null, chargeToman: Number((opShares[i] + reserve) / 10n) });
  }
  const stCounts = await prisma.statement.groupBy({ by: ['status'], where: { buildingId: B }, _count: true });
  buildingsOut.push({
    slug: s.slug, name: s.name, nameEn: s.nameEn, plan: s.planFa, summary: s.summary, units: units.length,
    blocks: s.blocks.map((b) => ({ code: b.code || '—', floors: b.floors, perFloor: b.perFloor, units: b.floors * b.perFloor })),
    owners: ownerOf.size, tenants: tenantOf.size, proxies: proxyOf.size, users: users.length,
    facilities: s.facilities.map((f) => f.name), parking: s.parking ? { unitSpots: units.length, guest: s.parking.guest, levels: s.parking.levels } : null,
    lobby: s.lobby, contracts: s.contracts, renovation: s.renovation, keys: s.keys,
    closedMonths: allMonths.map(([y, m]) => `${y}/${m}`), openMonth: `${openMonth[0]}/${openMonth[1]}`,
    rateToman: s.rateToman, reserveToman: s.reserveToman, entries: entries.length, statements: Object.fromEntries(stCounts.map((x) => [x.status, x._count])),
    pendingPayments: pendingPays.filter((p) => p.status === 'PENDING').length, debtors: debtors.length,
    phoneRule: { owner: `0999${s.digit}1` + 'KFFPP', tenant: `0999${s.digit}2` + 'KFFPP', proxy: `0999${s.digit}3` + 'KFFPP', staff: `0999${s.digit}0000NN`, k: s.blocks.length > 1 ? s.blocks.map((b, i) => `${b.code}=${i + 1}`).join(' ') : '0' },
  });
  console.log(`samples: ${s.name} · ${units.length} units · ${users.length} people · ${entries.length} entries`);
  return true;
}

async function main() {
  const adminPhone = '+989990000001';
  const admin = (await prisma.user.findUnique({ where: { phone: adminPhone } })) ?? (await prisma.user.create({ data: { phone: adminPhone, displayName: 'ادمین ارشد اُرُسی (نمونه)' } }));
  for (const s of SPECS) await seedBuilding(s, admin.id);
  // the admin also oversees the original demo building, when it is there
  const ex = await prisma.building.findUnique({ where: { slug: 'example-tower' } });
  if (ex && !(await prisma.membership.findFirst({ where: { userId: admin.id, buildingId: ex.id, role: 'ADMIN' } }))) await prisma.membership.create({ data: { userId: admin.id, buildingId: ex.id, role: 'ADMIN' } });
  roster.unshift({ building: 'همهٔ ساختمان‌ها', slug: '*', plan: '—', group: 'ادمین', role: 'ADMIN', roleFa: ROLE_FA.ADMIN, title: 'ادمین ارشد: نظارت و ویرایش همه‌چیز در هر چهار ساختمان (و برج نمونه)', name: 'ادمین ارشد اُرُسی (نمونه)', phone: local09(adminPhone), unit: null, block: null, access: 'همهٔ دسترسی‌های همهٔ نقش‌ها در هر ساختمان + ساخت ساختمان تازه + دعوت هر نقش (از جمله مدیر و ادمین)', tests: 'جابه‌جایی بین ساختمان‌ها در کنسول · دعوت مدیر تازه · ساخت ساختمان · دیدن همهٔ صفحه‌ها · اطمینان از اینکه تأیید هزینه‌ای که خودش ثبت کرده ممکن نیست', state: '' });
  if (process.env.SAMPLES_ROSTER) {
    writeFileSync(process.env.SAMPLES_ROSTER, JSON.stringify({ seededAt: new Date().toISOString(), buildings: buildingsOut, roster, directory }, null, 1));
    console.log(`samples: roster written to ${process.env.SAMPLES_ROSTER}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

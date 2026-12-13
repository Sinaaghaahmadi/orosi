import { describe, expect, it } from 'vitest';
import { analyze, type Existing, findHeaderRow, floorFromUnit, guessMapping, headerScore, key, type Mapping, mappingProblems, parseArea, parseFloor, parseMobile, parseRole, parseUnit } from './smart.js';
import { readDelimited, readSheet, writeXlsx } from './xlsx.js';

const none: Existing = { units: new Map(), members: new Set(), invites: new Set(), users: new Set() };
const fields = (g: ReturnType<typeof guessMapping>) => g.map((c) => c.field);

describe('normalisation', () => {
  it('folds Arabic letters, digits and half-spaces', () => {
    expect(key('شماره‌ي واحد')).toBe('شماره ی واحد');
    expect(key('مستأجر')).toBe(key('مستاجر'));
    expect(key('۱۲٣')).toBe('123');
  });
  it('reads mobiles in every common spelling', () => {
    for (const s of ['09121234567', '۰۹۱۲۱۲۳۴۵۶۷', '9121234567', '+98 912 123 4567', '0098-912-123-4567', '989121234567', '(0912) 123-4567'])
      expect(parseMobile(s)).toBe('+989121234567');
    expect(parseMobile('02188776655')).toBeNull();
    expect(parseMobile('0912123456')).toBeNull();
  });
  it('reads floors in words and numbers', () => {
    expect(parseFloor('همکف')).toBe(0);
    expect(parseFloor('طبقه ۳')).toBe(3);
    expect(parseFloor('سوم')).toBe(3);
    expect(parseFloor('زیرزمین')).toBe(-1);
    expect(parseFloor('منفی ۲')).toBe(-2);
    expect(parseFloor('12.0')).toBe(12);
    expect(parseFloor('بالا')).toBeNull();
  });
  it('reads areas with Persian decimal marks and units', () => {
    expect(parseArea('۱۲۵٫۵')).toBe('125.5');
    expect(parseArea('125/5 متر')).toBe('125.5');
    expect(parseArea('1,250')).toBe('1250');
    expect(parseArea('98,5')).toBe('98.5');
    expect(parseArea('110 m2')).toBe('110');
    expect(parseArea('یکصد')).toBeNull();
  });
  it('cleans unit numbers', () => {
    expect(parseUnit('واحد ۱۲')).toBe('12');
    expect(parseUnit('1204.0')).toBe('1204');
    expect(parseUnit('a-101')).toBe('A-101');
    expect(parseUnit('واحد خیلی خیلی بلند')).toBeNull();
    expect(floorFromUnit('1204')).toBe(12);
    expect(floorFromUnit('802')).toBe(8);
    expect(floorFromUnit('12')).toBeNull();
  });
  it('recognises roles', () => {
    expect(parseRole('مالک')).toBe('OWNER');
    expect(parseRole('مستاجر')).toBe('TENANT');
    expect(parseRole('Tenant')).toBe('TENANT');
    expect(parseRole('وکیل مالک')).toBe('PROXY');
    expect(parseRole('خالی')).toBe('VACANT');
    expect(parseRole('همسایه')).toBeUndefined();
  });
});

describe('header matching', () => {
  it('scores headers in both languages and with typos', () => {
    expect(headerScore('شماره واحد', 'unit')).toBeGreaterThan(0.9);
    expect(headerScore('Unit No.', 'unit')).toBeGreaterThan(0.9);
    expect(headerScore('موبابل', 'phone')).toBeGreaterThan(0.6);
    expect(headerScore('متراژ (متر مربع)', 'area')).toBeGreaterThan(0.8);
  });
  it('keeps owner and tenant columns apart', () => {
    expect(headerScore('موبایل مالک', 'ownerPhone')).toBeGreaterThan(headerScore('موبایل مالک', 'phone'));
    expect(headerScore('شماره همراه مستأجر', 'tenantPhone')).toBeGreaterThan(0.7);
    expect(headerScore('شماره همراه مستأجر', 'ownerPhone')).toBe(0);
  });
});

describe('mapping a sheet', () => {
  it('skips a title row and maps a Persian wide sheet', () => {
    const g = [
      ['لیست ساکنین برج نمونه - ۱۴۰۵'],
      [],
      ['ردیف', 'واحد', 'طبقه', 'متراژ', 'نام مالک', 'موبایل مالک', 'نام مستاجر', 'تلفن همراه مستاجر'],
      ['1', '101', '1', '120', 'علی رضایی', '09121111111', '', ''],
    ];
    const h = findHeaderRow(g);
    expect(h).toBe(2);
    expect(fields(guessMapping(g, h))).toEqual([null, 'unit', 'floor', 'area', 'ownerName', 'ownerPhone', 'tenantName', 'tenantPhone']);
  });
  it('maps a sheet with no header at all from its contents', () => {
    const g = [
      ['101', 'مالک', '09121111111', '120'],
      ['102', 'مستاجر', '09122222222', '95.5'],
      ['201', 'مالک', '09123333333', '120'],
    ];
    expect(findHeaderRow(g)).toBeNull();
    const m = fields(guessMapping(g, null));
    expect(m[1]).toBe('role');
    expect(m[2]).toBe('phone');
    expect(m[3]).toBe('area');
    expect(m[0]).toBe('unit');
  });
  it('lets content overrule a misleading header', () => {
    const g = [['واحد', 'شماره', 'نام'], ['101', '09121111111', 'علی'], ['102', '09122222222', 'مریم'], ['103', '09123333333', 'رضا']];
    expect(fields(guessMapping(g, 0))).toEqual(['unit', 'phone', 'name']);
  });
  it('flags a mapping without a unit column', () => {
    expect(mappingProblems(['name', 'phone'])).toHaveLength(1);
    expect(mappingProblems(['unit', 'phone', 'phone'])).toHaveLength(1);
  });
});

describe('analysing rows', () => {
  const wide: Mapping = ['unit', 'floor', 'area', 'ownerName', 'ownerPhone', 'tenantName', 'tenantPhone'];
  it('plans units and people and infers a missing floor', () => {
    const g = [['h'], ['1204', '', '۱۲۵', 'علی', '۰۹۱۲۱۱۱۱۱۱۱', 'مریم', '9122222222']];
    const a = analyze(g, 0, wide, none);
    expect(a.rows[0].status).toBe('ok');
    expect(a.rows[0].floor).toBe(12);
    expect(a.rows[0].persons.map((p) => [p.role, p.phone])).toEqual([['OWNER', '+989121111111'], ['TENANT', '+989122222222']]);
    expect(a.summary).toMatchObject({ unitsNew: 1, peopleInvite: 2, layout: 'wide' });
  });
  it('rejects landlines, bad roles, and a new unit with no area', () => {
    const g = [['h'], ['101', '1', '', 'علی', '02188776655', '', '']];
    const a = analyze(g, 0, wide, none);
    expect(a.rows[0].status).toBe('error');
    expect(a.rows[0].issues.map((i) => i.msg).join(' ')).toMatch(/تلفن ثابت/);
    expect(a.rows[0].issues.map((i) => i.msg).join(' ')).toMatch(/متراژ/);
  });
  it('merges a unit spread over rows and catches rows that disagree', () => {
    const long: Mapping = ['unit', 'floor', 'area', 'name', 'phone', 'role'];
    const g = [['h'], ['101', '1', '100', 'علی', '09121111111', 'مالک'], ['101', '', '', 'سارا', '09122222222', 'مستاجر'], ['101', '2', '', 'رضا', '09123333333', 'مستاجر']];
    const a = analyze(g, 0, long, none);
    expect(a.rows.map((r) => r.status)).toEqual(['ok', 'ok', 'error']);
    expect(a.summary.unitsNew).toBe(1);
    expect(a.summary.peopleInvite).toBe(2);
  });
  it('compares with the building: same, kept, or updated units; existing people', () => {
    const ex: Existing = { units: new Map([['101', { floor: 1, areaM2: '100' }], ['102', { floor: 1, areaM2: '90' }]]), members: new Set(['101|+989121111111|OWNER']), invites: new Set(), users: new Set(['+989122222222']) };
    const g = [['h'], ['101', '1', '100', 'علی', '09121111111', '', ''], ['102', '1', '95', 'رضا', '09122222222', '', '']];
    const kept = analyze(g, 0, wide, ex);
    expect(kept.rows[0].unitAction).toBe('same');
    expect(kept.rows[0].persons[0].action).toBe('exists');
    expect(kept.rows[1].unitAction).toBe('keep');
    expect(kept.rows[1].persons[0].action).toBe('add');
    expect(analyze(g, 0, wide, ex, { updateExisting: true }).rows[1].unitAction).toBe('update');
  });
  it('prefixes unit numbers repeated across blocks, and skips a totals row', () => {
    const m: Mapping = ['block', 'unit', 'floor', 'area'];
    const g = [['h'], ['A', '101', '1', '100'], ['B', '101', '1', '100'], ['جمع', '', '', '200']];
    const a = analyze(g, 0, m, none);
    expect(a.rows.map((r) => r.unit)).toEqual(['A-101', 'B-101', null]);
    expect(a.rows[2].status).toBe('skip');
    expect(a.summary.unitsNew).toBe(2);
  });
  it('flags one phone as owner and tenant of the same unit', () => {
    const g = [['h'], ['101', '1', '100', 'علی', '09121111111', 'علی', '09121111111']];
    expect(analyze(g, 0, wide, none).rows[0].status).toBe('error');
  });
});

describe('spreadsheet files', () => {
  it('writes an xlsx and reads it back', () => {
    const buf = writeXlsx([{ name: 'واحدها', header: true, rtl: true, rows: [['واحد', 'موبایل'], ['101', '09121111111'], ['A&B <1>', 12.5]] }]);
    expect(readSheet(buf)).toEqual([['واحد', 'موبایل'], ['101', '09121111111'], ['A&B <1>', '12.5']]);
  });
  it('reads CSV with quotes, BOM and Persian commas', () => {
    expect(readDelimited('واحد,نام\n101,"رضایی, علی"\n')).toEqual([['واحد', 'نام'], ['101', 'رضایی, علی']]);
    expect(readSheet(Buffer.from('﻿واحد\tنام\r\n101\tعلی', 'utf8'))).toEqual([['واحد', 'نام'], ['101', 'علی']]);
  });
  it('refuses an old binary xls with a clear message', () => {
    const b = Buffer.alloc(16); b.writeUInt32LE(0xe011cfd0, 0);
    expect(() => readSheet(b)).toThrow(/xlsx/);
  });
});

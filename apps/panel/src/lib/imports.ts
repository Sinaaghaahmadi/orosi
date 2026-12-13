/** Spreadsheet import of units and residents: shapes from the API's imports module. */
import { api } from './api';

export type Field = 'unit' | 'floor' | 'area' | 'block' | 'name' | 'phone' | 'role' | 'ownerName' | 'ownerPhone' | 'tenantName' | 'tenantPhone';
export type PersonRole = 'OWNER' | 'TENANT' | 'PROXY';
export interface Issue { level: 'error' | 'warn' | 'info'; field?: Field; msg: string }
export interface PersonPlan { name: string | null; phone: string; role: PersonRole; action: 'add' | 'invite' | 'exists' | 'pending' | 'duplicate' | 'blocked' }
export interface RowPlan { line: number; unit: string | null; floor: number | null; area: string | null; block: string | null; unitAction: 'create' | 'same' | 'update' | 'keep' | null; persons: PersonPlan[]; issues: Issue[]; status: 'ok' | 'warn' | 'error' | 'skip' }
export interface Summary {
  rows: number; ok: number; warn: number; error: number; skip: number;
  unitsNew: number; unitsSame: number; unitsUpdate: number; unitsKeep: number;
  peopleAdd: number; peopleInvite: number; peopleExisting: number; layout: 'wide' | 'long' | 'units';
  committed?: { units: number; updated: number; added: number; invited: number; skipped: number };
}
export interface Column { col: number; header: string; field: Field | null; confidence: number; by: 'header' | 'content' | 'manual' | null; sample: string[] }
export interface ImportJob {
  id: string; fileName: string; status: 'DRAFT' | 'COMMITTED' | 'DISCARDED'; createdAt: string; committedAt: string | null;
  headerRow: number | null; updateExisting: boolean;
  fields: { key: Field; fa: string; en: string }[];
  columns: Column[]; problems: string[]; summary: Summary; rows: RowPlan[];
}
export interface ImportListItem { id: string; fileName: string; status: ImportJob['status']; createdAt: string; committedAt: string | null; summary: Summary; actor: { displayName: string | null } }

export const ROLE_FA: Record<PersonRole, string> = { OWNER: 'مالک', TENANT: 'مستأجر', PROXY: 'نماینده' };
export const ACTION_FA: Record<PersonPlan['action'], string> = { add: 'افزوده می‌شود', invite: 'دعوت می‌شود', exists: 'از قبل عضو است', pending: 'دعوتش باز است', duplicate: 'تکراری', blocked: 'وارد نمی‌شود' };
export const UNIT_FA: Record<NonNullable<RowPlan['unitAction']>, string> = { create: 'واحد جدید', same: 'بدون تغییر', update: 'به‌روز می‌شود', keep: 'مقدار سامانه می‌ماند' };
export const STATUS: Record<RowPlan['status'], { fa: string; tone: 'ok' | 'warn' | 'crit' | 'neutral' }> = {
  ok: { fa: 'آماده', tone: 'ok' }, warn: { fa: 'با هشدار', tone: 'warn' }, error: { fa: 'خطا', tone: 'crit' }, skip: { fa: 'رد شد', tone: 'neutral' },
};
export const JOB_FA: Record<ImportJob['status'], { fa: string; tone: 'info' | 'ok' | 'neutral' }> = {
  DRAFT: { fa: 'پیش‌نویس', tone: 'info' }, COMMITTED: { fa: 'ثبت شد', tone: 'ok' }, DISCARDED: { fa: 'کنار گذاشته شد', tone: 'neutral' },
};

const BASE = (process.env.NEXT_PUBLIC_API_URL ?? '/api').replace(/\/$/, '');
export const templateUrl = (b: string) => `${BASE}/buildings/${b}/imports/template`;
export const reportUrl = (b: string, id: string) => `${BASE}/buildings/${b}/imports/${id}/report`;

/** Reads a File as base64 (without the data: prefix). */
export function fileBase64(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(new Error('فایل خوانده نشد'));
    r.readAsDataURL(f);
  });
}

export const uploadSheet = async (b: string, f: File) => api<ImportJob>(`/buildings/${b}/imports`, { json: { fileName: f.name, dataBase64: await fileBase64(f) } });

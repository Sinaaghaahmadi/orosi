import type { DocItem } from '@/components/Docs';
import { apiUrl, type Expense, type StatementDoc } from './api';

export const EVIDENCE_KIND: Record<string, string> = { INVOICE: 'فاکتور', QUOTE: 'پیش‌فاکتور', PHOTO: 'عکس', MINUTES: 'صورتجلسه', OTHER: 'سند' };

export const evidenceSrc = (buildingId: string, expenseId: string, evidenceId: string) => apiUrl(`/buildings/${buildingId}/expenses/${expenseId}/evidence/${evidenceId}/file`);

/** An expense's evidence as documents, numbered when a kind repeats (عکس ۱، عکس ۲). */
export function expenseDocs(buildingId: string, e: Pick<Expense, 'id' | 'evidence'>): DocItem[] {
  const count = (k: string) => e.evidence.filter((v) => v.kind === k).length;
  const seen = new Map<string, number>();
  return e.evidence.map((v) => {
    const n = (seen.get(v.kind) ?? 0) + 1;
    seen.set(v.kind, n);
    const label = `${EVIDENCE_KIND[v.kind] ?? v.kind}${count(v.kind) > 1 ? ' ' + n.toLocaleString('fa-IR') : ''}`;
    return { key: v.id, src: v.mime ? evidenceSrc(buildingId, e.id, v.id) : null, mime: v.mime, label, sub: v.name };
  });
}

/** The papers behind one statement line. */
export function statementDocs(buildingId: string, docs: StatementDoc[]): DocItem[] {
  return docs.map((d) => ({ key: d.evidenceId, src: d.mime ? evidenceSrc(buildingId, d.expenseId, d.evidenceId) : null, mime: d.mime, label: EVIDENCE_KIND[d.kind] ?? d.kind, sub: d.expenseTitle }));
}

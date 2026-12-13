/** The inbox's shared pieces: glyphs per kind, section names, and where a message leads. */
import type { InboxSection, Notification } from './api';

export const KIND_GLYPH: Record<string, { g: string; c: string }> = {
  package: { g: 'بس', c: 'pkg' },
  visit: { g: 'مه', c: 'vis' },
  'visit-ask': { g: 'مه', c: 'vis' },
  'visit-answer': { g: 'مه', c: 'vis' },
  notice: { g: 'اط', c: 'ntc' },
  job: { g: 'کا', c: '' },
  request: { g: 'رس', c: '' },
  incident: { g: 'رو', c: 'inc' },
  booking: { g: 'تا', c: 'bk' },
  poll: { g: 'رأ', c: 'poll' },
  payment: { g: 'وا', c: 'pay' },
  debt: { g: 'شا', c: 'debt' },
  clearance: { g: 'گو', c: 'pay' },
  statement: { g: 'صو', c: 'pay' },
  report: { g: 'گز', c: 'pay' },
  expense: { g: 'هز', c: 'debt' },
  contract: { g: 'قر', c: 'debt' },
  parking: { g: 'پا', c: 'inc' },
  renovation: { g: 'با', c: 'debt' },
  key: { g: 'کل', c: 'vis' },
  member: { g: 'عض', c: 'pay' },
};
export const glyph = (kind: string) => KIND_GLYPH[kind] ?? { g: 'ار', c: '' };

export const SECTION_FA: Record<InboxSection, string> = { money: 'مالی', service: 'رسیدگی', lobby: 'لابی', building: 'ساختمان' };

/** Where tapping a message goes: its screen when it has one (hash kept, so the page can scroll to it), else the message itself. */
export const targetOf = (n: Pick<Notification, 'id' | 'link'>) => (n.link && n.link.startsWith('/') && !n.link.startsWith('//') && n.link !== '/inbox' ? n.link : `/inbox/${n.id}`);

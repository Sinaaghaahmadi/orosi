export type DistrictKey = 'elahieh' | 'farmanieh' | 'zafaraniyeh' | 'kamranieh' | 'niavaran' | 'fereshteh' | 'dorous';

export const DISTRICTS: { k: DistrictKey; fa: string; en: string }[] = [
  { k: 'elahieh', fa: 'الهیه', en: 'Elahieh' },
  { k: 'farmanieh', fa: 'فرمانیه', en: 'Farmanieh' },
  { k: 'zafaraniyeh', fa: 'زعفرانیه', en: 'Zafaraniyeh' },
  { k: 'kamranieh', fa: 'کامرانیه', en: 'Kamranieh' },
  { k: 'niavaran', fa: 'نیاوران', en: 'Niavaran' },
  { k: 'fereshteh', fa: 'فرشته', en: 'Fereshteh' },
  { k: 'dorous', fa: 'دروس', en: 'Dorous' },
];

export interface Tower {
  d: DistrictKey;
  fa: string;
  en: string;
  fl?: number; // floors, only where a single public source states them
  un?: number; // units
  dfa: string;
  den: string;
}

export const TOWERS: Tower[] = [
  { d: 'kamranieh', fa: 'روما رزیدنس', en: 'Roma Residence', fl: 15, un: 65, dfa: 'دو پنت‌هاوس؛ در صدر فهرست‌های بازار.', den: 'Two penthouses; at the top of market lists.' },
  { d: 'niavaran', fa: 'آلتون کورت', en: 'Alton Court', fl: 24, dfa: 'مجتمع مسکونی در محدوده‌ی پارک مهر.', den: 'A residential complex near Park-e Mehr.' },
  { d: 'elahieh', fa: 'برج نرگس', en: 'Narcissus Tower', dfa: 'در قلب الهیه.', den: 'In the heart of Elahieh.' },
  { d: 'farmanieh', fa: 'برج رولکس', en: 'Rolex Tower', fl: 16, un: 52, dfa: 'واحدها از طبقه‌ی ششم به بالا؛ باغ‌بام و آسانسور خودرو.', den: 'Residences from the sixth floor up; roof garden and car lift.' },
  { d: 'elahieh', fa: 'برج هرمس', en: 'Hermes Tower', fl: 27, un: 70, dfa: 'برج مسکونی بلند الهیه.', den: 'A tall residential tower in Elahieh.' },
  { d: 'elahieh', fa: 'برج پارامیس', en: 'Paramis Tower', fl: 13, dfa: 'هر طبقه، یک واحد.', den: 'One residence per floor.' },
  { d: 'elahieh', fa: 'ساختمان چناران', en: 'Chenaran', dfa: 'واحدهایی از ۲۶۰ تا ۵۵۰ متر مربع.', den: 'Residences from 260 to 550 square metres.' },
  { d: 'elahieh', fa: 'برج‌های دوقلوی باغ ایران', en: 'Iran Garden Twin Towers', fl: 25, dfa: 'دو تا شش واحد در هر طبقه.', den: 'Two to six residences per floor.' },
  { d: 'dorous', fa: 'برج محسنیان', en: 'Mohsenian Tower', fl: 15, un: 22, dfa: 'برج کم‌واحد در دروس.', den: 'A low-density tower in Dorous.' },
  { d: 'elahieh', fa: 'برج افرا', en: 'Afra Tower', fl: 36, un: 50, dfa: 'یکی از بلندترین‌های الهیه.', den: 'Among the tallest in Elahieh.' },
  { d: 'farmanieh', fa: 'برج اسکای', en: 'Sky Tower', fl: 37, un: 104, dfa: 'بلندترین در این فهرست.', den: 'The tallest on this list.' },
  { d: 'zafaraniyeh', fa: 'برج آیریس', en: 'Iris Tower', fl: 22, dfa: '۱۵ طبقه‌ی مسکونی؛ ساخت ۱۴۰۲.', den: '15 residential floors; completed in 1402 (2023–24).' },
  { d: 'zafaraniyeh', fa: 'گرند پارک', en: 'Grand Park', fl: 11, un: 40, dfa: 'کوتاه و کم‌واحد در زعفرانیه.', den: 'Low and quiet, in Zafaraniyeh.' },
  { d: 'zafaraniyeh', fa: 'برج کوه نور', en: 'Kouh-e Noor Tower', fl: 20, dfa: 'دو طبقه‌ی تجاری؛ ساختاری متفاوت.', den: 'Two commercial floors; an unusual structure.' },
  { d: 'farmanieh', fa: 'برج آسمان', en: 'Aseman Tower', dfa: 'در چهارراه فرمانیه.', den: 'At the Farmanieh crossroads.' },
  { d: 'farmanieh', fa: 'برج‌های دوقلوی فرمان', en: 'Farman Twin Towers', dfa: 'دو برج مسکونی در فرمانیه.', den: 'Twin residential towers in Farmanieh.' },
  { d: 'fereshteh', fa: 'برج بام فرشته', en: 'Bam-e Fereshteh Tower', dfa: 'در خیابان فرشته.', den: 'On Fereshteh Street.' },
];

export function faDigits(n: number | string): string {
  return String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

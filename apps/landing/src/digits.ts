/** Numbers in the reader's digits. */
export const digits = (locale: string) => (n: number) =>
  n.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-GB');

import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Emit the English shell at build time from the same template as the Persian page.
export const dynamic = 'force-static';

export async function GET() {
  const template = await readFile(path.join(process.cwd(), 'public/night/index.html'), 'utf8');
  const title = 'Orosi | Building charges and financial management';
  const html = template
    .replace('lang="fa" dir="rtl"', 'lang="en" dir="ltr"')
    .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
    .replace(/name="description" content="[^"]+"/, 'name="description" content="Explore Orosi building finance, shared expenses and monthly reports. Try the 64-unit demo and compare plans."')
    .replace(/property="og:title" content="[^"]+"/, `property="og:title" content="${title}"`)
    .replace('rel="canonical" href="https://orosi-sandy.vercel.app/"', 'rel="canonical" href="https://orosi-sandy.vercel.app/en"')
    .replace(/<h1>.*?<\/noscript>/, '<h1>Building finance with Orosi</h1><p>Charges, expense approvals and monthly reports</p><noscript>Enable JavaScript for the demo and setup form.</noscript>');
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

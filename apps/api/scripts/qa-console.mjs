// Serve the same protected UI on the preview API origin. No cross-project credentials.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readFileSync,copyFileSync,writeFileSync,mkdirSync } from 'node:fs';
if(process.env.VERCEL_ENV!=='preview'||process.env.PLATFORM_QA!=='isolated')throw new Error('QA only');
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('tsx'))('esbuild');
const src=resolve('../panel/src');
mkdirSync('public',{recursive:true});
await build({
  stdin:{resolveDir:src,loader:'tsx',contents:`
    import './app/globals.css';
    import {createRoot} from 'react-dom/client';
    import Desk from './app/platform/page';
    createRoot(document.getElementById('app')).render(<Desk/>);
  `},
  alias:{'@':src},bundle:true,minify:true,jsx:'automatic',
  define:{'process.env.NEXT_PUBLIC_API_URL':'"/api"','process.env.NODE_ENV':'"production"'},
  outfile:'public/platform.js'
});
copyFileSync(src+'/fonts/vazirmatn-arabic-wght-normal.woff2','public/qa.woff2');
writeFileSync('public/platform.html',`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>اُرُسی • مدیریت آزمایشی</title><link href="/platform.css" rel="stylesheet"><style>@font-face{font-family:QA;src:url(/qa.woff2)}:root{--font-vazirmatn:QA;--font-nastaliq:QA;--font-inter:Arial}</style><body><div class="room"><div id="app" class="shell"></div></div><script src="/platform.js"></script></body></html>`);

const read=file=>readFileSync('public/'+file,'utf8');
const html=read('platform.html')
.replace('<link href="/platform.css" rel="stylesheet">',()=>'<style>'+read('platform.css')+'</style>')
.replace('/qa.woff2','data:font/woff2;base64,'+readFileSync('public/qa.woff2').toString('base64'))
.replace('<script src="/platform.js"></script>',()=>'<script>'+read('platform.js').replace(/<\/script/gi,'<\\/script')+'</script>');
writeFileSync('src/auth/qa-page.ts','export const qaPage:string='+JSON.stringify(html)+';\n');

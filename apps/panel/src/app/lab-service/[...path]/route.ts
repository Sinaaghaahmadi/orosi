import {NextRequest} from 'next/server';
async function proxy(req:NextRequest,{params}:{params:Promise<{path:string[]}>}){
 const key=process.env.LAB_SHARE,origin=process.env.LAB_API;
 if(process.env.VERCEL_ENV!=='preview'||process.env.NEXT_PUBLIC_OROSI_LAB!=='yes'||!key||origin!=='https://orosi-api-git-preview-orosi-lab-31-alichatraeis-projects.vercel.app')return new Response(null,{status:404});
 const {path}=await params;
 if(path.some(p=>!p||p.startsWith('.')||p.includes('/')))return new Response(null,{status:400});
 const url=new URL('/api/'+path.map(encodeURIComponent).join('/'),origin);
 url.search=req.nextUrl.search;
 const headers=new Headers();
 for(const h of ['content-type','accept','authorization','x-orosi-platform','origin','x-orosi-client','x-csrf-token']){
 const v=req.headers.get(h);if(v)headers.set(h,v)}
 const cookies=(req.headers.get('cookie')||'').split(';').filter(x=>/^(orosi|__Host-orosi)/i.test(x.trim())).join(';');
 headers.set('cookie',cookies);
 headers.set('x-vercel-protection-bypass',key);
 const body=['GET','HEAD'].includes(req.method)?undefined:await req.arrayBuffer();
 const send=()=>fetch(url,{method:req.method,headers,body,redirect:'manual',cache:'no-store'});
 let r=await send();
 if([302,401].includes(r.status)){
 const access=await fetch(origin+'/api/health?_vercel_share='+encodeURIComponent(key),{redirect:'manual',cache:'no-store'});
 const auth=access.headers.getSetCookie().map(x=>x.split(';')[0]).filter(x=>x.startsWith('_vercel_'));
 if(auth.length){headers.set('cookie',[...auth,cookies].join('; '));r=await send()}
 }
 if(r.status>=300&&r.status<400)return new Response(null,{status:502});
 const out=new Headers({'cache-control':'private, no-store','content-type':r.headers.get('content-type')||'application/json'});
 for(const cookie of r.headers.getSetCookie())if(/^(orosi|__Host-orosi)/i.test(cookie))out.append('set-cookie',cookie);
 return new Response(r.body,{headers:out,status:r.status});
}
export {proxy as GET,proxy as POST,proxy as PATCH,proxy as DELETE,proxy as PUT};

import pg from 'pg';
import {execFileSync} from 'node:child_process';
if(process.env.VERCEL_ENV!=='preview'||process.env.PLATFORM_QA!=='isolated'||!process.env.DATABASE_URL_UNPOOLED) throw Error('Requires dedicated preview connection');
const db=new pg.Client({connectionString:process.env.DATABASE_URL_UNPOOLED});
await db.connect();
try{
  await db.query("SET lock_timeout='90s'");
  await db.query("SELECT pg_advisory_lock(hashtext('orosi_qa_26_bootstrap'))");
  for(const args of [['prisma','db','push'],['tsx','prisma/seed.ts'],['tsx','prisma/seed-samples.ts']]){
    execFileSync('pnpm',['exec',...args],{stdio:'inherit'});
  }
}finally{await db.end()}

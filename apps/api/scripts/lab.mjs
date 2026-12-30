import pg from 'pg';
import {execFileSync} from 'node:child_process';
if(process.env.VERCEL_ENV!=='preview'||process.env.OROSI_LAB!=='yes'||!process.env.DATABASE_URL_UNPOOLED)throw Error('Missing test configuration');
const direct=new URL(process.env.DATABASE_URL_UNPOOLED);
const db=new pg.Client({connectionString:direct.href});
await db.connect();
try{
 if(!(await db.query("SELECT 1 FROM pg_database WHERE datname='orosi_lab_31'")).rowCount)await db.query('CREATE DATABASE orosi_lab_31');
}finally{await db.end()}
direct.pathname='/orosi_lab_31';
direct.searchParams.delete('schema');
const isolated=new pg.Client({connectionString:direct.href});
await isolated.connect();
try{
 const {rows}=await isolated.query('SELECT current_database() AS db');
 if(rows[0].db!=='orosi_lab_31')throw Error('Unexpected database');
 console.log('Lab database verified',rows[0].db);
 await isolated.query("SELECT pg_advisory_lock(hashtext('orosi-lab-seed'))");
 const env={...process.env,PLATFORM_QA:'lab',DATABASE_URL:direct.href,DATABASE_URL_UNPOOLED:direct.href};
 for(const args of [['prisma','migrate','deploy'],['tsx','prisma/seed.ts'],['tsx','prisma/seed-samples.ts']])execFileSync('pnpm',['exec',...args],{stdio:'inherit',env});
 console.log('Lab seed verified', (await isolated.query('SELECT COUNT(*) AS n FROM "Building"')).rows[0].n);
}finally{await isolated.end()}

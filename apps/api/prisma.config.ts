import 'dotenv/config';
import { defineConfig } from 'prisma/config';

function datasourceUrl(){
  const value=process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? 'postgresql://placeholder@localhost:5432/placeholder';
  if(process.env.VERCEL_ENV!=='preview'||process.env.PLATFORM_QA!=='isolated') return value;
  const url=new URL(value);
  url.searchParams.set('schema','orosi_qa_26');
  return url.toString();
}
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Migrations need a direct (non-pooled) connection. On Vercel + Neon that is DATABASE_URL_UNPOOLED;
    // locally and in Docker it is just DATABASE_URL. `prisma generate` needs no database at all.
    url: datasourceUrl(),
  },
});

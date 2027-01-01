import { Hub, StatementSupport } from '@/components/ServiceHub';

export default async function Page({ searchParams }: {
  searchParams: Promise<{ statement?: string | string[] }>;
}) {
  const { statement } = await searchParams;
  if (statement === undefined) return <Hub page="support" />;
  if (!statement || Array.isArray(statement)) return <main className="screen">نشانی صورت‌حساب معتبر نیست.</main>;
  return <StatementSupport key={statement} id={statement} />;
}

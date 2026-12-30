'use client';
import { HashScroll } from '@/components/HashScroll';
import { RememberPage, TabBar } from '@/components/Shell';
import { SessionProvider } from '@/lib/session';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <RememberPage/>
      {children}
      <HashScroll />
      <TabBar />
    </SessionProvider>
  );
}

'use client';
import type { ReactNode } from 'react';
import type { Role } from '@/lib/api';
import { ROLE_FA } from '@/lib/format';
import { useSession } from '@/lib/session';
import { TopBar } from './Shell';
import { Empty, Skeleton } from './ui';

/**
 * Renders its page only for the given roles (ADMIN always passes), with a plain explanation otherwise: an owner who
 * opens a console address directly sees who the page is for, not a raw API error.
 */
export function StaffGate({ roles, title, back = '/console', children }: { roles: Role[]; title: string; back?: string; children: ReactNode }) {
  const { loading, roles: mine, buildingId } = useSession();
  if (loading) return <main className="screen"><Skeleton h={56} /><Skeleton h={120} n={2} /></main>;
  const allowed = mine.includes('ADMIN') || mine.some((r) => roles.includes(r));
  if (!buildingId || !allowed) {
    const who = roles.map((r) => ROLE_FA[r]).join('، ');
    return <><TopBar title={title} back={back} /><main className="screen"><Empty text={`این بخش برای ${who} است.`} /></main></>;
  }
  return <>{children}</>;
}

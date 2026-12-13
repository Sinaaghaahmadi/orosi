'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, type Me, type Role } from './api';

const STAFF: Role[] = ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'];

interface Session {
  me: Me | null;
  loading: boolean;
  buildingId: string | null;
  setBuildingId: (id: string) => void;
  roles: Role[];
  isStaff: boolean;
  unit: Me['memberships'][number]['unit'];
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children, requireAuth = true }: { children: ReactNode; requireAuth?: boolean }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [buildingId, setBuildingIdState] = useState<string | null>(null);

  // Promise chain (not async/await) so no setState runs synchronously inside the effect body.
  const refresh = useCallback(() => api<Me>('/auth/me')
    .then((m) => {
      setMe(m);
      setBuildingIdState((cur) => {
        let saved: string | null = null;
        try { saved = localStorage.getItem('orosi-building'); } catch { /* ignore */ }
        const ids = m.memberships.map((x) => x.building.id);
        return cur && ids.includes(cur) ? cur : saved && ids.includes(saved) ? saved : ids[0] ?? null;
      });
    })
    .catch((e: unknown) => {
      setMe(null);
      if (requireAuth && e instanceof ApiError && e.status === 401) router.replace('/');
    })
    .finally(() => setLoading(false)), [requireAuth, router]);

  useEffect(() => { void refresh(); }, [refresh]);

  const setBuildingId = (id: string) => { setBuildingIdState(id); try { localStorage.setItem('orosi-building', id); } catch { /* ignore */ } };
  // the session ends on this device even if the server call fails (e.g. the token had already expired)
  const signOut = async () => { try { await api('/auth/logout', { method: 'POST' }); } catch { /* signed out locally anyway */ } setMe(null); router.replace('/'); };

  const value = useMemo<Session>(() => {
    const ms = me?.memberships.filter((m) => m.building.id === buildingId) ?? [];
    const roles = [...new Set(ms.map((m) => m.role))];
    return { me, loading, buildingId, setBuildingId, roles, isStaff: roles.some((r) => STAFF.includes(r)), unit: ms.find((m) => m.unit)?.unit ?? null, refresh, signOut };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, loading, buildingId, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

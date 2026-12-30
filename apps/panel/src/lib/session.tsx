'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, type Me, type Role } from './api';

const STAFF: Role[] = ['MANAGER', 'ACCOUNTANT', 'BOARD', 'ADMIN'];
/** Roles that run the front desk; in a small building the caretaker is the lobby. */
export const DESK: Role[] = ['LOBBY', 'STAFF'];
/** People who do the work on a request. */
export const WORKERS: Role[] = ['STAFF', 'TECHNICIAN'];

interface Session {
  me: Me | null;
  loading: boolean;
  buildingId: string | null;
  setBuildingId: (id: string) => void;
  chooseUnit: (id:string)=>void;
  roles: Role[];
  isStaff: boolean;
  /** runs the lobby (LOBBY or STAFF) */
  atDesk: boolean;
  /** does jobs (STAFF or TECHNICIAN) */
  worker: boolean;
  /** works in the building but lives in no unit and has no manager role: their app starts at their work */
  crewOnly: boolean;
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
  const signOut = async () => { try { await api('/auth/logout', { method: 'POST' }); } catch { /* signed out locally anyway */ } try {
      for (const k of Object.keys(sessionStorage)) if (k.startsWith('orosi:request:')) sessionStorage.removeItem(k);
    } catch { /* storage disabled */ }
    setMe(null); router.replace('/'); };

  const [chosenUnit,chooseUnit]=useState('');
  const value = useMemo<Session>(() => {
    const ms = me?.memberships.filter((m) => m.building.id === buildingId) ?? [];
    const roles = [...new Set(ms.map((m) => m.role))];
    const isStaff = roles.some((r) => STAFF.includes(r));
    const unit = ms.find(m=>m.unit?.id===chosenUnit)?.unit ?? ms.find((m) => m.unit)?.unit ?? null;
    const atDesk = roles.some((r) => DESK.includes(r));
    const worker = roles.some((r) => WORKERS.includes(r));
    return { chooseUnit, me, loading, buildingId, setBuildingId, roles, isStaff, atDesk, worker, crewOnly: !isStaff && !unit && (atDesk || worker), unit, refresh, signOut };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, loading, buildingId, refresh, chosenUnit]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

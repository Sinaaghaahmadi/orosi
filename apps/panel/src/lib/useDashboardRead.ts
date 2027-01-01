'use client';
import { useEffect, useState } from 'react';
import { api } from './api';

export function useDashboardRead<T>(path: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; attempt: number; data: T | null }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    function finish(data: T | null) {
      if (path && !controller.signal.aborted) setResult({ path, attempt, data });
    }
    api<T>(path, { signal: controller.signal }).then(finish, () => finish(null));
    return () => controller.abort();
  }, [path, attempt]);
  const current = result?.path === path && result?.attempt === attempt ? result : undefined;
  return { data: current?.data ?? null, failed: current?.data === null, retry: () => setAttempt(n => n + 1) };
}

'use client';
import { ErrorNote } from './ui';

export function Retry({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div>
      <ErrorNote message={message} />
      <button type="button" className="btn sec" onClick={retry}>تلاش دوباره</button>
    </div>
  );
}

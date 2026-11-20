'use client';
import { useState } from 'react';
import { Medallion } from './Medallion';

/** The medallion signature (≈2.9 s) with a replay button. Only here and on first launch of the app; nowhere else. */
export function SignatureBox({ replay }: { replay: string }) {
  const [key, setKey] = useState(0);
  return (
    <div className="sigbox r" id="sigBox">
      <div key={key} style={{ display: 'contents' }}>
        <Medallion className="med" signature />
        <div className="sig"><div className="wordmark"><span className="fa">اُرُسی</span><span className="en" lang="en">Orosi</span></div></div>
      </div>
      <button type="button" className="btn sm" onClick={() => setKey((k) => k + 1)}>{replay}</button>
    </div>
  );
}

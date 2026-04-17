'use client';

import { useState, useCallback } from 'react';

interface Props {
  children: React.ReactNode;
  label?: string;
}

export default function HoldToReveal({ children, label = 'Hold to Reveal' }: Props) {
  const [revealed, setRevealed] = useState(false);

  const show = useCallback(() => setRevealed(true), []);
  const hide = useCallback(() => setRevealed(false), []);

  return (
    <div className="relative select-none">
      {/* Actual content */}
      <div className={revealed ? 'opacity-100' : 'opacity-0 pointer-events-none'}>
        {children}
      </div>

      {/* Overlay */}
      {!revealed && (
        <div
          className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl bg-slate-900 border border-slate-700 cursor-pointer"
          onPointerDown={show}
          onPointerUp={hide}
          onPointerLeave={hide}
          onPointerCancel={hide}
        >
          <span className="text-3xl mb-3">👁️</span>
          <span className="text-xs font-bold uppercase tracking-widest text-slate-400">{label}</span>
          <span className="mt-1 text-[10px] text-slate-600">Release to hide</span>
        </div>
      )}

      {/* Visible placeholder so the container has height */}
      {!revealed && <div className="invisible pointer-events-none">{children}</div>}
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { GAME_DURATION_SECONDS } from '@/lib/gameLogic';

interface Props {
  timerStart: string; // ISO timestamp
  onExpire?: () => void;
}

export default function CountdownTimer({ timerStart, onExpire }: Props) {
  const [secondsLeft, setSecondsLeft] = useState<number>(GAME_DURATION_SECONDS);

  useEffect(() => {
    function tick() {
      const elapsed = (Date.now() - new Date(timerStart).getTime()) / 1000;
      const remaining = Math.max(0, GAME_DURATION_SECONDS - elapsed);
      setSecondsLeft(Math.ceil(remaining));
      if (remaining <= 0) onExpire?.();
    }
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [timerStart, onExpire]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const isWarning = secondsLeft <= 60;
  const isDanger = secondsLeft <= 10;

  const progress = secondsLeft / GAME_DURATION_SECONDS;
  const circumference = 2 * Math.PI * 44;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-28 w-28">
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="44" fill="none" stroke="#1e293b" strokeWidth="8" />
          <circle
            cx="50" cy="50" r="44" fill="none"
            stroke={isDanger ? '#ef4444' : isWarning ? '#f59e0b' : '#22c55e'}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className={`text-2xl font-black tabular-nums ${
              isDanger ? 'text-red-400 animate-pulse' : isWarning ? 'text-amber-400' : 'text-white'
            }`}
          >
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </span>
        </div>
      </div>
      <p className="mt-2 text-xs uppercase tracking-widest text-slate-500">Time Remaining</p>
    </div>
  );
}

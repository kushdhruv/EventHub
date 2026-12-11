import { Clock } from 'lucide-react';
import { useEffect, useState } from 'react';

interface CountdownBadgeProps {
  expiresAt: string;
}

function formatRemaining(ms: number): string {
  if (ms <= 0) return 'Expired';
  const totalSeconds = Math.floor(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CountdownBadge({ expiresAt }: CountdownBadgeProps) {
  const targetMs = new Date(expiresAt).getTime();
  const [remainingMs, setRemainingMs] = useState(() => targetMs - Date.now());

  useEffect(() => {
    setRemainingMs(targetMs - Date.now());
    const id = setInterval(() => {
      setRemainingMs(targetMs - Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [targetMs]);

  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-amber-800">
      <Clock className="h-3 w-3" />
      {remainingMs > 0
        ? `Hold expires in ${formatRemaining(remainingMs)} (${new Date(expiresAt).toLocaleTimeString()})`
        : 'Reservation expired'}
    </span>
  );
}

import { useEffect, useState } from 'react';
import type { Phase } from 'uranium-native';

import { confirmed, rejected } from '@/lib/haptics';
import { useReduceMotion } from '@/lib/use-reduce-motion';

/** Long enough to see the bar fill up and the check being drawn. */
const WIN_MS = 1500;

const isBooting = (phase: Phase) => phase === 'waking' || phase === 'restarting';

/** True for a moment after the computer answered. The phone also tells the hand holding it how it went. */
export function useWin(phase: Phase) {
  const reduceMotion = useReduceMotion();
  const [settled, setSettled] = useState(phase);
  const booted = isBooting(settled) && !isBooting(phase);

  useEffect(() => {
    if (phase === settled) return;
    if (booted) void (phase === 'on' ? confirmed() : rejected());
    const timer = setTimeout(() => setSettled(phase), booted ? WIN_MS : 0);
    return () => clearTimeout(timer);
  }, [phase, settled, booted]);

  return booted && phase === 'on' && !reduceMotion;
}

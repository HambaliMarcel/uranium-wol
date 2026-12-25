import { useEffect, useState } from 'react';
import { Animated } from 'react-native';

import { loop } from '@/lib/loop';
import { useReduceMotion } from '@/lib/use-reduce-motion';

/** Runs from 0 to 1 over and over, so the light in the cable and the glow it causes stay in step. */
export function useBeat(active: boolean) {
  const reduceMotion = useReduceMotion();
  const [beat] = useState(() => new Animated.Value(0));
  const running = active && !reduceMotion;
  useEffect(() => {
    if (!running) return;
    const stop = loop(beat, 1, 2200);
    return () => {
      stop();
      beat.setValue(0);
    };
  }, [beat, running]);
  return beat;
}

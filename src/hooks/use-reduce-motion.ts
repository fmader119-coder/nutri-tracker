import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Folgt der Einstellung „Bewegung reduzieren“ (im Browser: prefers-reduced-motion). */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduce(v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

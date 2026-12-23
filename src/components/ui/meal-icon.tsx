import Svg, { Circle, Path } from 'react-native-svg';

import type { Meal } from '@/domain/diary';

/** Tageszeit als Strichsymbol: Sonnenaufgang, Mittagssonne, Mond, Apfel, Keks. */
export function MealIcon({ meal, color, size = 24 }: { meal: Meal; color: string; size?: number }) {
  const line = {
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {meal === 'breakfast' ? (
        <>
          <Path {...line} d="M7.5 16a4.5 4.5 0 0 1 9 0" />
          <Path {...line} d="M3 16h1.5M19.5 16H21M12 6.5V8M5.6 9.6l1.1 1.1M18.4 9.6l-1.1 1.1M5 19.5h14" />
        </>
      ) : meal === 'lunch' ? (
        <>
          <Circle {...line} cx={12} cy={12} r={4} />
          <Path
            {...line}
            d="M12 3.5V5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1.1 1.1M16.9 16.9 18 18M18 6l-1.1 1.1M7.1 16.9 6 18"
          />
        </>
      ) : meal === 'dinner' ? (
        <Path {...line} d="M19 14.2A7.6 7.6 0 0 1 9.8 5a7.6 7.6 0 1 0 9.2 9.2z" />
      ) : meal === 'snack2' ? (
        <>
          <Path {...line} d="M12.5 4a8 8 0 1 0 7.5 8.5 3.2 3.2 0 0 1-3.7-3.2A3.3 3.3 0 0 1 12.5 4z" />
          <Path {...line} strokeWidth={2.4} d="M9 10.5h.01M9.5 15.5h.01M14.5 14.5h.01" />
        </>
      ) : (
        <>
          <Path
            {...line}
            d="M12 8.5c-1.6-1.3-5.8-1.4-6.4 2.6-.6 4.1 2.2 8.9 4.6 8.9.8 0 1.1-.4 1.8-.4s1 .4 1.8.4c2.4 0 5.2-4.8 4.6-8.9-.6-4-4.8-3.9-6.4-2.6z"
          />
          <Path {...line} d="M12 8.5c0-2 1-3.7 2.8-4.5" />
        </>
      )}
    </Svg>
  );
}

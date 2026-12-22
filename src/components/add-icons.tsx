import Svg, { Circle, Path, Rect } from 'react-native-svg';

/** Eigene Symbole für „Lebensmittel hinzufügen“: gefüllte Grundform, Details in der Farbe des Untergrunds. */
export type AddIconName = 'camera' | 'barcode' | 'more' | 'recipe' | 'meal' | 'product' | 'quick' | 'history';

export function AddIcon({
  name,
  color,
  on,
  size = 34,
}: {
  name: AddIconName;
  color: string;
  on: string;
  size?: number;
}) {
  const line = {
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    fill: 'none',
  } as const;
  const inner = { ...line, stroke: on, strokeWidth: 1.8 };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'camera' ? (
        <>
          <Path
            d="M8.2 5.2 9.3 3.6h5.4l1.1 1.6H19a2.5 2.5 0 0 1 2.5 2.5v9.6a2.5 2.5 0 0 1-2.5 2.5H5a2.5 2.5 0 0 1-2.5-2.5V7.7A2.5 2.5 0 0 1 5 5.2z"
            fill={color}
          />
          <Circle cx={12} cy={12.4} r={3.7} {...inner} />
        </>
      ) : name === 'barcode' ? (
        <>
          <Path
            d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16"
            {...line}
          />
          <Path d="M7.5 8v8M10.5 8v8M13.5 8v8M16.5 8v8" {...line} />
        </>
      ) : name === 'more' ? (
        <>
          <Rect x={3} y={3} width={8} height={8} rx={2.4} fill={color} />
          <Rect x={13} y={3} width={8} height={8} rx={2.4} fill={color} opacity={0.55} />
          <Rect x={3} y={13} width={8} height={8} rx={2.4} fill={color} opacity={0.55} />
          <Path d="M17 13.6v6.8M13.6 17h6.8" {...line} strokeWidth={2.4} />
        </>
      ) : name === 'recipe' ? (
        <>
          <Path d="M4 10h16v6.5a3.5 3.5 0 0 1-3.5 3.5h-9A3.5 3.5 0 0 1 4 16.5z" fill={color} />
          <Path d="M2.5 10h19M9 6.5c0-1.5 1-1.5 1-3M14 6.5c0-1.5 1-1.5 1-3" {...line} />
        </>
      ) : name === 'meal' ? (
        <>
          <Circle cx={12} cy={12} r={9} fill={color} />
          <Circle cx={12} cy={12} r={4.6} {...inner} />
        </>
      ) : name === 'product' ? (
        <>
          <Path d="M5.5 8h13l-1 11a2 2 0 0 1-2 1.8h-7a2 2 0 0 1-2-1.8z" fill={color} />
          <Path d="M7 8l1.2-4.5h7.6L17 8" {...line} />
          <Path d="M12 11.5v5.5M9.2 14.2h5.6" {...inner} />
        </>
      ) : name === 'quick' ? (
        <Path d="M13.2 2.5 5 13.2h5.6l-1 8.3L18.5 10h-6z" fill={color} />
      ) : (
        <>
          <Circle cx={12} cy={12} r={9} fill={color} />
          <Path d="M12 7v5.2l3.4 2" {...inner} />
        </>
      )}
    </Svg>
  );
}

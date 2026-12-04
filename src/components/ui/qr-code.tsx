import { create } from 'qrcode';
import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

type Props = { value: string; size: number; color?: string; background?: string };

/** A QR code drawn with SVG (one path for all the dark modules), with its quiet zone. */
export function QrCode({ value, size, color = '#000000', background = '#FFFFFF' }: Props) {
  const { path, count } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'M' });
    let d = '';
    for (let y = 0; y < modules.size; y++) {
      for (let x = 0; x < modules.size; x++) {
        if (modules.get(x, y)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
      }
    }
    return { path: d, count: modules.size + 8 };
  }, [value]);

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${count} ${count}`}>
      <Rect width={count} height={count} fill={background} />
      <Path d={path} fill={color} />
    </Svg>
  );
}

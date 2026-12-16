import type { CSSProperties } from 'react';

/** Layered paper shapes. Each layer pivots around the same point when the card opens. */
export function PaperArt({ variant }: { variant: number }) {
  const shape = variant % 3;
  return (
    <svg aria-hidden="true" className="paper-art" viewBox="0 0 160 144" fill="currentColor">
      {Array.from({ length: 16 }, (_, i) => {
        const transform = [
          `rotate(${i * 12 - 88} 80 93)`,
          `translate(0 ${-i * 4.3}) rotate(${i * 3 - 22} 80 104)`,
          `rotate(${i * 22.5} 80 72)`,
        ][shape];
        return (
          <g key={i} transform={transform}>
            <path
              style={{ '--layer': i } as CSSProperties}
              d={[
                'M79 98 44 24 Q43 20 48 20 H80 Z',
                'M14 104 80 73 146 104 80 135Z',
                'M80 72C24 54 55 -14 76 12C87 26 74 43 80 72Z',
              ][shape]}
            />
          </g>
        );
      })}
    </svg>
  );
}

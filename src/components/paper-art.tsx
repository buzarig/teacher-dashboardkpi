import type { CSSProperties } from 'react';

const shapes = [
  {
    path: 'M79 98 44 24 Q43 20 48 20 H80 Z',
    transform: (layer: number) => `rotate(${layer * 12 - 88} 80 93)`,
  },
  {
    path: 'M14 104 80 73 146 104 80 135Z',
    transform: (layer: number) => `translate(0 ${-layer * 4.3}) rotate(${layer * 3 - 22} 80 104)`,
  },
  {
    path: 'M80 72C24 54 55 -14 76 12C87 26 74 43 80 72Z',
    transform: (layer: number) => `rotate(${layer * 22.5} 80 72)`,
  },
];

export function PaperArt({ variant }: { variant: number }) {
  const shape = shapes[variant % shapes.length];
  return (
    <svg aria-hidden="true" className="paper-art" viewBox="0 0 160 144" fill="currentColor">
      {Array.from({ length: 16 }, (_, layer) => (
        <g key={layer} transform={shape.transform(layer)}>
          <path style={{ '--layer': layer } as CSSProperties} d={shape.path} />
        </g>
      ))}
    </svg>
  );
}

import React from 'react';
import type { AssetItem } from '../types/studio';

interface Props {
  asset: AssetItem;
  className?: string;
}

export const AssetPreviewSvg: React.FC<Props> = ({ asset, className = 'w-16 h-16' }) => {
  const vb = asset.viewBox || { width: 100, height: 100 };
  return (
    <svg
      viewBox={`0 0 ${vb.width} ${vb.height}`}
      className={className}
      fill="none"
      aria-hidden="true"
    >
      {asset.paths.map((p, idx) => (
        <path
          key={idx}
          d={p.d}
          stroke={p.stroke && p.stroke !== 'none' ? p.stroke : '#0f172a'}
          strokeWidth={p.strokeWidth ?? 2.5}
          fill={p.fill && p.fill !== 'none' ? p.fill : 'none'}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={p.opacity ?? 1}
        />
      ))}
    </svg>
  );
};

import type { RevenuePoint } from '../types/stock';

interface RevenueMiniBarsProps {
  points: RevenuePoint[];
  companyName: string;
}

export function RevenueMiniBars({ points, companyName }: RevenueMiniBarsProps) {
  if (!points || points.length === 0) {
    return <span className="text-xs text-[#5d7e6e] font-mono">-</span>;
  }

  const maxVal = Math.max(...points.map((p) => Math.max(0, p.valueOku)), 1);
  const minPositive = Math.min(
    ...points.map((p) => (p.valueOku > 0 ? p.valueOku : maxVal)),
  );
  const width = 54;
  const height = 22;
  const gap = 2;
  const barWidth = Math.max(4, Math.floor((width - gap * (points.length - 1)) / points.length));
  const lastIdx = points.length - 1;
  const prevVal = lastIdx > 0 ? points[lastIdx - 1].valueOku : points[0].valueOku;
  const lastVal = points[lastIdx].valueOku;
  const isGrowing = lastVal >= prevVal;

  const tooltipText = points
    .map((p) => `${p.fiscalYear}: ${p.label}`)
    .join(' / ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="inline-block align-middle overflow-visible"
      role="img"
      aria-label={`${companyName} 売上推移: ${tooltipText}`}
    >
      <title>{tooltipText}</title>
      {points.map((pt, idx) => {
        const normalized = maxVal > 0 ? Math.max(0, pt.valueOku) / maxVal : 0;
        const barH = Math.max(minPositive > 0 ? 3 : 2, Math.round(normalized * (height - 2)));
        const x = idx * (barWidth + gap);
        const y = height - barH;
        const isLast = idx === lastIdx;
        const fill = isLast
          ? isGrowing
            ? '#4ade80'
            : '#f59e0b'
          : '#3f6252';

        return (
          <rect
            key={`${pt.fiscalYear}-${idx}`}
            x={x}
            y={y}
            width={barWidth}
            height={barH}
            rx={1}
            fill={fill}
            opacity={isLast ? 1 : 0.85}
          />
        );
      })}
    </svg>
  );
}

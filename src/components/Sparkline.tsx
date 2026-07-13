import { memo, useId } from "react";

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  strokeWidth?: number;
  color?: string;
  min?: number;
  max?: number;
}

function SparklineImpl({
  data,
  width = 100,
  height = 30,
  strokeWidth = 1.25,
  color = "#FF4500",
  min,
  max,
}: SparklineProps) {
  const gradId = useId();

  if (data.length < 2) return null;

  const lo = min ?? Math.min(...data);
  const hi = max ?? Math.max(...data);
  const range = hi - lo || 1;
  const step = width / (data.length - 1);

  let points = "";
  for (let i = 0; i < data.length; i++) {
    const x = i * step;
    const y = height - ((data[i] - lo) / range) * height;
    points += `${x.toFixed(2)},${y.toFixed(2)} `;
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height="100%"
      preserveAspectRatio="none"
      style={{ display: "block" }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={color} stopOpacity="0" />
          <stop offset="60%" stopColor={color} stopOpacity="0.4" />
          <stop offset="100%" stopColor={color} stopOpacity="1" />
        </linearGradient>
      </defs>
      <polyline
        points={points.trim()}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export const Sparkline = memo(SparklineImpl);

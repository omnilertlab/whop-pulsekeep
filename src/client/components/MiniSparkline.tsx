/**
 * Mini sparkline — a small SVG trend line for bento cards and stat rows.
 * Monochrome stroke + low-opacity area fill; no colour gradients.
 */
export default function MiniSparkline({
  points,
  width = 120,
  height = 36,
  tone = "emerald",
  ariaLabel,
}: {
  points: number[];
  width?: number;
  height?: number;
  tone?: "emerald" | "amber" | "rose";
  ariaLabel?: string;
}) {
  if (points.length < 2) return null;
  const color = tone === "amber" ? "#F59E0B" : tone === "rose" ? "#F43F5E" : "#10B981";
  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const stepX = width / (points.length - 1);
  const coords = points.map((p, i) => ({
    x: i * stepX,
    y: height - 4 - ((p - min) / span) * (height - 8),
  }));
  const line = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      role="img"
      aria-label={ariaLabel ?? "Trend"}
    >
      <path d={area} fill={color} opacity={0.08} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={coords[coords.length - 1].x} cy={coords[coords.length - 1].y} r={3} fill={color} />
    </svg>
  );
}

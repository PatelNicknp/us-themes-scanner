import type { PullbackBadge, ScanKind, Trend } from "@/lib/types";

const HEAT = ["#f6d7b8", "#f0b27a", "#e38a3c", "#c4622d", "#8a3e22"];

export function HeatBar({ heat }: { heat: number }) {
  return (
    <div className="heat">
      <span className="heat-bars" aria-hidden="true">
        {HEAT.map((color, index) => (
          <i key={color} style={{ background: index < heat ? color : "#e7ebf0" }} />
        ))}
      </span>
      <span className="heat-label">Heat {heat} of 5</span>
    </div>
  );
}

export function TrendMark({ trend }: { trend: Trend }) {
  const label = trend === "hotter" ? "Hotter" : trend === "cooling" ? "Cooling" : "Steady";
  return (
    <span className={`trend trend-${trend}`}>
      <TrendArrow trend={trend} />
      {label}
    </span>
  );
}

function TrendArrow({ trend }: { trend: Trend }) {
  const path =
    trend === "hotter"
      ? "M4 11.5 11.5 4M7 4h4.5V8.5"
      : trend === "cooling"
        ? "M4 4.5 11.5 12M11.5 7.5V12H7"
        : "M3 8h10M10 5l3 3-3 3";
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const SCAN_LABEL: Record<ScanKind, string> = {
  gapper: "Gapper",
  gainer: "Top gainer",
  leader: "1M leader",
};

const PULL_LABEL: Record<PullbackBadge, string> = {
  near9: "Near 9 EMA",
  near21: "Near 21 EMA",
  nearAvwap: "Near AVWAP",
  extended: "Extended",
};

export function ScanBadges({ scans }: { scans: ScanKind[] }) {
  return (
    <>
      {scans.map((scan) => (
        <span key={scan} className="badge">
          {SCAN_LABEL[scan]}
        </span>
      ))}
    </>
  );
}

export function PullBadge({ badge }: { badge: PullbackBadge | null }) {
  if (!badge) return <span className="dash">—</span>;
  return <span className={`badge ${badge === "extended" ? "badge-hot" : "badge-green"}`}>{PULL_LABEL[badge]}</span>;
}

export function Chevron() {
  return (
    <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

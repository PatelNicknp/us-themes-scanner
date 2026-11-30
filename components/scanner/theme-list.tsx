import Link from "next/link";
import { Chevron, HeatBar, TrendMark } from "./marks";
import type { ThemeGroup } from "@/lib/types";

export function ThemeList({ themes, showTrend }: { themes: ThemeGroup[]; showTrend: boolean }) {
  if (!themes.length) {
    return (
      <div className="card empty">
        No theme had two or more stocks in the scans that are turned on. Quiet mornings look like this.
      </div>
    );
  }
  return (
    <div className="stack">
      {themes.map((theme, index) => (
        <Link key={theme.id} href={`/theme/${theme.id}`} className="card theme-row">
          <span className="rank">{index + 1}</span>
          <span className="theme-name">{theme.name}</span>
          <span className="theme-side">
            <span className="count">
              {theme.count} stock{theme.count === 1 ? "" : "s"}
            </span>
            {showTrend ? <TrendMark trend={theme.trend} /> : null}
          </span>
          <HeatBar heat={theme.heat} />
          <span className="tickers">
            {theme.tickers.map((ticker) => (
              <span key={ticker} className="ticker">
                {ticker}
              </span>
            ))}
          </span>
          <Chevron />
        </Link>
      ))}
    </div>
  );
}

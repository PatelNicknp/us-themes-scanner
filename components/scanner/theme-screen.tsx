"use client";

import Link from "next/link";
import { ADR_HIGHLIGHT } from "@/lib/metrics";
import { formatAdr, formatCompact, formatPct, formatPrice } from "@/lib/format";
import { present } from "@/lib/present";
import type { Run, Settings, StatusFile } from "@/lib/types";
import { Footer, Header, StaleBanner } from "./chrome";
import { HeatBar, PullBadge, ScanBadges, TrendMark } from "./marks";
import { Sparkline } from "./sparkline";
import { useSettings } from "./use-settings";

export function ThemeScreen({
  id,
  run,
  initialSettings,
  status,
}: {
  id: string;
  run: Run;
  initialSettings: Settings;
  status: StatusFile | null;
}) {
  const { settings } = useSettings(initialSettings);
  const view = present(run, settings);
  const theme = view.themes.find((item) => item.id === id);
  const showStale = !!status && !status.lastAttemptOk && !run.example;

  return (
    <main className="page">
      <Header run={run} compact />
      <StaleBanner failed={showStale} error={status?.lastError} when={run.ranAtLabel} />
      <Link href="/" className="back">
        <span aria-hidden="true">‹</span> All themes
      </Link>
      {theme ? (
        <>
          <div className="theme-hero">
            <div className="title-row">
              <h2 className="theme-title">{theme.name}</h2>
              {run.example ? <span className="pill pill-example">Example data</span> : null}
            </div>
            <div className="theme-hero-meta">
              <HeatBar heat={theme.heat} />
              <span className="count">
                {theme.count} stock{theme.count === 1 ? "" : "s"}
              </span>
              {settings.trendArrows ? <TrendMark trend={theme.trend} /> : null}
            </div>
          </div>
          <div className="explain">
            <p>
              Liquid, fast names: over $100M traded a day, average daily range (ADR) over 4%, and above the
              50-day line. ADR is how much the stock usually moves in a day.
            </p>
            <details className="words">
              <summary>What these words mean</summary>
              <p>
                How it was found: Gapper means it is up before the open on volume. Top gainer is one of
                yesterday&apos;s big winners. 1M leader is a leader over the past month.
              </p>
              {settings.pullbackBadge ? (
                <p>
                  Near 9 EMA or Near 21 EMA means the price has pulled back to a recent average. Near AVWAP
                  means it is near the average price since the last peak. Extended means it has run far ahead of
                  those averages.
                </p>
              ) : null}
            </details>
          </div>
          <div className="legend">
            <span>
              <i className="swatch swatch-ema9" /> 9-day
            </span>
            <span>
              <i className="swatch swatch-ema21" /> 21-day
            </span>
            <span>
              <i className="swatch swatch-avwap" /> AVWAP
            </span>
          </div>
          <div className="stack">
            {theme.stocks.map((stock) => (
              <article key={stock.symbol} className="card stock-card">
                <div className="stock-copy">
                  <div className="stock-id">
                    <span className="sym">{stock.symbol}</span>
                    <span className="co">{stock.name}</span>
                    {stock.largeCap ? <span className="flag">Over $10B</span> : null}
                  </div>
                  <div className="badge-row">
                    <ScanBadges scans={stock.scans} />
                    {settings.pullbackBadge && stock.pullback ? <PullBadge badge={stock.pullback} /> : null}
                  </div>
                  <div className="stats">
                    <span>
                      Gap <b className={stock.displayPct >= 0 ? "up" : "down"}>{formatPct(stock.displayPct)}</b>
                    </span>
                    <span>
                      ADR <b className={stock.adrPct >= ADR_HIGHLIGHT ? "adr-hot" : ""}>{formatAdr(stock.adrPct)}</b>
                    </span>
                    <span>
                      Dollar volume <b>{formatCompact(stock.dollarVolume)}</b>
                    </span>
                    <span>
                      Mkt cap <b>{stock.marketCap ? formatCompact(stock.marketCap) : "—"}</b>
                    </span>
                  </div>
                </div>
                <div className="stock-price">{formatPrice(stock.price)}</div>
                <Sparkline close={stock.spark} ema9={stock.ema9} ema21={stock.ema21} avwap={stock.avwap} />
              </article>
            ))}
          </div>
        </>
      ) : (
        <div className="card empty">
          This theme isn&apos;t in the scans you have turned on.{" "}
          <Link href="/settings">Check Settings</Link> or go back to all themes.
        </div>
      )}
      <Footer example={run.example} />
    </main>
  );
}

import Link from "next/link";
import type { Run } from "@/lib/types";

export function PageNav({ current }: { current: "themes" | "risk" }) {
  return (
    <nav className="nav" aria-label="Pages">
      <Link href="/" className={current === "themes" ? "on" : ""}>
        Themes
      </Link>
      <Link href="/risk" className={current === "risk" ? "on" : ""}>
        Risk check
      </Link>
    </nav>
  );
}

export function Header({ run, compact = false, lede }: { run: Run; compact?: boolean; lede?: string }) {
  return (
    <header className="top">
      <div className="title-block">
        <div className="title-row">
          <h1>
            <Link href="/">Themes Scanner</Link>
          </h1>
          {run.example ? <span className="pill pill-example">Example data</span> : null}
        </div>
        {compact ? null : <p className="lede">{lede ?? "US stocks, grouped by theme before the open"}</p>}
      </div>
      <div className="top-side">
        <div className="pills">
          <Link href="/settings" className="pill pill-link">
            Settings
          </Link>
          <span className="pill">Delayed</span>
          <span className="pill">Research only</span>
        </div>
        <p className="asof">
          Last check: {run.ranAtLabel}
        </p>
      </div>
    </header>
  );
}

export function Footer({ example }: { example: boolean }) {
  return (
    <footer className="foot">
      {example
        ? "Example data, not live prices. Research only. This is not advice."
        : "Delayed prices from free public data. Research only. This is not advice."}
    </footer>
  );
}

export function StaleBanner({
  failed,
  error,
  when,
}: {
  failed: boolean;
  error?: string;
  when: string;
}) {
  if (!failed) return null;
  return (
    <div className="banner" role="status">
      Showing the last good run{when ? ` from ${when}` : ""}. A newer run didn&apos;t finish
      {error ? `: ${error}` : "."}
    </div>
  );
}

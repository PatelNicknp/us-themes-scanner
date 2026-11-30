import { breadthCaption } from "@/lib/health";
import { formatPct } from "@/lib/format";
import type { MarketHealth } from "@/lib/types";

export function HealthStrip({ health }: { health: MarketHealth }) {
  const tone = health.label.toLowerCase();
  return (
    <section className="health" aria-label="Market health">
      <article className={`card health-card health-main tone-${tone}`}>
        <div>
          <div className={`health-word tone-${tone}`}>{health.label}</div>
          <div className="kicker">Market health</div>
        </div>
        <IndexBlock symbol="SPY" change={health.spyChangePct} above={health.spyAbove21} price={health.spyPrice} />
      </article>
      <article className="card health-card">
        <IndexBlock symbol="QQQ" change={health.qqqChangePct} above={health.qqqAbove21} price={health.qqqPrice} />
      </article>
      <article className="card health-card">
        <div className="kicker">Stocks above the 50-day</div>
        <div className="big">{Math.round(health.pctAbove50)}%</div>
        <div className="fine">{breadthCaption(health.pctAbove50)}</div>
      </article>
    </section>
  );
}

function IndexBlock({
  symbol,
  change,
  above,
  price,
}: {
  symbol: string;
  change: number;
  above: boolean;
  price: number;
}) {
  if (price <= 0) {
    return (
      <div>
        <div className="kicker">{symbol}</div>
        <div className="big">—</div>
        <div className="fine">Price didn&apos;t load</div>
      </div>
    );
  }
  return (
    <div>
      <div className="kicker">{symbol}</div>
      <div className={`big ${change >= 0 ? "up" : "down"}`}>
        {formatPct(change, Math.abs(change) < 0.01 ? 2 : 1)}
      </div>
      <div className={`fine ${above ? "up" : "down"}`}>
        {above ? "Above its 21-day average" : "Below its 21-day average"}
      </div>
    </div>
  );
}

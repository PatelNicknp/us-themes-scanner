import { AVWAP_TOLERANCE, MAX_PULLBACK_DAYS, MIN_PULLBACK_DAYS } from "@/lib/avwap";
import { formatPct, formatPrice } from "@/lib/format";
import type { AvwapHit } from "@/lib/types";

const band = `${AVWAP_TOLERANCE * 100}%`;

export function AvwapPanel({
  hits,
  example,
}: {
  hits: AvwapHit[] | null | undefined;
  example: boolean;
}) {
  const pending = hits == null;
  const rows = hits ?? [];
  return (
    <section className="block">
      <h2>Pullbacks to AVWAP</h2>
      <p className="quiet">
        One-month leaders that have pulled back for {MIN_PULLBACK_DAYS} to {MAX_PULLBACK_DAYS} trading days and
        closed within {band} of the anchored VWAP from the most recent swing high. The 9 and 21 EMA are not used.
        Distance is the close versus that AVWAP. A new name can ping your phone once that day, when a topic is set
        in config.json.
        {example ? " These rows are an example." : ""}
      </p>
      {pending ? (
        <div className="card empty">The next morning scan will fill this list.</div>
      ) : rows.length === 0 ? (
        <div className="card empty">No leader is within {band} of its AVWAP this morning.</div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ticker</th>
                  <th>Theme</th>
                  <th className="num">Price</th>
                  <th className="num">AVWAP</th>
                  <th className="num">Distance</th>
                  <th className="num">Days</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.symbol}>
                    <td>
                      <span className="sym">{row.symbol}</span>
                      <div className="sub">{row.name}</div>
                    </td>
                    <td className="muted">{row.theme}</td>
                    <td className="num">{formatPrice(row.price)}</td>
                    <td className="num">{formatPrice(row.avwap)}</td>
                    <td className={`num ${row.distancePct >= 0 ? "up" : "down"}`}>{formatPct(row.distancePct)}</td>
                    <td className="num">{row.days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="phone-rows">
            {rows.map((row) => (
              <div className="phone-row" key={row.symbol}>
                <div>
                  <div className="sym">{row.symbol}</div>
                  <div className="sub">
                    {row.theme} · AVWAP {formatPrice(row.avwap)} · {row.days} days
                  </div>
                </div>
                <span className={row.distancePct >= 0 ? "up" : "down"}>{formatPct(row.distancePct)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

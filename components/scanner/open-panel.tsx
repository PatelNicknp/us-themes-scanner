import { formatPct, formatPrice } from "@/lib/format";
import type { OpenCheck } from "@/lib/types";

export function OpenPanel({ check }: { check: OpenCheck | null }) {
  if (!check || !check.available) {
    return (
      <section className="card open-card">
        <h2>After the open</h2>
        <p className="quiet">
          {check?.note ||
            "Nothing to check yet. This runs around 6:45 AM Pacific, after the open, and shows which morning gappers are holding up."}
        </p>
      </section>
    );
  }

  const holding = check.rows.filter((row) => row.status === "holding");
  const fading = check.rows.filter((row) => row.status === "fading");
  const mixed = check.rows.filter((row) => row.status === "mixed");

  return (
    <section className="card open-card">
      <div className="section-head">
        <h2>After the open</h2>
        <p className="quiet">Checked {check.ranAtLabel}. {check.note}</p>
      </div>
      <div className="open-grid">
        <Group title="Holding" rows={holding} empty="None of the gappers are still holding the move." />
        <Group title="Fading" rows={fading} empty="None of the gappers have given the move back." />
      </div>
      {mixed.length ? (
        <div className="mixed">
          <h3>Giving some back</h3>
          <ul>
            {mixed.map((row) => (
              <li key={row.symbol}>
                <strong>{row.symbol}</strong>
                <span>
                  was {formatPct(row.premarketPct)}, now {formatPct(row.nowPct)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function Group({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: OpenCheck["rows"];
  empty: string;
}) {
  return (
    <div>
      <h3 className={title === "Holding" ? "up" : "down"}>{title}</h3>
      {rows.length === 0 ? (
        <p className="quiet">{empty}</p>
      ) : (
        <ul className="open-list">
          {rows.map((row) => (
            <li key={row.symbol}>
              <div>
                <strong>{row.symbol}</strong>
                <span className="muted"> {row.theme}</span>
              </div>
              <div className="open-move">
                <span>{formatPrice(row.price)}</span>
                <span className={row.nowPct >= 0 ? "up" : "down"}>
                  {formatPct(row.premarketPct)} before the open, {formatPct(row.nowPct)} now
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

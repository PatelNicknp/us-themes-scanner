import { formatPct } from "@/lib/format";
import { PACE_BAND, rankThemeStrength, type ThemePhase } from "@/lib/theme-strength";
import type { ThemeGroup } from "@/lib/types";

const PHASE: Record<ThemePhase, { label: string; trend: string }> = {
  heating: { label: "Heating up", trend: "hotter" },
  steady: { label: "Steady", trend: "steady" },
  cooling: { label: "Cooling off", trend: "cooling" },
};

const band = Math.round(PACE_BAND * 100);

export function ThemeStrengthTable({ themes }: { themes: ThemeGroup[] }) {
  const rows = rankThemeStrength(themes);
  return (
    <section className="block">
      <h2>Theme strength</h2>
      <p className="quiet">
        The middle stock in each theme, over the last week and the last month. Strongest week first. Heating up
        means this week beat a typical week of that month by at least {band} percentage point. Cooling off means it
        lagged by at least that much. One huge winner does not decide the rank.
      </p>
      {rows.length === 0 ? (
        <div className="card empty">No theme had enough daily prices to rank.</div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Theme</th>
                  <th className="num">Stocks</th>
                  <th className="num">1 week</th>
                  <th className="num">1 month</th>
                  <th>This week</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="sym">{row.name}</td>
                    <td className="num">{row.count}</td>
                    <td className={`num ${row.weekPct >= 0 ? "up" : "down"}`}>{formatPct(row.weekPct)}</td>
                    <td className={`num ${row.monthPct >= 0 ? "up" : "down"}`}>{formatPct(row.monthPct)}</td>
                    <td>
                      <span className={`trend trend-${PHASE[row.phase].trend}`}>{PHASE[row.phase].label}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="phone-rows">
            {rows.map((row) => (
              <div className="phone-row" key={row.id}>
                <div>
                  <div className="sym">{row.name}</div>
                  <div className="sub">
                    <span className={row.weekPct >= 0 ? "up" : "down"}>{formatPct(row.weekPct)}</span> week
                    {" · "}
                    <span className={row.monthPct >= 0 ? "up" : "down"}>{formatPct(row.monthPct)}</span> month
                    {" · "}
                    {`${row.count} ${row.count === 1 ? "stock" : "stocks"}`}
                  </div>
                </div>
                <span className={`trend trend-${PHASE[row.phase].trend}`}>{PHASE[row.phase].label}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

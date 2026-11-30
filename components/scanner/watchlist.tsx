"use client";

import { useState } from "react";
import { formatPct, formatPrice } from "@/lib/format";
import type { Stock, Watchlists as Lists } from "@/lib/types";
import { PullBadge } from "./marks";

const TABS = [
  { id: "leading", label: "Leading" },
  { id: "mediocre", label: "Mediocre" },
  { id: "small", label: "Small caps" },
] as const;

export function Watchlist({ lists, showPullback }: { lists: Lists; showPullback: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("leading");
  const rows = lists[tab];
  return (
    <section className="card watch">
      <div className="tabs" role="tablist" aria-label="Watchlists">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? "tab on" : "tab"}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="empty-inline">No names in this list today.</p>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ticker</th>
                  <th>Theme</th>
                  <th className="num">Price</th>
                  <th className="num">Gap</th>
                  {showPullback ? <th className="num">Pullback</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((stock) => (
                  <tr key={stock.symbol}>
                    <td>
                      <span className="sym">{stock.symbol}</span>
                    </td>
                    <td className="muted">{stock.theme}</td>
                    <td className="num">{formatPrice(stock.price)}</td>
                    <td className={`num ${stock.displayPct >= 0 ? "up" : "down"}`}>{formatPct(stock.displayPct)}</td>
                    {showPullback ? (
                      <td className="num">
                        <PullBadge badge={stock.pullback} />
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="phone-rows">
            {rows.map((stock) => (
              <PhoneRow key={stock.symbol} stock={stock} showPullback={showPullback} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function PhoneRow({ stock, showPullback }: { stock: Stock; showPullback: boolean }) {
  return (
    <div className="phone-row">
      <div>
        <div className="sym">{stock.symbol}</div>
        <div className="sub">
          {stock.theme} · {formatPrice(stock.price)} ·{" "}
          <span className={stock.displayPct >= 0 ? "up" : "down"}>{formatPct(stock.displayPct)}</span>
        </div>
      </div>
      {showPullback && stock.pullback ? <PullBadge badge={stock.pullback} /> : null}
    </div>
  );
}

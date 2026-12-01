export interface FedOdds {
  meeting: string;
  hike: number;
  hold: number;
  cut: number;
  expectedBps: number;
  source: "futures" | "two-year";
  line: string;
  detail: string;
}

function pack(
  meeting: string,
  hike: number,
  hold: number,
  cut: number,
  source: FedOdds["source"],
  detail: string,
): FedOdds {
  const expectedBps = Math.round(hike * 25 + cut * -25);
  const top = hike >= hold && hike >= cut ? "hike" : cut >= hold && cut >= hike ? "cut" : "hold";
  const pct = Math.round((top === "hike" ? hike : top === "cut" ? cut : hold) * 100);
  const word = source === "two-year" ? `2-year proxy leans ${top}` : `${pct}% ${top}`;
  return {
    meeting,
    hike,
    hold,
    cut,
    expectedBps,
    source,
    line: `Next Fed ${meeting}: ${word}`,
    detail,
  };
}

/**
 * January 30-day fed funds futures are quoted as 100 minus the expected rate.
 * This splits the gap versus today's midpoint into a 25 bp hike, a hold, or a 25 bp cut.
 * It is not the CME FedWatch table.
 */
export function oddsFromFutures(price: number, midpoint: number, meeting: string): FedOdds | null {
  if (!(price > 90 && price < 100) || !(midpoint > 0)) return null;
  const implied = 100 - price;
  const delta = implied - midpoint;
  const step = 0.25;
  let hike = 0;
  let cut = 0;
  let hold = 1;
  if (delta >= 0) {
    hike = Math.min(1, delta / step);
    hold = 1 - hike;
  } else {
    cut = Math.min(1, -delta / step);
    hold = 1 - cut;
  }
  return pack(
    meeting,
    hike,
    hold,
    cut,
    "futures",
    `Rough split from January fed funds futures at ${price.toFixed(2)} (implied ${implied.toFixed(2)}%) versus the funds midpoint ${midpoint.toFixed(2)}%. CME FedWatch did not answer.`,
  );
}

/** Used only when the futures price did not download. */
export function oddsFromTwoYear(twoYear: number, midpoint: number, meeting: string): FedOdds | null {
  if (!(twoYear > 0) || !(midpoint > 0)) return null;
  const gap = twoYear - midpoint;
  const lean = gap > 0.3 ? "hike" : gap < -0.3 ? "cut" : "hold";
  return pack(
    meeting,
    lean === "hike" ? 1 : 0,
    lean === "hold" ? 1 : 0,
    lean === "cut" ? 1 : 0,
    "two-year",
    `The 2-year yield is ${twoYear.toFixed(2)}% and the funds midpoint is ${midpoint.toFixed(2)}%. This is a stand-in, not meeting odds. CME FedWatch and the futures price did not answer.`,
  );
}

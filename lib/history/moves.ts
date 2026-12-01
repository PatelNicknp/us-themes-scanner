import type { Point } from "../risk/types";

export type MoveKind = "bear" | "correction" | "bull" | "crash";

export interface Move {
  kind: MoveKind;
  /** Peak for a bear or correction, trough for a bull, session date for a crash day. */
  start: string;
  /** Trough for a bear or correction, later peak for a bull. */
  end: string;
  /** First session back at the old peak. Null when it has not recovered. */
  recovery: string | null;
  /** Decimal. Negative for bears, corrections, and crash days. Positive for bulls. */
  depth: number;
  /** Sessions from start to end. Months when the series is monthly. */
  sessions: number;
  recoverySessions: number | null;
  unit: "day" | "month";
  source: string;
}

/**
 * Bears are a close 20% or more below a peak before a new high.
 * Corrections are 10% to just under 20%.
 * Bulls are a rise of 20% or more off that trough.
 */
export function detectDrawdowns(points: Point[], unit: "day" | "month", source: string): Move[] {
  const moves: Move[] = [];
  let i = 0;
  while (i < points.length - 1) {
    let peak = i;
    while (peak + 1 < points.length && points[peak + 1].value >= points[peak].value) peak += 1;
    let trough = peak;
    let j = peak + 1;
    while (j < points.length && points[j].value < points[peak].value) {
      if (points[j].value < points[trough].value) trough = j;
      j += 1;
    }
    if (trough > peak && points[peak].value > 0) {
      const depth = points[trough].value / points[peak].value - 1;
      if (depth <= -0.1) {
        const recovered = j < points.length;
        moves.push({
          kind: depth <= -0.2 ? "bear" : "correction",
          start: points[peak].date,
          end: points[trough].date,
          recovery: recovered ? points[j].date : null,
          depth,
          sessions: trough - peak,
          recoverySessions: recovered ? j - trough : null,
          unit,
          source,
        });
        const high = recovered ? j : points.length - 1;
        const gain = points[high].value / points[trough].value - 1;
        if (gain >= 0.2) {
          moves.push({
            kind: "bull",
            start: points[trough].date,
            end: points[high].date,
            recovery: null,
            depth: gain,
            sessions: high - trough,
            recoverySessions: null,
            unit,
            source,
          });
        }
      }
    }
    const next = j < points.length ? j : points.length;
    if (next <= i) break;
    i = next;
  }
  return moves;
}

/** A crash day is one session down 5% or more. */
export function detectCrashes(points: Point[], source: string): Move[] {
  const moves: Move[] = [];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1].value;
    if (!(prev > 0)) continue;
    const ret = points[i].value / prev - 1;
    if (ret > -0.05) continue;
    let recovery: string | null = null;
    let recoverySessions: number | null = null;
    for (let k = i + 1; k < points.length; k++) {
      if (points[k].value >= prev) {
        recovery = points[k].date;
        recoverySessions = k - i;
        break;
      }
    }
    moves.push({
      kind: "crash",
      start: points[i].date,
      end: points[i].date,
      recovery,
      depth: ret,
      sessions: 1,
      recoverySessions,
      unit: "day",
      source,
    });
  }
  return moves;
}

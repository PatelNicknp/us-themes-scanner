import { describe, expect, it } from "vitest";
import {
  pacificHourKey,
  pacificParts,
  scanHourAlreadyDone,
  shouldAcceptOpenCheck,
  shouldAcceptScheduledScan,
} from "../lib/schedule";

function at(isoDay: string, hour: number, minute: number): Date {
  const start = Date.parse(`${isoDay}T00:00:00Z`);
  for (let offsetMin = -20 * 60; offsetMin <= 30 * 60; offsetMin++) {
    const date = new Date(start + offsetMin * 60_000);
    const p = pacificParts(date);
    const key = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    if (key === isoDay && p.hour === hour && p.minute === minute) return date;
  }
  throw new Error(`No Pacific instant for ${isoDay} ${hour}:${minute}`);
}

describe("tolerant weekday timer", () => {
  const winter = "2026-12-03";
  const summer = "2026-07-15";

  it("accepts a delayed or early weekday start from 5:15 AM through 2:00 PM", () => {
    for (const day of [winter, summer]) {
      expect(shouldAcceptScheduledScan(at(day, 5, 14))).toBe(false);
      expect(shouldAcceptScheduledScan(at(day, 5, 15))).toBe(true);
      expect(shouldAcceptScheduledScan(at(day, 14, 0))).toBe(true);
      expect(shouldAcceptScheduledScan(at(day, 14, 1))).toBe(false);
    }
  });

  it("would have scanned the late Dec 3 starts and skipped the ones before 5:15", () => {
    const skip = [
      [3, 14],
      [3, 57],
      [4, 42],
    ];
    const scan = [
      [7, 16],
      [8, 2],
      [8, 5],
      [8, 48],
      [8, 54],
      [9, 26],
      [10, 21],
      [10, 57],
      [11, 53],
      [12, 14],
      [12, 39],
      [13, 3],
    ];
    for (const [hour, minute] of skip) expect(shouldAcceptScheduledScan(at(winter, hour, minute))).toBe(false);
    for (const [hour, minute] of scan) expect(shouldAcceptScheduledScan(at(winter, hour, minute))).toBe(true);
  });

  it("scans once per Pacific hour and lets the next hour through", () => {
    const first = at(winter, 8, 2);
    const again = at(winter, 8, 54);
    const next = at(winter, 9, 26);
    expect(scanHourAlreadyDone(first.toISOString(), again, false)).toBe(true);
    expect(scanHourAlreadyDone(first.toISOString(), next, false)).toBe(false);
    expect(scanHourAlreadyDone(first.toISOString(), again, true)).toBe(false);
    expect(scanHourAlreadyDone(undefined, first, false)).toBe(false);
    expect(pacificHourKey(first)).toBe(pacificHourKey(again));
  });

  it("runs the open check once the clock is between 6:40 and 7:25", () => {
    for (const day of [winter, summer]) {
      expect(shouldAcceptOpenCheck(at(day, 6, 39))).toBe(false);
      expect(shouldAcceptOpenCheck(at(day, 6, 40))).toBe(true);
      expect(shouldAcceptOpenCheck(at(day, 6, 45))).toBe(true);
      expect(shouldAcceptOpenCheck(at(day, 7, 25))).toBe(true);
      expect(shouldAcceptOpenCheck(at(day, 7, 26))).toBe(false);
    }
    expect(shouldAcceptOpenCheck(at("2026-12-06", 6, 50))).toBe(false);
  });
});

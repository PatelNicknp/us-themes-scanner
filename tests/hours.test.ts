import { describe, expect, it } from "vitest";
import { pacificHourKey, pacificParts, shouldRunHourlyScan, shouldRunScheduled } from "../lib/schedule";

/** The UTC instant whose Pacific wall clock is hour:minute on isoDay. */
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

describe("hourly Pacific scans", () => {
  const winter = "2026-12-01";
  const summer = "2026-07-15";

  it("runs nine weekday hours, from 5:30 AM through 1:30 PM, in standard time", () => {
    const hours = [5, 6, 7, 8, 9, 10, 11, 12, 13];
    expect(hours.filter((hour) => shouldRunHourlyScan(at(winter, hour, 30)))).toEqual(hours);
    expect(shouldRunHourlyScan(at(winter, 4, 30))).toBe(false);
    expect(shouldRunHourlyScan(at(winter, 14, 30))).toBe(false);
  });

  it("runs the same nine hours in daylight time and skips the other UTC clock", () => {
    expect(shouldRunHourlyScan(at(summer, 5, 30))).toBe(true);
    expect(shouldRunHourlyScan(at(summer, 13, 30))).toBe(true);
    expect(shouldRunHourlyScan(at(summer, 4, 30))).toBe(false);
    expect(shouldRunHourlyScan(at(summer, 14, 30))).toBe(false);
  });

  it("accepts a late start in the half hour and skips the 6:45 open check", () => {
    expect(shouldRunHourlyScan(at(winter, 5, 20))).toBe(true);
    expect(shouldRunHourlyScan(at(winter, 5, 40))).toBe(true);
    expect(shouldRunHourlyScan(at(winter, 5, 19))).toBe(false);
    expect(shouldRunHourlyScan(at(winter, 5, 41))).toBe(false);
    expect(shouldRunHourlyScan(at(winter, 6, 45))).toBe(false);
    expect(shouldRunScheduled("open-check", at(winter, 6, 45))).toBe(true);
    expect(shouldRunScheduled("open-check", at(summer, 6, 45))).toBe(true);
  });

  it("does not run on Saturday or Sunday", () => {
    expect(shouldRunHourlyScan(at("2026-11-28", 5, 30))).toBe(false);
    expect(shouldRunHourlyScan(at("2026-11-29", 9, 30))).toBe(false);
  });

  it("gives each Pacific hour its own key so a second start does not scan again", () => {
    const first = at(winter, 5, 30);
    const late = at(winter, 5, 38);
    const next = at(winter, 6, 30);
    expect(pacificHourKey(first)).toBe(pacificHourKey(late));
    expect(pacificHourKey(first)).not.toBe(pacificHourKey(next));
  });
});

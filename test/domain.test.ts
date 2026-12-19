import { describe, expect, it } from "vitest";
import {
  addIntervalToDate,
  computeOdometer,
  deepClean,
  isValidDate,
  isValidDateTime,
  newProbeg,
  normalizeState,
  oldProbeg,
  sanitizeStateForExport,
  settingsAppForOutput,
  sortEvents,
  validateOdometerTimeline,
  validateProbegAgainstLast,
} from "../src/domain.js";
import { ValidationError } from "../src/errors.js";
import type { CarRecord } from "../src/types.js";
import { makeState } from "./helpers.js";

describe("date helpers", () => {
  it("validates date and date-time strings strictly", () => {
    expect(isValidDate("2026-12-19")).toBe(true);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("19.12.2026")).toBe(false);
    expect(isValidDateTime("2026-12-19T10:30")).toBe(true);
    expect(isValidDateTime("2026-12-19T24:00")).toBe(false);
    expect(isValidDateTime("2026-12-19T10:60")).toBe(false);
    expect(isValidDateTime("2026-12-19")).toBe(false);
  });

  it("adds repeat intervals and clamps month-end dates", () => {
    expect(addIntervalToDate("2026-12-19", "1year")).toBe("2027-12-19T00:00");
    expect(addIntervalToDate("2026-12-19", "6month")).toBe("2027-06-19T00:00");
    expect(addIntervalToDate("2026-01-31", "1month")).toBe("2026-02-28T00:00");
    expect(addIntervalToDate("2028-01-31", "1month")).toBe("2028-02-29T00:00");
    expect(addIntervalToDate("2026-12-19", "2week")).toBe("2027-01-02T00:00");
    expect(addIntervalToDate("2026-12-19", "30day")).toBe("2027-01-18T00:00");
    expect(() => addIntervalToDate("2026-12-19", "0day")).toThrow(ValidationError);
    expect(() => addIntervalToDate("2026-12-19", "year")).toThrow(ValidationError);
  });
});

describe("odometer helpers", () => {
  const record: CarRecord = {
    car: {
      id: 1,
      mark: "LADA",
      way: "km",
      start_probeg: "85000",
      start_date: "2021-04-10",
      new_probeg: "100000",
      old_probeg: "150000",
      new_probeg_date: "2025-01-01",
    },
    events: [
      { id: 1, event: "probeg", date: "2026-12-01T10:00", probeg: "120000" },
      { id: 2, event: "fuel", date: "2026-12-10T10:00", probeg: "120500", probeg_gasoline: "120400" },
      { id: 3, event: "probeg", date: "2026-12-05T10:00", probeg: "120200", hours: "1500" },
      {
        id: 4,
        event: "detail",
        date: "2026-11-01",
        history: [{ event: "install", date: "2026-11-01", probeg: "119000" }],
      },
    ],
    tasks: [],
  };

  it("computes the latest odometer, hours and gasoline odometer", () => {
    expect(computeOdometer(record)).toEqual({
      lastProbeg: 120500,
      lastHours: 1500,
      lastProbegGasoline: 120400,
    });
  });

  it("uses the start odometer when there are no events", () => {
    expect(computeOdometer({ car: record.car, events: [], tasks: [] })).toEqual({
      lastProbeg: 85000,
      lastHours: null,
      lastProbegGasoline: null,
    });
  });

  it("converts odometer values across a dashboard replacement", () => {
    const car = record.car;
    expect(oldProbeg(car, 120000, "2026-12-01")).toBe(170000);
    expect(oldProbeg(car, 120000, "2024-12-01")).toBe(120000);
    expect(oldProbeg(car, 120000, true)).toBe(170000);
    expect(newProbeg(car, 170000)).toBe(120000);
    expect(newProbeg(car, 120000)).toBe(120000);
  });

  it("rejects rollback and implausible jumps unless forced", () => {
    expect(() => validateProbegAgainstLast(120000, 119999)).toThrow(ValidationError);
    expect(() => validateProbegAgainstLast(120000, 145000)).toThrow(ValidationError);
    expect(() => validateProbegAgainstLast(120000, 145000, true)).not.toThrow();
    expect(() => validateProbegAgainstLast(null, 1)).not.toThrow();
    expect(() => validateProbegAgainstLast(500, 30000)).not.toThrow();
  });

  it("rejects odometer values contradicting event dates", () => {
    const events = record.events;
    expect(() =>
      validateOdometerTimeline(events, { id: 10, date: "2026-12-15T10:00", probeg: "120100" }),
    ).toThrow(ValidationError);
    expect(() =>
      validateOdometerTimeline(events, { id: 10, date: "2026-12-02T10:00", probeg: "120300" }),
    ).toThrow(ValidationError);
    expect(() =>
      validateOdometerTimeline(events, { id: 10, date: "2026-12-02T10:00", probeg: "120100" }),
    ).not.toThrow();
    expect(() =>
      validateOdometerTimeline(events, { id: 10, date: "2026-12-02T10:00", probeg: "1" }, true),
    ).not.toThrow();
  });
});

describe("state helpers", () => {
  it("normalizes a partial server payload", () => {
    const state = normalizeState({ CarsData: [{ car: { id: "5", mark: "X" } }], Settings: {} });
    expect(state.CarsData[0].car.id).toBe(5);
    expect(state.Notes).toEqual([]);
    expect(state.Settings.app).toEqual({});
  });

  it("throws on a non-object payload", () => {
    expect(() => normalizeState("oops")).toThrow(ValidationError);
  });

  it("deep-cleans empty strings and keeps arrays", () => {
    expect(deepClean({ a: " x ", b: "", c: null, d: { e: "" }, f: ["on", ""] })).toEqual({
      a: "x",
      f: ["on"],
    });
  });

  it("sorts events by date, then odometer, then id descending", () => {
    const sorted = sortEvents([
      { id: 1, date: "2026-12-01T10:00", probeg: "100" },
      { id: 2, date: "2026-12-03T10:00", probeg: "300" },
      { id: 3, date: "2026-12-03T10:00", probeg: "200" },
      { id: 4, date: "2026-12-03T10:00", probeg: "200" },
    ]);
    expect(sorted.map((e) => e.id)).toEqual([2, 4, 3, 1]);
  });

  it("strips OAuth tokens, push token and uid from exported state", () => {
    const exported = sanitizeStateForExport(makeState()) as {
      Settings: Record<string, unknown>;
    };
    expect(exported.Settings.disk).toBeUndefined();
    expect(exported.Settings.token).toBeUndefined();
    expect(exported.Settings.YDisk).toBeUndefined();
    expect((exported.Settings.user as Record<string, unknown>).uid).toBeUndefined();
    expect((exported.Settings.user as Record<string, unknown>).photoURL).toBeUndefined();
    expect((exported.Settings.user as Record<string, unknown>).email).toBe("driver@example.com");
  });

  it("returns settings without tokens for output", () => {
    const output = settingsAppForOutput(makeState()) as Record<string, unknown>;
    expect(output.devicesCount).toBe(1);
    expect((output.user as Record<string, unknown>).uid).toBeUndefined();
    expect(JSON.stringify(output)).not.toContain("secret");
  });
});

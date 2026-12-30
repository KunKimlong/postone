import { expect, it } from "vitest";
import { fromLocalInput, toLocalInput, writeDay, writeTime } from "./time";

// 19:30 UTC is already the next day, and here the next year, in Phnom Penh.
const date = new Date("2026-12-31T19:30:00Z");

it("writes dates in Phnom Penh time, wherever the server or the phone is", () => {
  expect(writeDay(date, "en")).toBe("1 January 2027");
  expect(writeDay(date, "km")).toBe("1 មករា 2027");
  expect(writeTime(date, "en")).toBe("1 Jan, 02:30");
  expect(writeTime(date, "km")).toBe("1 មករា, 02:30");
});

it("reads the time field as Phnom Penh time", () => {
  expect(toLocalInput(date)).toBe("2027-01-01T02:30");
  expect(fromLocalInput("2027-01-01T02:30")).toEqual(date);
  expect(fromLocalInput("")).toBeNull();
  expect(fromLocalInput("2027-13-01T00:00")).toBeNull();
});

import { describe, expect, it } from "vitest";
import { localDayKey, planForDate } from "./schedule";

describe("six-day TOEIC rhythm", () => {
  it("maps all seven local weekdays", () => {
    const monday = new Date(2026, 10, 30);
    const plans = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday); day.setDate(monday.getDate() + index); return planForDate(day);
    });
    expect(plans.map((plan) => plan.listening)).toEqual([[2, 3], [2, 4], [2, 3], [2, 4], [2, 3], [1, 2, 3, 4], []]);
    expect(plans.map((plan) => plan.reading)).toEqual([[5, 7], [5, 6], [5, 7], [5, 6], [5, 7], [5, 6, 7], []]);
    expect(plans[4].review).toBe("Ôn lỗi cả tuần");
    expect(plans[5].miniTest).toBe(true);
    expect(plans[6].rest).toBe(true);
  });

  it("uses local calendar date rather than UTC", () => {
    expect(localDayKey(new Date(2026, 11, 2))).toBe("2026-12-02");
  });
});

import { describe, expect, it } from "vitest";
import { maskedTranscript, normalizedAnswer, promptOnly, shuffled } from "./content";

describe("lesson content", () => {
  it("keeps solutions hidden until checking", () => {
    expect(promptOnly("Question?\nGiải thích đáp án\nĐáp án đúng: C")).toBe("Question?");
    expect(promptOnly("Q1\nTranscript\n(A) answer")).toBe("Q1");
  });

  it("creates reproducible dictation masks", () => {
    const first = maskedTranscript("The office opens at nine today.", 0.9, 7);
    expect(first).toEqual(maskedTranscript("The office opens at nine today.", 0.9, 7));
    expect(first.answers.length).toBeGreaterThan(0);
    expect(shuffled([1, 2, 3, 4], 42)).toEqual(shuffled([1, 2, 3, 4], 42));
  });

  it("compares answers without dropping Vietnamese accents", () => {
    expect(normalizedAnswer("Vacation ")).toBe("vacation");
    expect(normalizedAnswer("kỳ nghỉ")).not.toBe(normalizedAnswer("ky nghi"));
  });
});

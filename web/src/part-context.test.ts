// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { partContextHtml } from "./content";

describe("TOEIC Part context", () => {
  it("keeps a reading passage and maps its image without exposing the solution", () => {
    const html = `<div class="problem-mcq-context"><p>Read this memo before answering.</p><img src="/media/passage.png" style="width: 900px"></div><div class="problem-mcq-translation">Đáp án đúng: C</div>`;
    const result = partContextHtml(html, [{ asset_id: "a".repeat(64), source_url: "https://study4.com/media/passage.png" }]);
    expect(result).toContain("Read this memo before answering.");
    expect(result).toContain(`/api/media/${"a".repeat(64)}`);
    expect(result).not.toContain("Đáp án đúng");
    expect(result).not.toContain("900px");
  });

  it("does not load unmapped remote media", () => {
    expect(partContextHtml(`<div class="problem-mcq-context"><img src="https://unknown.example/private.png"></div>`)).not.toContain("unknown.example");
  });
});

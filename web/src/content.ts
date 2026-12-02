import DOMPurify from "dompurify";
import type { AssetRef } from "./models";
import { mediaUrl } from "./api";

export function safeRichHtml(html: string, refs: AssetRef[] = []): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const byUrl = new Map(refs.filter((ref) => ref.asset_id && ref.source_url).map((ref) => [ref.source_url!, ref]));
  doc.querySelectorAll("img, audio, video, source").forEach((element) => {
    const src = element.getAttribute("src");
    if (!src) return;
    let url = src;
    try { url = new URL(src, "https://study4.com").href; } catch {}
    const ref = byUrl.get(url);
    if (ref) element.setAttribute("src", mediaUrl(ref));
    else element.removeAttribute("src");
  });
  doc.querySelectorAll("a[href]").forEach((element) => {
    const href = element.getAttribute("href") ?? "";
    if (!href.startsWith("#")) element.removeAttribute("href");
  });
  return DOMPurify.sanitize(doc.body.innerHTML, { USE_PROFILES: { html: true }, FORBID_TAGS: ["iframe", "form", "script", "style"] });
}

export function partContextHtml(sourceHtml: string | undefined, refs: AssetRef[] = []): string {
  if (!sourceHtml) return "";
  const doc = new DOMParser().parseFromString(sourceHtml, "text/html");
  const contexts = [...doc.querySelectorAll(".problem-mcq-context")];
  for (const context of contexts) {
    context.querySelectorAll("[style]").forEach((element) => element.removeAttribute("style"));
    context.removeAttribute("style");
  }
  return safeRichHtml(contexts.map((context) => context.outerHTML).join(""), refs);
}

export function promptOnly(text?: string): string {
  const value = (text ?? "").replace(/\n{3,}/g, "\n\n").trim();
  const cut = ["Giải thích đáp án", "Đáp án đúng:", "Transcript"].map((marker) => value.indexOf(marker)).filter((index) => index > 0);
  return (cut.length ? value.slice(0, Math.min(...cut)) : value).trim();
}

export function hintText(hint?: string | string[]): string {
  const value = Array.isArray(hint) ? hint.join(" · ") : hint ?? "";
  return value.replace(/^Hint:\s*=?\s*/i, "").trim();
}

export function normalizedAnswer(value: string): string { return value.normalize("NFKC").trim().toLocaleLowerCase("en").replace(/\s+/g, " ").replace(/[.,!?;:]+$/g, ""); }

export function shuffled<T>(items: T[], seed: number): T[] {
  const copy = [...items];
  let state = seed || 1;
  for (let index = copy.length - 1; index > 0; index -= 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const target = state % (index + 1);
    [copy[index], copy[target]] = [copy[target], copy[index]];
  }
  return copy;
}

export function maskedTranscript(text: string, ratio: number, seed: number) {
  let ordinal = 0;
  const blanks: string[] = [];
  const display = text.replace(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g, (word) => {
    const keep = ((ordinal++ * 13 + seed * 7) % 100) / 100 >= ratio;
    if (keep) return word;
    blanks.push(word);
    return "____";
  });
  return { display, answers: blanks };
}

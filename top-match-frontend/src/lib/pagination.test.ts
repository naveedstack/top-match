import { describe, expect, it } from "vitest";

import { DEFAULT_LIMIT, parseLimit, parseOffset } from "@/lib/pagination";

describe("parseLimit", () => {
  it("uses the default page size when the URL has no limit", () => {
    // The job page showed one application per page: Number(null) is 0, clamped up to 1.
    expect(parseLimit(null)).toBe(DEFAULT_LIMIT);
    expect(parseLimit("")).toBe(DEFAULT_LIMIT);
    expect(parseLimit("  ")).toBe(DEFAULT_LIMIT);
  });

  it("uses the default for values that are not whole numbers", () => {
    expect(parseLimit("abc")).toBe(DEFAULT_LIMIT);
    expect(parseLimit("2.5")).toBe(DEFAULT_LIMIT);
  });

  it("keeps a valid limit and clamps it to 1–100", () => {
    expect(parseLimit("25")).toBe(25);
    expect(parseLimit("0")).toBe(1);
    expect(parseLimit("500")).toBe(100);
  });
});

describe("parseOffset", () => {
  it("starts at 0 when missing, invalid, or negative", () => {
    expect(parseOffset(null)).toBe(0);
    expect(parseOffset("")).toBe(0);
    expect(parseOffset("x")).toBe(0);
    expect(parseOffset("-5")).toBe(0);
  });

  it("keeps a valid offset", () => {
    expect(parseOffset("50")).toBe(50);
  });
});
